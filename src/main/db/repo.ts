import type { DatabaseSync } from 'node:sqlite'
import { computeTotals, MAX_QTY, MAX_RECEIVED, type CartLine } from '../../shared/pricing'
import {
  DEFAULT_SETTINGS, type CreateOrderInput, type Expense, type ExpenseCategory, type MenuEntry, type Order, type OrderLine, type Role,
  type Settings, type Shift, type StockItem, type StockMove, type User, type ZReport
} from '../../shared/types'
import { checkPin, hashPin, isValidPin } from './pin'
import { localDate } from '../../shared/dates'

export { localDate }

/** Error with an Arabic message safe to show to the cashier. */
export class PosError extends Error {
  constructor(message: string) { super(message); this.name = 'PosError' }
}

type Row = Record<string, any>
type MenuTable = 'sizes' | 'addons' | 'items' | 'delivery_areas'

const pad = (n: number) => String(n).padStart(2, '0')
export const localDateTime = (d: Date) => `${localDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`

const toUser = (r: Row): User => ({ id: r.id, name: r.name, role: r.role, active: !!r.active, mustChangePin: !!r.must_change_pin })
const toMenu = (r: Row): MenuEntry => ({ id: r.id, name: r.name, price: r.price, sort: r.sort, active: !!r.active })

function validPrice(p: unknown): p is number {
  return Number.isInteger(p) && (p as number) >= 0 && (p as number) <= MAX_RECEIVED
}
function validName(n: unknown): n is string {
  return typeof n === 'string' && n.trim().length > 0 && n.length <= 60
}

export class Repo {
  constructor(public readonly db: DatabaseSync) {}

  private tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const r = fn()
      this.db.exec('COMMIT')
      return r
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }

  audit(userId: number | null, action: string, details?: unknown) {
    this.db.prepare('INSERT INTO audit_log (user_id, action, details) VALUES (?, ?, ?)')
      .run(userId, action, details === undefined ? null : JSON.stringify(details))
  }

  /**
   * Clears transactional data (orders, shifts, expenses, stock moves, audit log) so a shop can go
   * live after testing. Menu, users, settings, expense categories and stock items are kept.
   * Order is child-first so foreign keys hold at every step.
   */
  resetData(actorId: number, details?: unknown) {
    this.tx(() => {
      for (const t of ['order_line_addons', 'order_lines', 'orders', 'stock_moves', 'expenses', 'shifts', 'audit_log']) {
        this.db.exec(`DELETE FROM ${t}`)
      }
      this.audit(actorId, 'data.reset', details)
    })
  }

  // ---------- menu ----------
  private listMenu(table: MenuTable, includeInactive: boolean): MenuEntry[] {
    const where = includeInactive ? '' : 'WHERE active = 1'
    return (this.db.prepare(`SELECT * FROM ${table} ${where} ORDER BY sort, id`).all() as Row[]).map(toMenu)
  }
  private createMenu(table: MenuTable, e: { name: string; price: number }): MenuEntry {
    if (!validName(e.name)) throw new PosError('الاسم مطلوب')
    if (!validPrice(e.price)) throw new PosError('السعر غير صحيح')
    const { m } = this.db.prepare(`SELECT COALESCE(MAX(sort), -1) + 1 AS m FROM ${table}`).get() as { m: number }
    const r = this.db.prepare(`INSERT INTO ${table} (name, price, sort) VALUES (?, ?, ?)`).run(e.name.trim(), e.price, m)
    return toMenu(this.db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(Number(r.lastInsertRowid)) as Row)
  }
  private updateMenu(table: MenuTable, id: number, p: Partial<Pick<MenuEntry, 'name' | 'price' | 'active' | 'sort'>>): MenuEntry {
    const cur = this.db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Row | undefined
    if (!cur) throw new PosError('العنصر غير موجود')
    const name = p.name ?? cur.name
    const price = p.price ?? cur.price
    if (!validName(name)) throw new PosError('الاسم مطلوب')
    if (!validPrice(price)) throw new PosError('السعر غير صحيح')
    const active = p.active === undefined ? cur.active : p.active ? 1 : 0
    const sort = p.sort ?? cur.sort
    this.db.prepare(`UPDATE ${table} SET name = ?, price = ?, active = ?, sort = ? WHERE id = ?`).run(name.trim(), price, active, sort, id)
    return toMenu(this.db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Row)
  }

  listSizes(all = false) { return this.listMenu('sizes', all) }
  updateSize(id: number, p: Partial<MenuEntry>) { return this.updateMenu('sizes', id, p) }
  listAddons(all = false) { return this.listMenu('addons', all) }
  createAddon(e: { name: string; price: number }) { return this.createMenu('addons', e) }
  updateAddon(id: number, p: Partial<MenuEntry>) { return this.updateMenu('addons', id, p) }
  listItems(all = false) { return this.listMenu('items', all) }
  createItem(e: { name: string; price: number }) { return this.createMenu('items', e) }
  updateItem(id: number, p: Partial<MenuEntry>) { return this.updateMenu('items', id, p) }
  listAreas(all = false) { return this.listMenu('delivery_areas', all) }
  createArea(e: { name: string; price: number }) { return this.createMenu('delivery_areas', e) }
  updateArea(id: number, p: Partial<MenuEntry>) { return this.updateMenu('delivery_areas', id, p) }

  // ---------- users ----------
  listUsers(): User[] {
    return (this.db.prepare('SELECT * FROM users ORDER BY id').all() as Row[]).map(toUser)
  }
  getUser(id: number): User | null {
    const r = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Row | undefined
    return r ? toUser(r) : null
  }
  verifyPin(pin: string): User | null {
    if (!isValidPin(pin)) return null
    const rows = this.db.prepare('SELECT * FROM users WHERE active = 1').all() as Row[]
    const r = rows.find((u) => checkPin(pin, u.pin_hash))
    return r ? toUser(r) : null
  }
  private assertPinFree(pin: string, exceptId?: number) {
    const rows = this.db.prepare('SELECT id, pin_hash FROM users').all() as Row[]
    if (rows.some((u) => u.id !== exceptId && checkPin(pin, u.pin_hash))) throw new PosError('هذا الرقم السري مستخدم لموظف آخر')
  }
  createUser(u: { name: string; pin: string; role: Role }): User {
    if (!validName(u.name)) throw new PosError('الاسم مطلوب')
    if (!isValidPin(u.pin)) throw new PosError('الرقم السري يجب أن يكون 4 أرقام')
    if (u.role !== 'admin' && u.role !== 'cashier') throw new PosError('الصلاحية غير صحيحة')
    this.assertPinFree(u.pin)
    const r = this.db.prepare('INSERT INTO users (name, pin_hash, role) VALUES (?, ?, ?)').run(u.name.trim(), hashPin(u.pin), u.role)
    return this.getUser(Number(r.lastInsertRowid))!
  }
  updateUser(id: number, p: { name?: string; role?: Role; active?: boolean; pin?: string }, actorId?: number): User {
    const cur = this.getUser(id)
    if (!cur) throw new PosError('الموظف غير موجود')
    if (actorId === id && (p.active === false || (p.role !== undefined && p.role !== cur.role))) {
      throw new PosError('لا يمكنك إيقاف حسابك أو تغيير صلاحيتك بنفسك')
    }
    const name = p.name ?? cur.name
    const role = p.role ?? cur.role
    const active = p.active ?? cur.active
    if (!validName(name)) throw new PosError('الاسم مطلوب')
    if (cur.role === 'admin' && cur.active && (role !== 'admin' || !active)) {
      const { n } = this.db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1").get() as { n: number }
      if (n <= 1) throw new PosError('لا يمكن إيقاف آخر مدير')
    }
    this.db.prepare('UPDATE users SET name = ?, role = ?, active = ? WHERE id = ?').run(name.trim(), role, active ? 1 : 0, id)
    if (p.pin !== undefined) this.changePin(id, p.pin, false)
    return this.getUser(id)!
  }
  changePin(id: number, pin: string, clearMustChange = true) {
    if (!isValidPin(pin)) throw new PosError('الرقم السري يجب أن يكون 4 أرقام')
    if (pin === '0000') throw new PosError('اختر رقماً سرياً غير 0000')
    this.assertPinFree(pin, id)
    this.db.prepare(`UPDATE users SET pin_hash = ?${clearMustChange ? ', must_change_pin = 0' : ''} WHERE id = ?`).run(hashPin(pin), id)
  }

  // ---------- internal key/value (not user settings) ----------
  getMeta(key: string): string {
    const r = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(`meta.${key}`) as { value: string } | undefined
    return r ? JSON.parse(r.value) : ''
  }
  setMeta(key: string, value: string) {
    this.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(`meta.${key}`, JSON.stringify(value))
  }

  // ---------- settings ----------
  getSettings(): Settings {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]
    const s: Settings = { ...DEFAULT_SETTINGS }
    for (const { key, value } of rows) {
      if (key in s) (s as any)[key] = JSON.parse(value)
    }
    return s
  }
  setSettings(p: Partial<Settings>): Settings {
    const allowed = Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]
    for (const k of ['taxPct', 'servicePct'] as const) {
      if (p[k] !== undefined && !(typeof p[k] === 'number' && p[k]! >= 0 && p[k]! <= 100)) throw new PosError('النسبة يجب أن تكون بين 0 و 100')
    }
    if (p.paperWidth !== undefined && p.paperWidth !== 80 && p.paperWidth !== 58) throw new PosError('عرض الورق غير صحيح')
    if (p.deliveryFee !== undefined && !validPrice(p.deliveryFee)) throw new PosError('رسوم التوصيل غير صحيحة')
    if (p.kitchenTicket !== undefined && typeof p.kitchenTicket !== 'boolean') throw new PosError('إعداد غير صحيح')
    if (p.kitchenPrinterName !== undefined && (typeof p.kitchenPrinterName !== 'string' || p.kitchenPrinterName.length > 200)) throw new PosError('اسم الطابعة غير صحيح')
    for (const k of ['addonsTitle', 'itemsTitle'] as const) {
      if (p[k] === undefined) continue
      if (typeof p[k] !== 'string' || !p[k]!.trim() || p[k]!.trim().length > 40) throw new PosError('اسم القسم مطلوب (حتى 40 حرفاً)')
      p = { ...p, [k]: p[k]!.trim() }
    }
    const stmt = this.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    for (const k of allowed) if (p[k] !== undefined) stmt.run(k, JSON.stringify(p[k]))
    return this.getSettings()
  }

  // ---------- shifts ----------
  private toShift(r: Row): Shift {
    return { id: r.id, userId: r.user_id, userName: r.user_name, openedAt: r.opened_at, openingCash: r.opening_cash, closedAt: r.closed_at, countedCash: r.counted_cash }
  }
  currentShift(): Shift | null {
    const r = this.db.prepare('SELECT s.*, u.name AS user_name FROM shifts s JOIN users u ON u.id = s.user_id WHERE s.closed_at IS NULL ORDER BY s.id DESC LIMIT 1').get() as Row | undefined
    return r ? this.toShift(r) : null
  }
  /** The open shift, but only if it belongs to `userId`; throws a message naming its owner otherwise. */
  private ownShift(userId: number): Shift {
    const shift = this.currentShift()
    if (!shift) throw new PosError('افتح الوردية أولاً')
    if (shift.userId !== userId) throw new PosError(`الوردية المفتوحة باسم ${shift.userName}، سجّل الدخول من جديد واستلمها بعد عدّ الدرج`)
    return shift
  }
  hasOwnOpenShift(userId: number): boolean {
    return this.currentShift()?.userId === userId
  }
  openShift(userId: number, openingCash: number, now = new Date()): Shift {
    if (!validPrice(openingCash)) throw new PosError('مبلغ البداية غير صحيح')
    return this.tx(() => {
      const cur = this.currentShift()
      if (cur) throw new PosError(cur.userId === userId ? 'ورديتك مفتوحة بالفعل' : `وردية ${cur.userName} مفتوحة، عُدّ الدرج لاستلامها`)
      this.db.prepare('INSERT INTO shifts (user_id, opened_at, opening_cash) VALUES (?, ?, ?)').run(userId, localDateTime(now), openingCash)
      this.audit(userId, 'shift.open', { openingCash })
      return this.currentShift()!
    })
  }
  /**
   * Take over someone else's open shift: the counted cash closes theirs (closed_by = taker)
   * and opens the taker's shift with the same amount, in one transaction.
   */
  handoverShift(userId: number, countedCash: number, now = new Date()): Shift {
    if (!validPrice(countedCash)) throw new PosError('المبلغ غير صحيح')
    return this.tx(() => {
      const cur = this.currentShift()
      if (!cur) throw new PosError('لا توجد وردية مفتوحة لاستلامها')
      if (cur.userId === userId) throw new PosError('هذه ورديتك، لا تحتاج استلامها')
      const at = localDateTime(now)
      this.db.prepare('UPDATE shifts SET closed_at = ?, closed_by = ?, counted_cash = ? WHERE id = ?').run(at, userId, countedCash, cur.id)
      this.db.prepare('INSERT INTO shifts (user_id, opened_at, opening_cash) VALUES (?, ?, ?)').run(userId, at, countedCash)
      const mine = this.currentShift()!
      this.audit(userId, 'shift.handover', { fromShiftId: cur.id, fromUserId: cur.userId, toShiftId: mine.id, countedCash })
      return mine
    })
  }
  shiftReport(shiftId: number): ZReport {
    const s = this.db.prepare(`SELECT s.*, u.name AS user_name, c.name AS closed_by_name FROM shifts s
      JOIN users u ON u.id = s.user_id LEFT JOIN users c ON c.id = s.closed_by WHERE s.id = ?`).get(shiftId) as Row | undefined
    if (!s) throw new PosError('الوردية غير موجودة')
    const agg = this.db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'paid' THEN 1 END), 0) AS paid_n,
        COALESCE(SUM(CASE WHEN status = 'paid' THEN total END), 0) AS paid_total,
        COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 END), 0) AS c_n,
        COALESCE(SUM(CASE WHEN status = 'cancelled' THEN total END), 0) AS c_total
      FROM orders WHERE shift_id = ?`).get(shiftId) as Row
    const { d } = this.db.prepare('SELECT COALESCE(SUM(amount), 0) AS d FROM expenses WHERE shift_id = ? AND from_drawer = 1 AND deleted_at IS NULL').get(shiftId) as { d: number }
    const expectedCash = s.opening_cash + agg.paid_total - d
    // who actually sold: shifts saved before v0.4.1 may hold other users' orders
    const cashiers = (this.db.prepare(`SELECT o.user_id, u.name, COUNT(*) AS n, SUM(o.total) AS revenue FROM orders o JOIN users u ON u.id = o.user_id
      WHERE o.shift_id = ? AND o.status = 'paid' GROUP BY o.user_id ORDER BY revenue DESC, o.user_id`).all(shiftId) as Row[])
      .map((r) => ({ userId: r.user_id as number, name: r.name as string, orders: r.n as number, revenue: r.revenue as number }))
    return {
      shiftId, openedAt: s.opened_at, closedAt: s.closed_at, openedBy: s.user_name, userId: s.user_id, closedBy: s.closed_by_name ?? null,
      closedById: s.closed_by ?? null, cashiers,
      openingCash: s.opening_cash, ordersCount: agg.paid_n, revenue: agg.paid_total,
      cancelledCount: agg.c_n, cancelledTotal: agg.c_total, drawerExpenses: d, expectedCash,
      countedCash: s.counted_cash, difference: s.counted_cash == null ? null : s.counted_cash - expectedCash
    }
  }

  /** Shifts opened in the date range (by local date), newest first. `userId` matches the opener or anyone who sold in it. */
  listShifts(f: { from: string; to: string; userId?: number }): ZReport[] {
    const u = f.userId ?? null
    const rows = this.db.prepare(`SELECT id FROM shifts s WHERE substr(opened_at, 1, 10) BETWEEN ? AND ?
      AND (? IS NULL OR s.user_id = ? OR EXISTS (SELECT 1 FROM orders o WHERE o.shift_id = s.id AND o.user_id = ?))
      ORDER BY id DESC LIMIT 500`).all(f.from, f.to, u, u, u) as Row[]
    return rows.map((r) => this.shiftReport(r.id))
  }

  closeShift(userId: number, countedCash: number, now = new Date()): ZReport {
    if (!validPrice(countedCash)) throw new PosError('المبلغ غير صحيح')
    return this.tx(() => {
      if (!this.currentShift()) throw new PosError('لا توجد وردية مفتوحة')
      const cur = this.ownShift(userId)
      this.db.prepare('UPDATE shifts SET closed_at = ?, closed_by = ?, counted_cash = ? WHERE id = ?').run(localDateTime(now), userId, countedCash, cur.id)
      this.audit(userId, 'shift.close', { shiftId: cur.id, countedCash })
      return this.shiftReport(cur.id)
    })
  }

  // ---------- orders ----------
  /** Re-prices each line from the database so the renderer cannot change prices. */
  private priceLines(lines: CartLine[]): CartLine[] {
    if (!Array.isArray(lines) || lines.length === 0) throw new PosError('الطلب فارغ')
    if (lines.length > 200) throw new PosError('عدد الأصناف كبير جداً')
    const sizes = new Map(this.listSizes().map((s) => [s.id, s]))
    const items = new Map(this.listItems().map((s) => [s.id, s]))
    const addons = new Map(this.listAddons().map((s) => [s.id, s]))
    return lines.map((l) => {
      if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > MAX_QTY) throw new PosError(`الكمية يجب أن تكون بين 1 و ${MAX_QTY}`)
      const src = l.kind === 'koshary' ? sizes.get(l.refId) : l.kind === 'item' ? items.get(l.refId) : l.kind === 'addon' ? addons.get(l.refId) : undefined
      if (!src) throw new PosError('صنف غير متاح، حدّث الصفحة')
      const lineAddons = l.kind === 'koshary' ? (l.addons ?? []).map((a) => {
        const ad = addons.get(a.id)
        if (!ad) throw new PosError('إضافة غير متاحة، حدّث الصفحة')
        return { id: ad.id, name: ad.name, price: ad.price }
      }) : []
      return { kind: l.kind, refId: src.id, name: src.name, unitPrice: src.price, addons: lineAddons, qty: l.qty }
    })
  }

  nextDailyNo(now = new Date()): number {
    const { n } = this.db.prepare('SELECT COALESCE(MAX(daily_no), 0) + 1 AS n FROM orders WHERE business_date = ?').get(localDate(now)) as { n: number }
    return n
  }

  createOrder(input: CreateOrderInput, now = new Date()): Order {
    if (typeof input.clientRef !== 'string' || input.clientRef.length < 1 || input.clientRef.length > 64) throw new PosError('طلب غير صحيح')
    const existing = this.db.prepare('SELECT id FROM orders WHERE client_ref = ?').get(input.clientRef) as Row | undefined
    if (existing) return this.getOrder(existing.id)!
    if (!['dine_in', 'takeaway', 'delivery'].includes(input.type)) throw new PosError('نوع الطلب غير صحيح')
    if (!validPrice(input.received)) throw new PosError('المبلغ المستلم غير صحيح')
    const note = typeof input.note === 'string' && input.note.trim() ? input.note.trim() : null
    if (note && note.length > 120) throw new PosError('الملاحظة طويلة (120 حرف كحد أقصى)')
    let customer: { name: string | null; phone: string; address: string } | null = null
    if (input.type === 'delivery') {
      const c = input.customer ?? {}
      const phone = typeof c.phone === 'string' ? c.phone.trim() : ''
      const address = typeof c.address === 'string' ? c.address.trim() : ''
      const name = typeof c.name === 'string' && c.name.trim() ? c.name.trim().slice(0, 60) : null
      if (!/^\+?[\d\s-]{6,20}$/.test(phone)) throw new PosError('اكتب رقم التليفون للتوصيل')
      if (address.length < 2 || address.length > 200) throw new PosError('اكتب العنوان للتوصيل')
      customer = { name, phone, address }
    }

    return this.tx(() => {
      const shift = this.ownShift(input.userId)
      const lines = this.priceLines(input.lines)
      const s = this.getSettings()
      let area: Row | null = null
      if (input.type === 'delivery') {
        if (input.deliveryAreaId == null) throw new PosError('اختر منطقة التوصيل')
        const id = Number(input.deliveryAreaId)
        area = Number.isInteger(id) ? (this.db.prepare('SELECT * FROM delivery_areas WHERE id = ? AND active = 1').get(id) as Row | undefined) ?? null : null
        // picked in the pay dialog, then switched off or removed by the admin before paying
        if (!area) throw new PosError('منطقة التوصيل لم تعد متاحة، اختر منطقة أخرى')
      }
      const t = computeTotals(lines, { taxPct: s.taxPct, servicePct: s.servicePct }, { type: input.type, deliveryFee: area?.price ?? 0 })
      if (input.received < t.total) throw new PosError('المبلغ المستلم أقل من الإجمالي')
      const date = localDate(now)
      const { n } = this.db.prepare('SELECT COALESCE(MAX(daily_no), 0) + 1 AS n FROM orders WHERE business_date = ?').get(date) as { n: number }
      const r = this.db.prepare(`INSERT INTO orders (client_ref, daily_no, business_date, created_at, hour, type, subtotal, service, tax, total, received, change, user_id, shift_id,
          delivery_fee, customer_name, customer_phone, customer_address, note, delivery_area_id, delivery_area_name)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(input.clientRef, n, date, localDateTime(now), now.getHours(), input.type, t.subtotal, t.service, t.tax, t.total, input.received, input.received - t.total, input.userId, shift.id,
          t.deliveryFee, customer?.name ?? null, customer?.phone ?? null, customer?.address ?? null, note, area?.id ?? null, area?.name ?? null)
      const orderId = Number(r.lastInsertRowid)
      const insLine = this.db.prepare('INSERT INTO order_lines (order_id, kind, ref_id, name, unit_price, qty, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)')
      const insAddon = this.db.prepare('INSERT INTO order_line_addons (line_id, addon_id, name, price) VALUES (?, ?, ?, ?)')
      for (const l of lines) {
        const unit = l.unitPrice + l.addons.reduce((a, b) => a + b.price, 0)
        const lr = insLine.run(orderId, l.kind, l.refId, l.name, l.unitPrice, l.qty, unit * l.qty)
        for (const a of l.addons) insAddon.run(Number(lr.lastInsertRowid), a.id, a.name, a.price)
      }
      return this.getOrder(orderId)!
    })
  }

  private toOrder(r: Row, lines: OrderLine[]): Order {
    return {
      id: r.id, dailyNo: r.daily_no, businessDate: r.business_date, createdAt: r.created_at, type: r.type,
      subtotal: r.subtotal, service: r.service, tax: r.tax, total: r.total, received: r.received, change: r.change,
      status: r.status, userId: r.user_id, userName: r.user_name, shiftId: r.shift_id, cancelReason: r.cancel_reason, lines,
      deliveryFee: r.delivery_fee ?? 0, customerName: r.customer_name ?? null, customerPhone: r.customer_phone ?? null, customerAddress: r.customer_address ?? null, note: r.note ?? null,
      deliveryAreaId: r.delivery_area_id ?? null, deliveryAreaName: r.delivery_area_name ?? null
    }
  }

  getOrder(id: number): Order | null {
    const r = this.db.prepare('SELECT o.*, u.name AS user_name FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?').get(id) as Row | undefined
    if (!r) return null
    const lines = this.db.prepare('SELECT * FROM order_lines WHERE order_id = ? ORDER BY id').all(id) as Row[]
    const addonStmt = this.db.prepare('SELECT * FROM order_line_addons WHERE line_id = ? ORDER BY id')
    return this.toOrder(r, lines.map((l) => ({
      kind: l.kind, refId: l.ref_id, name: l.name, unitPrice: l.unit_price, qty: l.qty, lineTotal: l.line_total,
      addons: (addonStmt.all(l.id) as Row[]).map((a) => ({ id: a.addon_id, name: a.name, price: a.price }))
    })))
  }

  listOrders(f: { from: string; to: string; limit?: number }): Order[] {
    const ids = this.db.prepare('SELECT id FROM orders WHERE business_date BETWEEN ? AND ? ORDER BY id DESC LIMIT ?')
      .all(f.from, f.to, Math.min(f.limit ?? 500, 2000)) as Row[]
    return ids.map((r) => this.getOrder(r.id)!)
  }

  cancelOrder(id: number, adminId: number, reason: string, now = new Date()): Order {
    const admin = this.getUser(adminId)
    if (!admin || admin.role !== 'admin' || !admin.active) throw new PosError('الإلغاء يحتاج صلاحية مدير')
    if (typeof reason !== 'string' || reason.trim().length < 2) throw new PosError('اكتب سبب الإلغاء')
    return this.tx(() => {
      const o = this.getOrder(id)
      if (!o) throw new PosError('الطلب غير موجود')
      if (o.status === 'cancelled') throw new PosError('الطلب ملغي بالفعل')
      this.db.prepare("UPDATE orders SET status = 'cancelled', cancelled_at = ?, cancelled_by = ?, cancel_reason = ? WHERE id = ?")
        .run(localDateTime(now), adminId, reason.trim().slice(0, 200), id)
      this.audit(adminId, 'order.cancel', { orderId: id, reason })
      return this.getOrder(id)!
    })
  }

  // ---------- expenses ----------
  private requireAdmin(actor: User | null | undefined) {
    if (!actor || actor.role !== 'admin') throw new PosError('هذه العملية للمدير فقط')
  }
  listExpenseCategories(all = false): ExpenseCategory[] {
    return (this.db.prepare(`SELECT * FROM expense_categories ${all ? '' : 'WHERE active = 1'} ORDER BY sort, id`).all() as Row[])
      .map((r) => ({ id: r.id, name: r.name, sort: r.sort, active: !!r.active }))
  }
  createExpenseCategory(name: string): ExpenseCategory {
    if (!validName(name)) throw new PosError('الاسم مطلوب')
    const { m } = this.db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS m FROM expense_categories').get() as { m: number }
    const r = this.db.prepare('INSERT INTO expense_categories (name, sort) VALUES (?, ?)').run(name.trim(), m)
    return this.listExpenseCategories(true).find((c) => c.id === Number(r.lastInsertRowid))!
  }
  updateExpenseCategory(id: number, p: { name?: string; active?: boolean }): ExpenseCategory {
    const cur = this.listExpenseCategories(true).find((c) => c.id === id)
    if (!cur) throw new PosError('التصنيف غير موجود')
    const name = p.name ?? cur.name
    if (!validName(name)) throw new PosError('الاسم مطلوب')
    this.db.prepare('UPDATE expense_categories SET name = ?, active = ? WHERE id = ?').run(name.trim(), (p.active ?? cur.active) ? 1 : 0, id)
    return this.listExpenseCategories(true).find((c) => c.id === id)!
  }
  private toExpense(r: Row): Expense {
    return {
      id: r.id, businessDate: r.business_date, createdAt: r.created_at, categoryId: r.category_id, categoryName: r.category_name,
      amount: r.amount, note: r.note, userId: r.user_id, userName: r.user_name, shiftId: r.shift_id, fromDrawer: !!r.from_drawer, stockMoveId: r.stock_move_id
    }
  }
  private getExpense(id: number): Expense | null {
    const r = this.db.prepare(`SELECT e.*, c.name AS category_name, u.name AS user_name FROM expenses e
      JOIN expense_categories c ON c.id = e.category_id JOIN users u ON u.id = e.user_id WHERE e.id = ?`).get(id) as Row | undefined
    return r ? this.toExpense(r) : null
  }
  /** Cashiers always pay from the drawer (needs an open shift); admins choose. */
  addExpense(input: { categoryId: number; amount: number; note?: string; fromDrawer?: boolean; stockMoveId?: number }, actor: User, now = new Date()): Expense {
    if (!Number.isInteger(input.amount) || input.amount <= 0 || input.amount > MAX_RECEIVED) throw new PosError('المبلغ غير صحيح')
    const cat = this.listExpenseCategories().find((c) => c.id === input.categoryId)
    if (!cat) throw new PosError('اختر تصنيف المصروف')
    const note = typeof input.note === 'string' && input.note.trim() ? input.note.trim().slice(0, 200) : null
    const fromDrawer = actor.role === 'cashier' ? true : !!input.fromDrawer
    // a cashier only pays from their own shift's drawer; the admin may take from whoever's drawer is open
    const shift = fromDrawer && actor.role === 'cashier' ? this.ownShift(actor.id) : this.currentShift()
    if (fromDrawer && !shift) throw new PosError('افتح الوردية أولاً لصرف مبلغ من الدرج')
    const r = this.db.prepare(`INSERT INTO expenses (business_date, created_at, category_id, amount, note, user_id, shift_id, from_drawer, stock_move_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(localDate(now), localDateTime(now), cat.id, input.amount, note, actor.id, fromDrawer ? shift!.id : null, fromDrawer ? 1 : 0, input.stockMoveId ?? null)
    const e = this.getExpense(Number(r.lastInsertRowid))!
    this.audit(actor.id, 'expense.add', { id: e.id, amount: e.amount, category: cat.name })
    return e
  }
  listExpenses(f: { from: string; to: string }): Expense[] {
    return (this.db.prepare(`SELECT e.*, c.name AS category_name, u.name AS user_name FROM expenses e
      JOIN expense_categories c ON c.id = e.category_id JOIN users u ON u.id = e.user_id
      WHERE e.deleted_at IS NULL AND e.business_date BETWEEN ? AND ? ORDER BY e.id DESC LIMIT 2000`).all(f.from, f.to) as Row[]).map((r) => this.toExpense(r))
  }
  listShiftExpenses(shiftId: number): Expense[] {
    return (this.db.prepare(`SELECT e.*, c.name AS category_name, u.name AS user_name FROM expenses e
      JOIN expense_categories c ON c.id = e.category_id JOIN users u ON u.id = e.user_id
      WHERE e.deleted_at IS NULL AND e.shift_id = ? ORDER BY e.id DESC`).all(shiftId) as Row[]).map((r) => this.toExpense(r))
  }
  deleteExpense(id: number, actor: User, now = new Date()) {
    this.requireAdmin(actor)
    const e = this.getExpense(id)
    if (!e) throw new PosError('المصروف غير موجود')
    this.db.prepare('UPDATE expenses SET deleted_at = ?, deleted_by = ? WHERE id = ? AND deleted_at IS NULL').run(localDateTime(now), actor.id, id)
    this.audit(actor.id, 'expense.delete', { id, amount: e.amount, category: e.categoryName })
  }

  // ---------- inventory ----------
  listStockItems(all = false): StockItem[] {
    return (this.db.prepare(`SELECT i.*, COALESCE((SELECT SUM(CASE WHEN kind = 'in' THEN qty ELSE -qty END) FROM stock_moves m WHERE m.item_id = i.id), 0) AS bal
      FROM stock_items i ${all ? '' : 'WHERE i.active = 1'} ORDER BY i.sort, i.id`).all() as Row[]).map((r) => {
      const qty = Math.round(r.bal * 1000) / 1000
      return { id: r.id, name: r.name, unit: r.unit, minQty: r.min_qty, sort: r.sort, active: !!r.active, qty, low: r.min_qty > 0 && qty < r.min_qty }
    })
  }
  createStockItem(p: { name: string; unit: string; minQty?: number }, actor: User): StockItem {
    this.requireAdmin(actor)
    if (!validName(p.name)) throw new PosError('الاسم مطلوب')
    if (!validName(p.unit) || p.unit.length > 20) throw new PosError('الوحدة مطلوبة')
    const min = Number(p.minQty ?? 0)
    if (!Number.isFinite(min) || min < 0 || min > 1e6) throw new PosError('الحد الأدنى غير صحيح')
    const { m } = this.db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS m FROM stock_items').get() as { m: number }
    const r = this.db.prepare('INSERT INTO stock_items (name, unit, min_qty, sort) VALUES (?, ?, ?, ?)').run(p.name.trim(), p.unit.trim(), min, m)
    return this.listStockItems(true).find((i) => i.id === Number(r.lastInsertRowid))!
  }
  updateStockItem(id: number, p: { name?: string; unit?: string; minQty?: number; active?: boolean }): StockItem {
    const cur = this.listStockItems(true).find((i) => i.id === id)
    if (!cur) throw new PosError('الصنف غير موجود')
    const name = p.name ?? cur.name, unit = p.unit ?? cur.unit, min = Number(p.minQty ?? cur.minQty)
    if (!validName(name)) throw new PosError('الاسم مطلوب')
    if (!validName(unit) || unit.length > 20) throw new PosError('الوحدة مطلوبة')
    if (!Number.isFinite(min) || min < 0 || min > 1e6) throw new PosError('الحد الأدنى غير صحيح')
    this.db.prepare('UPDATE stock_items SET name = ?, unit = ?, min_qty = ?, active = ? WHERE id = ?').run(name.trim(), unit.trim(), min, (p.active ?? cur.active) ? 1 : 0, id)
    return this.listStockItems(true).find((i) => i.id === id)!
  }
  /** Records stock in/out. Receiving with a cost also books a raw-materials expense, linked both ways. */
  addStockMove(input: { itemId: number; kind: 'in' | 'out'; qty: number; cost?: number; note?: string }, actor: User, now = new Date()): StockMove {
    if (input.kind !== 'in' && input.kind !== 'out') throw new PosError('نوع الحركة غير صحيح')
    const qty = Math.round(Number(input.qty) * 1000) / 1000
    if (!Number.isFinite(qty) || qty <= 0 || qty > 100000) throw new PosError('الكمية غير صحيحة')
    const item = this.listStockItems().find((i) => i.id === input.itemId)
    if (!item) throw new PosError('الصنف غير موجود')
    const cost = input.kind === 'in' && input.cost ? input.cost : null
    if (cost !== null && (!Number.isInteger(cost) || cost < 0 || cost > MAX_RECEIVED)) throw new PosError('التكلفة غير صحيحة')
    const note = typeof input.note === 'string' && input.note.trim() ? input.note.trim().slice(0, 200) : null
    return this.tx(() => {
      const shift = this.currentShift()
      const r = this.db.prepare(`INSERT INTO stock_moves (item_id, kind, qty, cost, note, user_id, shift_id, created_at, business_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(item.id, input.kind, qty, cost, note, actor.id, shift?.id ?? null, localDateTime(now), localDate(now))
      const moveId = Number(r.lastInsertRowid)
      if (cost) {
        const cats = this.listExpenseCategories()
        const catId = (cats.find((c) => c.name === 'خامات') ?? cats.find((c) => c.name === 'أخرى') ?? cats[0])?.id
        if (!catId) throw new PosError('أضف تصنيف مصروفات أولاً')
        const e = this.addExpense({ categoryId: catId, amount: cost, note: `استلام ${qty} ${item.unit} ${item.name}`, stockMoveId: moveId }, actor, now)
        this.db.prepare('UPDATE stock_moves SET expense_id = ? WHERE id = ?').run(e.id, moveId)
      }
      this.audit(actor.id, 'stock.move', { moveId, item: item.name, kind: input.kind, qty })
      return this.listStockMoves({ limit: 1, id: moveId })[0]
    })
  }
  listStockMoves(f: { itemId?: number; limit?: number; id?: number } = {}): StockMove[] {
    return (this.db.prepare(`SELECT m.*, i.name AS item_name, i.unit, u.name AS user_name FROM stock_moves m
      JOIN stock_items i ON i.id = m.item_id JOIN users u ON u.id = m.user_id
      WHERE (? IS NULL OR m.item_id = ?) AND (? IS NULL OR m.id = ?) ORDER BY m.id DESC LIMIT ?`)
      .all(f.itemId ?? null, f.itemId ?? null, f.id ?? null, f.id ?? null, Math.min(f.limit ?? 200, 1000)) as Row[]).map((r) => ({
      id: r.id, itemId: r.item_id, itemName: r.item_name, unit: r.unit, kind: r.kind, qty: r.qty, cost: r.cost, note: r.note,
      userId: r.user_id, userName: r.user_name, createdAt: r.created_at, expenseId: r.expense_id
    }))
  }
}

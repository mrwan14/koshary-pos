import { describe, it, expect, beforeEach } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { openDb } from './schema'
import { Repo, PosError } from './repo'
import type { CartLine } from '../../shared/pricing'

let repo: Repo
const at = (iso: string) => new Date(iso)

beforeEach(() => {
  repo = new Repo(openDb(new DatabaseSync(':memory:')))
})

const largeOnions = (qty = 2): CartLine => {
  const size = repo.listSizes().find((s) => s.name === 'كبير')!
  const addon = repo.listAddons().find((a) => a.name === 'بصل مقرمش')!
  return { kind: 'koshary', refId: size.id, name: size.name, unitPrice: size.price, addons: [{ id: addon.id, name: addon.name, price: addon.price }], qty }
}

function adminId() { return repo.verifyPin('0000')!.id }

describe('seed', () => {
  it('creates 4 sizes, add-ons, and an admin with PIN 0000 that must change it', () => {
    expect(repo.listSizes().map((s) => s.name)).toEqual(['صغير', 'وسط', 'كبير', 'عائلي'])
    expect(repo.listAddons().length).toBeGreaterThan(0)
    const u = repo.verifyPin('0000')!
    expect(u.role).toBe('admin')
    expect(u.mustChangePin).toBe(true)
  })
  it('seeding twice does not duplicate', () => {
    const db = new DatabaseSync(':memory:')
    openDb(db); openDb(db)
    expect(new Repo(db).listSizes().length).toBe(4)
  })
})

describe('users and PINs', () => {
  it('stores PINs hashed, rejects wrong PIN', () => {
    expect(repo.verifyPin('1234')).toBeNull()
    const row = repo.db.prepare('SELECT pin_hash FROM users').get() as { pin_hash: string }
    expect(row.pin_hash).not.toContain('0000')
  })
  it('rejects non 4-digit PINs and duplicate PINs', () => {
    expect(() => repo.createUser({ name: 'أحمد', pin: '12', role: 'cashier' })).toThrow(PosError)
    repo.createUser({ name: 'أحمد', pin: '1111', role: 'cashier' })
    expect(() => repo.createUser({ name: 'محمد', pin: '1111', role: 'cashier' })).toThrow(PosError)
  })
  it('changePin clears mustChangePin', () => {
    const id = adminId()
    repo.changePin(id, '9876')
    expect(repo.verifyPin('0000')).toBeNull()
    expect(repo.verifyPin('9876')!.mustChangePin).toBe(false)
  })
  it('inactive users cannot log in', () => {
    const u = repo.createUser({ name: 'أحمد', pin: '1111', role: 'cashier' })
    repo.updateUser(u.id, { active: false })
    expect(repo.verifyPin('1111')).toBeNull()
  })
})

describe('shifts', () => {
  it('requires an open shift to sell', () => {
    expect(() => repo.createOrder({ clientRef: 'a', userId: adminId(), type: 'takeaway', lines: [largeOnions()], received: 10000 }, at('2026-11-21T12:00:00'))).toThrow(/وردية/)
  })
  it('only one open shift at a time', () => {
    repo.openShift(adminId(), 50000)
    expect(() => repo.openShift(adminId(), 0)).toThrow(PosError)
  })
  it('AC7: z-report expected vs counted', () => {
    const uid = adminId()
    repo.openShift(uid, 50000)
    // two orders of 600 = 1200 total cash sales
    const item = repo.createItem({ name: 'طبق', price: 60000 })
    const line: CartLine = { kind: 'item', refId: item.id, name: 'x', unitPrice: 60000, addons: [], qty: 1 }
    repo.createOrder({ clientRef: '1', userId: uid, type: 'takeaway', lines: [line], received: 60000 }, at('2026-11-21T12:00:00'))
    repo.createOrder({ clientRef: '2', userId: uid, type: 'takeaway', lines: [line], received: 60000 }, at('2026-11-21T12:05:00'))
    const z = repo.closeShift(uid, 169000, at('2026-11-21T22:00:00'))
    expect(z.ordersCount).toBe(2)
    expect(z.revenue).toBe(120000)
    expect(z.expectedCash).toBe(170000)
    expect(z.difference).toBe(-1000)
    expect(repo.currentShift()).toBeNull()
  })
})

describe('orders', () => {
  beforeEach(() => { repo.openShift(adminId(), 0) })

  it('saves totals and snapshot lines', () => {
    const o = repo.createOrder({ clientRef: 'x1', userId: adminId(), type: 'dine_in', lines: [largeOnions()], received: 20000 }, at('2026-11-21T12:00:00'))
    const size = repo.listSizes().find((s) => s.name === 'كبير')!
    const addon = repo.listAddons().find((a) => a.name === 'بصل مقرمش')!
    expect(o.total).toBe((size.price + addon.price) * 2)
    expect(o.change).toBe(20000 - o.total)
    expect(o.lines[0].addons[0].name).toBe('بصل مقرمش')
    expect(o.type).toBe('dine_in')
  })

  it('AC5: price changes do not alter past orders', () => {
    const o = repo.createOrder({ clientRef: 'x1', userId: adminId(), type: 'takeaway', lines: [largeOnions(1)], received: 100000 }, at('2026-11-21T12:00:00'))
    const size = repo.listSizes().find((s) => s.name === 'كبير')!
    repo.updateSize(size.id, { price: size.price + 500 })
    expect(repo.getOrder(o.id)!.total).toBe(o.total)
    expect(repo.getOrder(o.id)!.lines[0].unitPrice).toBe(size.price)
  })

  it('AC3: daily number restarts each local day', () => {
    const uid = adminId()
    const mk = (ref: string, iso: string) => repo.createOrder({ clientRef: ref, userId: uid, type: 'takeaway', lines: [largeOnions(1)], received: 100000 }, at(iso))
    expect(mk('a', '2026-11-21T10:00:00').dailyNo).toBe(1)
    expect(mk('b', '2026-11-21T23:59:00').dailyNo).toBe(2)
    expect(mk('c', '2026-11-22T00:01:00').dailyNo).toBe(1)
  })

  it('double submit with the same clientRef returns the same order', () => {
    const input = { clientRef: 'dup', userId: adminId(), type: 'takeaway' as const, lines: [largeOnions(1)], received: 100000 }
    const a = repo.createOrder(input, at('2026-11-21T12:00:00'))
    const b = repo.createOrder(input, at('2026-11-21T12:00:01'))
    expect(b.id).toBe(a.id)
    expect(repo.listOrders({ from: '2026-11-21', to: '2026-11-21' }).length).toBe(1)
  })

  it('rejects empty cart, bad qty and insufficient cash', () => {
    const uid = adminId()
    const base = { userId: uid, type: 'takeaway' as const, received: 100000 }
    expect(() => repo.createOrder({ ...base, clientRef: '1', lines: [] }, at('2026-11-21T12:00:00'))).toThrow(PosError)
    expect(() => repo.createOrder({ ...base, clientRef: '2', lines: [largeOnions(0)] }, at('2026-11-21T12:00:00'))).toThrow(PosError)
    expect(() => repo.createOrder({ ...base, clientRef: '3', lines: [largeOnions(100)] }, at('2026-11-21T12:00:00'))).toThrow(PosError)
    expect(() => repo.createOrder({ ...base, clientRef: '4', lines: [largeOnions(1)], received: 1 }, at('2026-11-21T12:00:00'))).toThrow(PosError)
  })

  it('sells other items on their own, without any koshary (e.g. one water bottle)', () => {
    const water = repo.createItem({ name: 'مياه', price: 1000 })
    const line: CartLine = { kind: 'item', refId: water.id, name: 'مياه', unitPrice: 1000, addons: [], qty: 1 }
    const o = repo.createOrder({ clientRef: 'w1', userId: adminId(), type: 'takeaway', lines: [line], received: 1000 }, at('2026-11-21T12:00:00'))
    expect(o.lines.map((l) => [l.kind, l.name])).toEqual([['item', 'مياه']])
    expect(o.total).toBe(1000)
  })

  it('sells an add-on on its own, priced from the DB, with no koshary in the order', () => {
    const salsa = repo.listAddons().find((a) => a.name === 'صلصة زيادة')!
    const line = { kind: 'addon', refId: salsa.id, name: 'x', unitPrice: 1, addons: [{ id: salsa.id, name: 'x', price: 1 }], qty: 2 } as CartLine
    const o = repo.createOrder({ clientRef: 'sa1', userId: adminId(), type: 'takeaway', lines: [line], received: 100000 }, at('2026-11-21T12:00:00'))
    expect(o.lines).toEqual([{ kind: 'addon', refId: salsa.id, name: 'صلصة زيادة', unitPrice: salsa.price, qty: 2, lineTotal: salsa.price * 2, addons: [] }])
    expect(o.total).toBe(salsa.price * 2)
  })

  it('rejects a standalone add-on that is not on the menu', () => {
    const line = { kind: 'addon', refId: 9999, name: 'x', unitPrice: 0, addons: [], qty: 1 } as CartLine
    expect(() => repo.createOrder({ clientRef: 'sa2', userId: adminId(), type: 'takeaway', lines: [line], received: 100000 }, at('2026-11-21T12:00:00'))).toThrow(PosError)
  })

  it('uses current DB prices, not prices sent by the client', () => {
    const tampered = { ...largeOnions(1), unitPrice: 1 }
    const o = repo.createOrder({ clientRef: 't', userId: adminId(), type: 'takeaway', lines: [tampered], received: 100000 }, at('2026-11-21T12:00:00'))
    expect(o.lines[0].unitPrice).toBe(repo.listSizes().find((s) => s.name === 'كبير')!.price)
  })

  it('applies tax and service from settings', () => {
    repo.setSettings({ taxPct: 14, servicePct: 12 })
    const line: CartLine = { kind: 'item', refId: 0, name: 'x', unitPrice: 4000, addons: [], qty: 1 }
    const item = repo.createItem({ name: 'بيبسي', price: 4000 })
    const o = repo.createOrder({ clientRef: 'r', userId: adminId(), type: 'dine_in', lines: [{ ...line, refId: item.id }], received: 100000 }, at('2026-11-21T12:00:00'))
    expect([o.subtotal, o.service, o.tax, o.total]).toEqual([4000, 480, 627, 5107])
  })
})

describe('cancel (AC6)', () => {
  it('cashier cannot cancel; admin can with reason and it leaves revenue', () => {
    const admin = adminId()
    const cashier = repo.createUser({ name: 'أحمد', pin: '1111', role: 'cashier' })
    repo.openShift(cashier.id, 0)
    const o = repo.createOrder({ clientRef: 'c', userId: cashier.id, type: 'takeaway', lines: [largeOnions(1)], received: 100000 }, at('2026-11-21T12:00:00'))
    expect(() => repo.cancelOrder(o.id, cashier.id, 'خطأ')).toThrow(/مدير/)
    expect(() => repo.cancelOrder(o.id, admin, '')).toThrow(PosError)
    expect(repo.cancelOrder(o.id, admin, 'طلب خطأ').status).toBe('cancelled')
    expect(() => repo.cancelOrder(o.id, admin, 'مرة أخرى')).toThrow(/بالفعل/)
    const z = repo.shiftReport(o.shiftId)
    expect(z.revenue).toBe(0)
    expect(z.cancelledCount).toBe(1)
  })
  it('cannot deactivate the last admin', () => {
    expect(() => repo.updateUser(adminId(), { active: false })).toThrow(/آخر مدير/)
  })
})

describe('usability guards', () => {
  it('nextDailyNo shows the number the next order will get', () => {
    const uid = adminId()
    repo.openShift(uid, 0)
    expect(repo.nextDailyNo(at('2026-11-21T09:00:00'))).toBe(1)
    repo.createOrder({ clientRef: 'n1', userId: uid, type: 'takeaway', lines: [largeOnions(1)], received: 100000 }, at('2026-11-21T10:00:00'))
    expect(repo.nextDailyNo(at('2026-11-21T11:00:00'))).toBe(2)
    expect(repo.nextDailyNo(at('2026-11-22T08:00:00'))).toBe(1)
  })
  it('an admin cannot switch off their own account', () => {
    const me = adminId()
    repo.createUser({ name: 'مدير 2', pin: '2222', role: 'admin' })
    expect(() => repo.updateUser(me, { active: false }, me)).toThrow(/حسابك/)
    expect(() => repo.updateUser(me, { role: 'cashier' }, me)).toThrow(/حسابك/)
  })
})

describe('delivery and kitchen note (v0.4)', () => {
  beforeEach(() => { repo.openShift(adminId(), 0) })
  const base = () => ({ userId: adminId(), lines: [largeOnions(1)], received: 100000 })

  it('AC2: delivery needs a phone and an address', () => {
    expect(() => repo.createOrder({ ...base(), clientRef: 'd1', type: 'delivery' }, at('2026-11-21T12:00:00'))).toThrow(/التليفون/)
    expect(() => repo.createOrder({ ...base(), clientRef: 'd2', type: 'delivery', customer: { phone: '01001234567', address: '' } }, at('2026-11-21T12:00:00'))).toThrow(/العنوان/)
    expect(() => repo.createOrder({ ...base(), clientRef: 'd3', type: 'delivery', customer: { phone: 'abc', address: 'شارع 9' } }, at('2026-11-21T12:00:00'))).toThrow(/التليفون/)
  })

  it('delivery saves customer details and the fee of the chosen area (untaxed, no service)', () => {
    repo.setSettings({ taxPct: 14, servicePct: 12 })
    const area = repo.createArea({ name: 'المعادي', price: 1500 })
    const o = repo.createOrder({ ...base(), clientRef: 'd4', type: 'delivery', deliveryAreaId: area.id, customer: { name: ' محمد ', phone: '0100 123 4567', address: 'شارع 9، المعادي' } }, at('2026-11-21T12:00:00'))
    const unit = o.lines[0].lineTotal
    expect(o.type).toBe('delivery')
    expect(o.deliveryFee).toBe(1500)
    expect([o.deliveryAreaId, o.deliveryAreaName]).toEqual([area.id, 'المعادي'])
    expect(o.service).toBe(0)
    expect(o.total).toBe(unit + Math.round(unit * 0.14) + 1500)
    expect([o.customerName, o.customerPhone, o.customerAddress]).toEqual(['محمد', '0100 123 4567', 'شارع 9، المعادي'])
  })

  it('customer details are dropped for non-delivery orders', () => {
    const area = repo.createArea({ name: 'المعادي', price: 1500 })
    const o = repo.createOrder({ ...base(), clientRef: 'd5', type: 'takeaway', deliveryAreaId: area.id, customer: { phone: '0100', address: 'x' } }, at('2026-11-21T12:00:00'))
    expect([o.customerPhone, o.customerAddress, o.deliveryFee, o.deliveryAreaId, o.deliveryAreaName]).toEqual([null, null, 0, null, null])
  })

  it('kitchen note is trimmed, optional, and limited to 120 characters', () => {
    expect(repo.createOrder({ ...base(), clientRef: 'n1', type: 'takeaway', note: '  بدون شطة  ' }, at('2026-11-21T12:00:00')).note).toBe('بدون شطة')
    expect(repo.createOrder({ ...base(), clientRef: 'n2', type: 'takeaway' }, at('2026-11-21T12:00:00')).note).toBeNull()
    expect(() => repo.createOrder({ ...base(), clientRef: 'n3', type: 'takeaway', note: 'x'.repeat(121) }, at('2026-11-21T12:00:00'))).toThrow(PosError)
  })

  it('rejects a negative or non-integer delivery fee setting', () => {
    expect(() => repo.setSettings({ deliveryFee: -1 })).toThrow(PosError)
    expect(() => repo.setSettings({ deliveryFee: 1.5 })).toThrow(PosError)
  })

  it('menu category titles default to the stock names and can be renamed (trimmed)', () => {
    expect(repo.getSettings()).toMatchObject({ addonsTitle: 'الإضافات', itemsTitle: 'أصناف أخرى' })
    expect(repo.setSettings({ addonsTitle: '  إضافات الطبق  ', itemsTitle: 'مشروبات' })).toMatchObject({ addonsTitle: 'إضافات الطبق', itemsTitle: 'مشروبات' })
  })

  it('rejects an empty or over-long menu category title', () => {
    expect(() => repo.setSettings({ addonsTitle: '   ' })).toThrow(PosError)
    expect(() => repo.setSettings({ itemsTitle: 'x'.repeat(41) })).toThrow(PosError)
    expect(() => repo.setSettings({ itemsTitle: 5 as unknown as string })).toThrow(PosError)
  })
})

describe('delivery areas (v0.4.2)', () => {
  beforeEach(() => { repo.openShift(adminId(), 0) })
  const customer = { phone: '01001234567', address: 'شارع 9' }
  const deliver = (clientRef: string, deliveryAreaId?: number) =>
    repo.createOrder({ userId: adminId(), lines: [largeOnions(1)], received: 100000, clientRef, type: 'delivery', customer, deliveryAreaId }, at('2026-11-21T12:00:00'))

  it('admin creates, lists and deactivates areas; the cashier list only has active ones', () => {
    const a = repo.createArea({ name: ' المعادي ', price: 1500 })
    const b = repo.createArea({ name: 'حلوان', price: 2500 })
    expect(repo.listAreas().map((x) => [x.name, x.price])).toEqual([['المعادي', 1500], ['حلوان', 2500]])
    repo.updateArea(b.id, { active: false })
    expect(repo.listAreas().map((x) => x.id)).toEqual([a.id])
    expect(repo.listAreas(true).map((x) => x.id)).toEqual([a.id, b.id])
  })

  it('rejects an area without a name or with a bad fee; a free area is allowed', () => {
    expect(() => repo.createArea({ name: '  ', price: 1000 })).toThrow(PosError)
    expect(() => repo.createArea({ name: 'x', price: -1 })).toThrow(PosError)
    expect(() => repo.createArea({ name: 'x', price: 1.5 })).toThrow(PosError)
    expect(repo.createArea({ name: 'جنب المحل', price: 0 }).price).toBe(0)
  })

  it('a delivery order needs an area', () => {
    expect(() => deliver('a1')).toThrow(/منطقة التوصيل/)
    expect(() => deliver('a2', 9999)).toThrow(/منطقة التوصيل/)
  })

  it('refuses an area that was switched off', () => {
    const a = repo.createArea({ name: 'المعادي', price: 1500 })
    repo.updateArea(a.id, { active: false })
    // the cashier did pick one, so say it is no longer available rather than "pick an area"
    expect(() => deliver('a3', a.id)).toThrow('منطقة التوصيل لم تعد متاحة، اختر منطقة أخرى')
  })

  it('the fee always comes from the area, not the old flat setting', () => {
    repo.setSettings({ deliveryFee: 9900 })
    const a = repo.createArea({ name: 'المعادي', price: 1500 })
    expect(deliver('a4', a.id).deliveryFee).toBe(1500)
  })

  it('an order keeps the area name and fee it was sold with after the area changes', () => {
    const a = repo.createArea({ name: 'المعادي', price: 1500 })
    const o = deliver('a5', a.id)
    repo.updateArea(a.id, { name: 'المعادي الجديدة', price: 2000 })
    expect(repo.getOrder(o.id)).toMatchObject({ deliveryAreaName: 'المعادي', deliveryFee: 1500 })
  })
})

describe('resetData (clear test data)', () => {
  const count = (t: string) => (repo.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n

  it('removes orders, shifts, expenses, stock moves and audit, keeps menu, users, settings and definitions', () => {
    const admin = repo.verifyPin('0000')!
    repo.createUser({ name: 'سعيد', pin: '2222', role: 'cashier' })
    repo.setSettings({ shopName: 'كشري التجربة' })
    repo.openShift(admin.id, 10000)
    repo.createOrder({ clientRef: 'r1', userId: admin.id, type: 'takeaway', lines: [largeOnions()], received: 20000 })
    repo.addExpense({ categoryId: repo.listExpenseCategories()[0].id, amount: 500, fromDrawer: true }, admin)
    repo.addStockMove({ itemId: repo.listStockItems()[0].id, kind: 'in', qty: 5, cost: 1000 }, admin)
    const before = { sizes: count('sizes'), addons: count('addons'), items: count('items'), users: count('users'), cats: count('expense_categories'), stock: count('stock_items') }

    repo.resetData(admin.id)

    for (const t of ['orders', 'order_lines', 'order_line_addons', 'shifts', 'expenses', 'stock_moves']) expect(count(t), t).toBe(0)
    expect({ sizes: count('sizes'), addons: count('addons'), items: count('items'), users: count('users'), cats: count('expense_categories'), stock: count('stock_items') }).toEqual(before)
    expect(repo.getSettings().shopName).toBe('كشري التجربة')
    expect(repo.listStockItems().every((i) => i.qty === 0)).toBe(true)
    expect(repo.currentShift()).toBeNull()
    expect(repo.nextDailyNo()).toBe(1)
    const log = repo.db.prepare('SELECT user_id, action FROM audit_log').all()
    expect(log).toEqual([{ user_id: admin.id, action: 'data.reset' }])
    expect(repo.db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })
})

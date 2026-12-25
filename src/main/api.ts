import { dialog, shell, type BrowserWindow } from 'electron'
import { existsSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { Repo, PosError, localDate } from './db/repo'
import { Lockout } from './lockout'
import { printHtml, listPrinters } from './printing/printer'
import { receiptHtml, zReportHtml, sampleOrder, kitchenHtml } from './printing/receipt'
import { RESET_CONFIRM_WORD, type CreateOrderInput, type Order, type OrderType, type Settings, type User } from '../shared/types'
import { salesReport } from './db/reports'
import { buildWorkbook } from './export'
import { BACKUP_KEEP, backupNow, listBackups, listResetBackups, needsDailyBackup, restoreInto, validateBackupFile } from './backup'
import { SCHEMA_VERSION } from './db/schema'
import { isIsoDate } from '../shared/dates'

export interface AppEnv { dbPath: string; defaultBackupDir: string; relaunch: () => void }

type Access = 'public' | 'user' | 'admin'
type Handler = (args: any, ctx: Ctx) => unknown
interface Ctx { user: User }

export type ApiResult<T = unknown> = { ok: true; data: T } | { ok: false; error: string }

export function createApi(repo: Repo, getWindow: () => BrowserWindow, env: AppEnv) {
  let session: User | null = null
  const lockout = new Lockout(5, 30_000)

  const print = (html: string, printer: 'receipt' | 'kitchen' = 'receipt') => {
    const s = repo.getSettings()
    const printerName = printer === 'kitchen' ? (s.kitchenPrinterName || s.printerName) : s.printerName
    return printHtml(html, { printerName, paperWidth: s.paperWidth }, getWindow())
  }
  const tryPrint = async (html: string, printer: 'receipt' | 'kitchen' = 'receipt') => {
    try { await print(html, printer); return { ok: true as const } } catch (e) { return { ok: false as const, error: (e as Error).message } }
  }
  /** Customer receipt first, then (if enabled) the kitchen ticket. Failures never undo the order. */
  const printOrder = async (o: Order) => {
    const s = repo.getSettings()
    const receipt = await tryPrint(receiptHtml(o, s))
    const kitchen = s.kitchenTicket ? await tryPrint(kitchenHtml(o, s), 'kitchen') : null
    return {
      printed: receipt.ok, printError: receipt.ok ? undefined : receipt.error,
      kitchenPrinted: kitchen ? kitchen.ok : null, kitchenError: kitchen && !kitchen.ok ? kitchen.error : undefined
    }
  }

  const backupDir = () => repo.getSettings().backupDir || env.defaultBackupDir
  const runBackup = () => {
    const path = backupNow(repo.db, backupDir())
    repo.setMeta('lastBackupDate', localDate(new Date()))
    return path
  }
  /** Called on startup and hourly: one automatic backup per day. */
  const dailyBackup = () => {
    try { if (needsDailyBackup(repo.getMeta('lastBackupDate'))) runBackup() } catch (e) { console.error('daily backup failed', e) }
  }
  const orderType = (t: unknown): OrderType | null => (t === 'dine_in' || t === 'takeaway' || t === 'delivery' ? t : null)
  const range = (a: any) => {
    if (!isIsoDate(a?.from) || !isIsoDate(a?.to) || a.from > a.to) throw new PosError('اختر فترة صحيحة')
    return { from: a.from as string, to: a.to as string }
  }

  const routes: Record<string, [Access, Handler]> = {
    'app.info': ['public', () => ({ shopName: repo.getSettings().shopName })],
    'auth.login': ['public', ({ pin }) => {
      const left = lockout.remainingMs()
      if (left > 0) throw new PosError(`محاولات كثيرة، انتظر ${Math.ceil(left / 1000)} ثانية`)
      const u = repo.verifyPin(String(pin ?? ''))
      if (!u) { lockout.fail(); throw new PosError('الرقم السري غير صحيح') }
      lockout.success()
      session = u
      repo.audit(u.id, 'auth.login')
      return u
    }],
    'auth.me': ['public', () => session],
    // D1: leaving means counting the till; the UI closes the shift first
    'auth.logout': ['user', (_a, { user }) => {
      if (repo.hasOwnOpenShift(user.id)) throw new PosError('أغلق ورديتك وعُدّ الدرج قبل الخروج')
      session = null
      return true
    }],
    'auth.changePin': ['user', ({ pin }, { user }) => {
      repo.changePin(user.id, String(pin ?? ''))
      session = repo.getUser(user.id)
      return session
    }],

    'menu.get': ['user', () => ({ sizes: repo.listSizes(), addons: repo.listAddons(), items: repo.listItems(), areas: repo.listAreas() })],
    'settings.get': ['user', () => repo.getSettings()],

    'shift.current': ['user', () => repo.currentShift()],
    'shift.open': ['user', ({ openingCash }, { user }) => repo.openShift(user.id, openingCash)],
    'shift.handover': ['user', ({ countedCash }, { user }) => repo.handoverShift(user.id, countedCash)],
    // blind close: the cashier never sees expected cash; nothing is printed (the admin reviews shifts)
    'shift.close': ['user', ({ countedCash }, { user }) => { repo.closeShift(user.id, countedCash); return { closed: true } }],
    'shift.list': ['admin', (a) => repo.listShifts({ ...range(a), userId: a?.userId ? Number(a.userId) : undefined })],
    'shift.print': ['admin', async ({ id }) => {
      const r = await tryPrint(zReportHtml(repo.shiftReport(Number(id)), repo.getSettings()))
      if (!r.ok) throw new PosError(r.error)
      return true
    }],

    'expense.categories': ['user', () => repo.listExpenseCategories()],
    'expense.add': ['user', (a, { user }) => repo.addExpense({ categoryId: Number(a?.categoryId), amount: a?.amount, note: a?.note, fromDrawer: !!a?.fromDrawer }, user)],
    'expense.shift': ['user', () => { const sh = repo.currentShift(); return sh ? repo.listShiftExpenses(sh.id) : [] }],
    'expense.list': ['admin', (a) => repo.listExpenses(range(a))],
    'expense.delete': ['admin', ({ id }, { user }) => { repo.deleteExpense(Number(id), user); return true }],
    'admin.expenseCategories': ['admin', () => repo.listExpenseCategories(true)],
    'admin.expenseCategory.save': ['admin', ({ id, name, active }, { user }) => {
      repo.audit(user.id, 'expenseCategory.save', { id, name, active })
      return id ? repo.updateExpenseCategory(Number(id), { name, active }) : repo.createExpenseCategory(String(name ?? ''))
    }],

    'stock.items': ['admin', () => repo.listStockItems()],
    'stock.move': ['admin', (a, { user }) => repo.addStockMove({ itemId: Number(a?.itemId), kind: a?.kind, qty: Number(a?.qty), cost: a?.cost ? Number(a.cost) : undefined, note: a?.note }, user)],
    'stock.moves': ['admin', (a) => repo.listStockMoves({ itemId: a?.itemId ? Number(a.itemId) : undefined, limit: 100 })],
    'admin.stock.items': ['admin', () => repo.listStockItems(true)],
    'admin.stock.save': ['admin', ({ id, name, unit, minQty, active }, { user }) => {
      repo.audit(user.id, 'stockItem.save', { id, name, unit, minQty, active })
      return id ? repo.updateStockItem(Number(id), { name, unit, minQty, active }) : repo.createStockItem({ name, unit, minQty }, user)
    }],

    'order.create': ['user', async (input: Omit<CreateOrderInput, 'userId'>, { user }) => {
      const order = repo.createOrder({ ...input, userId: user.id })
      return { order, ...(await printOrder(order)) }
    }],
    'order.nextNumber': ['user', () => repo.nextDailyNo()],
    'order.listToday': ['user', () => { const d = localDate(new Date()); return repo.listOrders({ from: d, to: d, limit: 300 }) }],
    'order.reprint': ['user', async ({ id, what }) => {
      const o = repo.getOrder(Number(id))
      if (!o) throw new PosError('الطلب غير موجود')
      const kind = what === 'kitchen' ? 'kitchen' : 'receipt'
      repo.audit(session?.id ?? null, 'order.reprint', { orderId: o.id, what: kind })
      const s = repo.getSettings()
      const r = await tryPrint(kind === 'kitchen' ? kitchenHtml(o, s) : receiptHtml(o, s), kind)
      if (!r.ok) throw new PosError(r.error)
      return true
    }],
    'order.cancel': ['user', ({ id, adminPin, reason }) => {
      const left = lockout.remainingMs()
      if (left > 0) throw new PosError(`محاولات كثيرة، انتظر ${Math.ceil(left / 1000)} ثانية`)
      const admin = repo.verifyPin(String(adminPin ?? ''))
      if (!admin || admin.role !== 'admin') { lockout.fail(); throw new PosError('رقم المدير غير صحيح') }
      lockout.success()
      return repo.cancelOrder(Number(id), admin.id, String(reason ?? ''))
    }],

    'printer.list': ['admin', () => listPrinters(getWindow())],
    'printer.test': ['admin', async () => { await print(receiptHtml(sampleOrder(), repo.getSettings())); return true }],
    'settings.previewReceipt': ['admin', (draft: Partial<Settings>) => {
      const cur = repo.getSettings()
      const pick = <K extends keyof Settings>(k: K, ok: (v: any) => boolean) => (draft && ok((draft as any)[k]) ? (draft as any)[k] : cur[k])
      const str = (v: any) => typeof v === 'string' && v.length <= 400_000
      const pct = (v: any) => typeof v === 'number' && v >= 0 && v <= 100
      const s: Settings = {
        ...cur,
        shopName: pick('shopName', str), address: pick('address', str), phone: pick('phone', str), footer: pick('footer', str), logo: pick('logo', str),
        taxPct: pick('taxPct', pct), servicePct: pick('servicePct', pct), paperWidth: pick('paperWidth', (v) => v === 80 || v === 58)
      }
      const o = sampleOrder()
      const service = Math.round((o.subtotal * s.servicePct) / 100)
      const tax = Math.round(((o.subtotal + service) * s.taxPct) / 100)
      const total = o.subtotal + service + tax
      const received = Math.max(o.received, Math.ceil(total / 5000) * 5000)
      return receiptHtml({ ...o, service, tax, total, received, change: received - total }, s)
    }],
    'admin.menu': ['admin', () => ({ sizes: repo.listSizes(true), addons: repo.listAddons(true), items: repo.listItems(true), areas: repo.listAreas(true) })],
    'admin.menu.save': ['admin', ({ table, id, name, price, active }, { user }) => {
      if (!['sizes', 'addons', 'items', 'areas'].includes(table)) throw new PosError('قائمة غير صحيحة')
      repo.audit(user.id, 'menu.save', { table, id, name, price, active })
      if (table === 'sizes') {
        if (!id) throw new PosError('لا يمكن إضافة أحجام جديدة')
        return repo.updateSize(id, { name, price, active })
      }
      if (table === 'areas') return id ? repo.updateArea(id, { name, price, active }) : repo.createArea({ name, price })
      const create = table === 'addons' ? repo.createAddon.bind(repo) : repo.createItem.bind(repo)
      const update = table === 'addons' ? repo.updateAddon.bind(repo) : repo.updateItem.bind(repo)
      return id ? update(id, { name, price, active }) : create({ name, price })
    }],
    'admin.users': ['admin', () => repo.listUsers()],
    'admin.users.save': ['admin', ({ id, name, role, active, pin }, { user }) => {
      repo.audit(user.id, 'users.save', { id, name, role, active, pinChanged: !!pin })
      if (id) return repo.updateUser(id, { name, role, active, pin: pin || undefined }, user.id)
      return repo.createUser({ name, role, pin })
    }],
    'order.list': ['admin', (a) => repo.listOrders({ ...range(a), limit: 2000 })],
    'report.sales': ['admin', (a) => salesReport(repo.db, range(a), { type: orderType(a?.type) })],
    'report.export': ['admin', async (a) => {
      const r = range(a)
      const type = orderType(a?.type)
      const res = await dialog.showSaveDialog(getWindow(), {
        title: 'حفظ التقرير', defaultPath: `koshary-report-${r.from}_${r.to}.xlsx`, filters: [{ name: 'Excel', extensions: ['xlsx'] }]
      })
      if (res.canceled || !res.filePath) return null
      const orders = repo.listOrders({ ...r, limit: 100000 }).filter((o) => !type || o.type === type)
      writeFileSync(res.filePath, await buildWorkbook(salesReport(repo.db, r, { type }), orders, { expenses: repo.listExpenses(r), shifts: repo.listShifts(r), type, titles: repo.getSettings() }))
      shell.showItemInFolder(res.filePath)
      return res.filePath
    }],

    'backup.info': ['admin', () => ({ dir: backupDir(), lastBackupDate: repo.getMeta('lastBackupDate'), backups: listBackups(backupDir()).slice(0, 10), resetBackups: listResetBackups(backupDir()) })],
    'backup.now': ['admin', ({}, { user }) => { const p = runBackup(); repo.audit(user.id, 'backup.now', { file: basename(p) }); return p }],
    'backup.openFolder': ['admin', async () => { const d = backupDir(); if (!existsSync(d)) runBackup(); await shell.openPath(d); return true }],
    'backup.chooseDir': ['admin', async ({}, { user }) => {
      const res = await dialog.showOpenDialog(getWindow(), { title: 'اختر مجلد النسخ الاحتياطي', properties: ['openDirectory', 'createDirectory'] })
      if (res.canceled || !res.filePaths[0]) return null
      const dir = res.filePaths[0]
      try { backupNow(repo.db, dir) } catch { throw new PosError('لا يمكن الحفظ في هذا المجلد، اختر مجلداً آخر') }
      repo.setSettings({ backupDir: dir })
      repo.setMeta('lastBackupDate', localDate(new Date()))
      repo.audit(user.id, 'backup.chooseDir', { dir })
      return dir
    }],
    'backup.restore': ['admin', async ({}, { user }) => {
      const win = getWindow()
      const pick = await dialog.showOpenDialog(win, { title: 'اختر نسخة احتياطية', defaultPath: backupDir(), properties: ['openFile'], filters: [{ name: 'Koshary backup', extensions: ['db'] }] })
      const file = pick.filePaths[0]
      if (pick.canceled || !file) return false
      if (!validateBackupFile(file, SCHEMA_VERSION())) throw new PosError('هذا الملف ليس نسخة احتياطية صالحة من البرنامج')
      const ok = await dialog.showMessageBox(win, {
        type: 'warning', buttons: ['استرجاع', 'إلغاء'], defaultId: 1, cancelId: 1, title: 'استرجاع نسخة احتياطية',
        message: `سيتم استبدال كل البيانات الحالية بالنسخة:\n${basename(file)}\n\nسيتم حفظ نسخة من البيانات الحالية أولاً، ثم يُعاد تشغيل البرنامج.`
      })
      if (ok.response !== 0) return false
      repo.audit(user.id, 'backup.restore', { file: basename(file) })
      // safety copy of the current data; no pruning, so the chosen backup can't be deleted underneath us
      backupNow(repo.db, backupDir(), new Date(), Infinity)
      try { restoreInto(file, env.dbPath, SCHEMA_VERSION(), () => repo.db.close()) }
      catch { if (repo.db.isOpen) throw new PosError('فشل استرجاع النسخة، البيانات الحالية لم تتغير') }
      env.relaunch() // reopen whichever database is now in place
      return true
    }],

    // "start fresh" after testing: the logged-in admin re-enters their PIN and types the confirm word.
    // A full backup is taken first so the reset can be undone with backup.restore.
    'admin.resetData': ['admin', ({ pin, confirm }, { user }) => {
      const left = lockout.remainingMs()
      if (left > 0) throw new PosError(`محاولات كثيرة، انتظر ${Math.ceil(left / 1000)} ثانية`)
      const me = repo.verifyPin(String(pin ?? ''))
      if (!me || me.id !== user.id) { lockout.fail(); throw new PosError('الرقم السري غير صحيح') }
      lockout.success()
      if (confirm !== RESET_CONFIRM_WORD) throw new PosError(`اكتب «${RESET_CONFIRM_WORD}» للتأكيد`)
      let file: string
      // kept forever: its name is outside the daily rotation, so pruning never deletes it
      try { file = backupNow(repo.db, backupDir(), new Date(), BACKUP_KEEP, 'before-reset') } catch { throw new PosError('تعذّر حفظ نسخة احتياطية، لم يتم مسح أي بيانات') }
      repo.resetData(user.id, { backup: basename(file) })
      return { backup: basename(file) }
    }],

    'settings.set': ['admin', (p: Partial<Settings>, { user }) => {
      const { backupDir: _ignored, ...safe } = p ?? {} // backup folder is only set through the native folder picker
      repo.audit(user.id, 'settings.set', Object.keys(safe))
      return repo.setSettings(safe)
    }]
  }

  async function handle(method: string, args: unknown): Promise<ApiResult> {
    const route = routes[method]
    if (!route) return { ok: false, error: 'عملية غير معروفة' }
    const [access, fn] = route
    try {
      if (access !== 'public') {
        if (!session) throw new PosError('سجّل الدخول أولاً')
        session = repo.getUser(session.id)
        if (!session?.active) { session = null; throw new PosError('سجّل الدخول أولاً') }
        if (access === 'admin' && session.role !== 'admin') throw new PosError('هذه العملية للمدير فقط')
      }
      return { ok: true, data: await fn(args ?? {}, { user: session! }) }
    } catch (e) {
      if (e instanceof PosError) return { ok: false, error: e.message }
      console.error(method, e)
      return { ok: false, error: 'حدث خطأ غير متوقع' }
    }
  }

  return { handle, routes, dailyBackup }
}

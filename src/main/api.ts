import { dialog, shell, type BrowserWindow } from 'electron'
import { existsSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { Repo, PosError, localDate } from './db/repo'
import { Lockout } from './lockout'
import { printHtml, listPrinters } from './printing/printer'
import { receiptHtml, zReportHtml } from './printing/receipt'
import type { CreateOrderInput, Order, Settings, User } from '../shared/types'
import { salesReport } from './db/reports'
import { buildWorkbook } from './export'
import { backupNow, listBackups, needsDailyBackup, restoreInto, validateBackupFile } from './backup'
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

  const print = (html: string) => {
    const s = repo.getSettings()
    return printHtml(html, { printerName: s.printerName, paperWidth: s.paperWidth }, getWindow())
  }
  const tryPrint = async (html: string) => {
    try { await print(html); return { printed: true as const } } catch (e) { return { printed: false as const, printError: (e as Error).message } }
  }
  const printOrder = (o: Order) => tryPrint(receiptHtml(o, repo.getSettings()))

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
    'auth.logout': ['user', () => { session = null; return true }],
    'auth.changePin': ['user', ({ pin }, { user }) => {
      repo.changePin(user.id, String(pin ?? ''))
      session = repo.getUser(user.id)
      return session
    }],

    'menu.get': ['user', () => ({ sizes: repo.listSizes(), addons: repo.listAddons(), items: repo.listItems() })],
    'settings.get': ['user', () => repo.getSettings()],

    'shift.current': ['user', () => repo.currentShift()],
    'shift.open': ['user', ({ openingCash }, { user }) => repo.openShift(user.id, openingCash)],
    'shift.close': ['user', async ({ countedCash }, { user }) => {
      const z = repo.closeShift(user.id, countedCash)
      return { report: z, ...(await tryPrint(zReportHtml(z, repo.getSettings()))) }
    }],

    'order.create': ['user', async (input: Omit<CreateOrderInput, 'userId'>, { user }) => {
      const order = repo.createOrder({ ...input, userId: user.id })
      return { order, ...(await printOrder(order)) }
    }],
    'order.listToday': ['user', () => { const d = localDate(new Date()); return repo.listOrders({ from: d, to: d, limit: 300 }) }],
    'order.reprint': ['user', async ({ id }) => {
      const o = repo.getOrder(Number(id))
      if (!o) throw new PosError('الطلب غير موجود')
      repo.audit(session?.id ?? null, 'order.reprint', { orderId: o.id })
      const r = await printOrder(o)
      if (!r.printed) throw new PosError(r.printError)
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
    'printer.test': ['admin', async () => {
      const s = repo.getSettings()
      const sample: Order = {
        id: 0, dailyNo: 0, businessDate: '', createdAt: new Date().toLocaleString('ar-EG'), type: 'takeaway',
        subtotal: 4500, service: 0, tax: 0, total: 4500, received: 5000, change: 500, status: 'paid', userId: 0,
        userName: 'تجربة طباعة', shiftId: 0, cancelReason: null,
        lines: [{ kind: 'koshary', refId: 0, name: 'كبير', unitPrice: 3500, qty: 1, lineTotal: 4500, addons: [{ id: 0, name: 'بصل مقرمش', price: 1000 }] }]
      }
      await print(receiptHtml(sample, s))
      return true
    }],
    'admin.menu': ['admin', () => ({ sizes: repo.listSizes(true), addons: repo.listAddons(true), items: repo.listItems(true) })],
    'admin.menu.save': ['admin', ({ table, id, name, price, active }, { user }) => {
      if (!['sizes', 'addons', 'items'].includes(table)) throw new PosError('قائمة غير صحيحة')
      repo.audit(user.id, 'menu.save', { table, id, name, price, active })
      if (table === 'sizes') {
        if (!id) throw new PosError('لا يمكن إضافة أحجام جديدة')
        return repo.updateSize(id, { name, price, active })
      }
      const create = table === 'addons' ? repo.createAddon.bind(repo) : repo.createItem.bind(repo)
      const update = table === 'addons' ? repo.updateAddon.bind(repo) : repo.updateItem.bind(repo)
      return id ? update(id, { name, price, active }) : create({ name, price })
    }],
    'admin.users': ['admin', () => repo.listUsers()],
    'admin.users.save': ['admin', ({ id, name, role, active, pin }, { user }) => {
      repo.audit(user.id, 'users.save', { id, name, role, active, pinChanged: !!pin })
      if (id) return repo.updateUser(id, { name, role, active, pin: pin || undefined })
      return repo.createUser({ name, role, pin })
    }],
    'order.list': ['admin', (a) => repo.listOrders({ ...range(a), limit: 2000 })],
    'report.sales': ['admin', (a) => salesReport(repo.db, range(a))],
    'report.export': ['admin', async (a) => {
      const r = range(a)
      const res = await dialog.showSaveDialog(getWindow(), {
        title: 'حفظ التقرير', defaultPath: `koshary-report-${r.from}_${r.to}.xlsx`, filters: [{ name: 'Excel', extensions: ['xlsx'] }]
      })
      if (res.canceled || !res.filePath) return null
      writeFileSync(res.filePath, await buildWorkbook(salesReport(repo.db, r), repo.listOrders({ ...r, limit: 100000 })))
      shell.showItemInFolder(res.filePath)
      return res.filePath
    }],

    'backup.info': ['admin', () => ({ dir: backupDir(), lastBackupDate: repo.getMeta('lastBackupDate'), backups: listBackups(backupDir()).slice(0, 10) })],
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

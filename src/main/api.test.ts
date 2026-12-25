import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

vi.mock('electron', () => ({ dialog: {}, shell: {}, BrowserWindow: class {} }))
vi.mock('./printing/printer', () => ({ printHtml: vi.fn(), listPrinters: vi.fn() }))

import { createApi } from './api'
import { openDb } from './db/schema'
import { Repo } from './db/repo'

let repo: Repo
let api: ReturnType<typeof createApi>

beforeEach(() => {
  repo = new Repo(openDb(new DatabaseSync(':memory:')))
  repo.createUser({ name: 'أحمد', pin: '1111', role: 'cashier' })
  api = createApi(repo, () => ({}) as any, { dbPath: ':memory:', defaultBackupDir: '/tmp', relaunch: () => {} })
})

const login = (pin: string) => api.handle('auth.login', { pin })

describe('inventory is admin-only', () => {
  const stockRoutes: [string, unknown][] = [
    ['stock.items', {}],
    ['stock.moves', {}],
    ['stock.move', { itemId: 1, kind: 'in', qty: 1 }]
  ]

  it.each(stockRoutes)('cashier cannot call %s', async (method, args) => {
    await login('1111')
    const r = await api.handle(method, args)
    expect(r).toEqual({ ok: false, error: 'هذه العملية للمدير فقط' })
  })

  it('admin can still read stock items and moves', async () => {
    await login('0000')
    expect((await api.handle('stock.items', {})).ok).toBe(true)
    expect((await api.handle('stock.moves', {})).ok).toBe(true)
  })
})

describe('admin.resetData', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'koshary-reset-'))
    repo.setSettings({ backupDir: dir })
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  const seedOrder = () => {
    const admin = repo.verifyPin('0000')!
    repo.openShift(admin.id, 0)
    const size = repo.listSizes()[0]
    repo.createOrder({ clientRef: 'x', userId: admin.id, type: 'takeaway', lines: [{ kind: 'koshary', refId: size.id, name: size.name, unitPrice: size.price, addons: [], qty: 1 }], received: 100000 })
  }
  const orders = () => (repo.db.prepare('SELECT COUNT(*) AS n FROM orders').get() as { n: number }).n

  it('is refused for cashiers', async () => {
    await login('1111')
    expect(await api.handle('admin.resetData', { pin: '1111', confirm: 'مسح' })).toEqual({ ok: false, error: 'هذه العملية للمدير فقط' })
  })

  it('needs the logged-in admin PIN and the confirm word, and changes nothing otherwise', async () => {
    seedOrder()
    await login('0000')
    expect((await api.handle('admin.resetData', { pin: '9999', confirm: 'مسح' })).ok).toBe(false)
    expect((await api.handle('admin.resetData', { pin: '0000', confirm: 'نعم' })).ok).toBe(false)
    expect(orders()).toBe(1)
    expect(readdirSync(dir)).toEqual([])
  })

  it('does not accept another admin PIN', async () => {
    repo.createUser({ name: 'مدير٢', pin: '3333', role: 'admin' })
    await login('0000')
    expect((await api.handle('admin.resetData', { pin: '3333', confirm: 'مسح' })).ok).toBe(false)
  })

  it('backs up first, then clears the data', async () => {
    seedOrder()
    await login('0000')
    const r = await api.handle('admin.resetData', { pin: '0000', confirm: 'مسح' })
    expect(r.ok).toBe(true)
    expect(orders()).toBe(0)
    const files = readdirSync(dir)
    expect(files).toHaveLength(1)
    expect(files[0]).toMatch(/^koshary-before-reset-\d{4}-\d{2}-\d{2}_\d{6}\.db$/)
    const copy = new DatabaseSync(join(dir, files[0]), { readOnly: true })
    expect((copy.prepare('SELECT COUNT(*) AS n FROM orders').get() as { n: number }).n).toBe(1)
    copy.close()
    const info = (await api.handle('backup.info', {})) as any
    expect(info.data.resetBackups.map((b: any) => b.name)).toEqual(files)
    expect(info.data.backups).toEqual([])
  })
})

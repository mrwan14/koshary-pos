import { describe, it, expect, beforeEach, vi } from 'vitest'
import { DatabaseSync } from 'node:sqlite'

vi.mock('electron', () => ({ dialog: {}, shell: {}, BrowserWindow: class {} }))
vi.mock('./printing/printer', () => ({ printHtml: vi.fn(), listPrinters: vi.fn() }))

import { createApi } from './api'
import { openDb } from './db/schema'
import { Repo } from './db/repo'

let repo: Repo
let api: ReturnType<typeof createApi>
const login = (pin: string) => api.handle('auth.login', { pin })

beforeEach(() => {
  repo = new Repo(openDb(new DatabaseSync(':memory:')))
  repo.createUser({ name: 'أحمد', pin: '1111', role: 'cashier' })
  api = createApi(repo, () => ({}) as any, { dbPath: ':memory:', defaultBackupDir: '/tmp', relaunch: () => {} })
})

describe('delivery areas over the API (v0.4.2)', () => {
  it('admin adds and switches off areas through admin.menu.save', async () => {
    await login('0000')
    const r = await api.handle('admin.menu.save', { table: 'areas', name: 'المعادي', price: 1500 })
    expect(r).toMatchObject({ ok: true, data: { name: 'المعادي', price: 1500, active: true } })
    const id = (r as any).data.id
    await api.handle('admin.menu.save', { table: 'areas', id, name: 'المعادي', price: 1500, active: false })
    expect(((await api.handle('admin.menu', {})) as any).data.areas).toMatchObject([{ id, active: false }])
  })

  it('a cashier sees only active areas and cannot change them', async () => {
    repo.createArea({ name: 'المعادي', price: 1500 })
    repo.updateArea(repo.createArea({ name: 'حلوان', price: 2500 }).id, { active: false })
    await login('1111')
    expect(((await api.handle('menu.get', {})) as any).data.areas.map((a: any) => a.name)).toEqual(['المعادي'])
    expect(await api.handle('admin.menu.save', { table: 'areas', name: 'x', price: 1 })).toEqual({ ok: false, error: 'هذه العملية للمدير فقط' })
  })

  it('the fee comes from the area, whatever the client sends', async () => {
    const area = repo.createArea({ name: 'المعادي', price: 1500 })
    await login('1111')
    await api.handle('shift.open', { openingCash: 0 })
    const size = repo.listSizes()[0]
    const r = await api.handle('order.create', {
      clientRef: 'c1', type: 'delivery', received: 100000, deliveryAreaId: area.id, deliveryFee: 0,
      customer: { phone: '01001234567', address: 'شارع 9' },
      lines: [{ kind: 'koshary', refId: size.id, name: size.name, unitPrice: size.price, addons: [], qty: 1 }]
    })
    expect(r).toMatchObject({ ok: true, data: { order: { deliveryFee: 1500, deliveryAreaName: 'المعادي', total: size.price + 1500 } } })
  })
})

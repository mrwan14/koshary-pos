import { describe, it, expect, beforeEach } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { openDb } from './schema'
import { Repo } from './repo'
import { salesReport, presetRange } from './reports'
import type { CartLine } from '../../shared/pricing'

let repo: Repo
let uid: number
const at = (iso: string) => new Date(iso)

function koshary(sizeName: string, qty: number, addonNames: string[] = []): CartLine {
  const s = repo.listSizes().find((x) => x.name === sizeName)!
  const addons = addonNames.map((n) => repo.listAddons().find((a) => a.name === n)!).map((a) => ({ id: a.id, name: a.name, price: a.price }))
  return { kind: 'koshary', refId: s.id, name: s.name, unitPrice: s.price, addons, qty }
}
let ref = 0
const sell = (iso: string, lines: CartLine[], type: 'dine_in' | 'takeaway' = 'takeaway', userId = uid) =>
  repo.createOrder({ clientRef: String(++ref), userId, type, lines, received: 1_000_000 }, at(iso))

beforeEach(() => {
  repo = new Repo(openDb(new DatabaseSync(':memory:')))
  uid = repo.verifyPin('0000')!.id
  repo.openShift(uid, 0, at('2026-11-20T08:00:00'))
})

describe('salesReport', () => {
  it('summarises revenue, counts, average, and excludes cancelled orders', () => {
    // seed prices: كبير 45, وسط 35, بصل مقرمش 10
    sell('2026-11-20T13:10:00', [koshary('كبير', 2, ['بصل مقرمش'])])           // 110
    sell('2026-11-21T13:40:00', [koshary('وسط', 1)], 'dine_in')                 // 35
    const c = sell('2026-11-21T19:00:00', [koshary('كبير', 1)])                 // 45, cancelled
    repo.cancelOrder(c.id, uid, 'خطأ')
    sell('2026-11-23T10:00:00', [koshary('وسط', 1)])                            // outside range

    const r = salesReport(repo.db, { from: '2026-11-20', to: '2026-11-21' })
    expect(r.summary).toEqual({ revenue: 14500, orders: 2, avgOrder: 7250, cancelledCount: 1, cancelledTotal: 4500, dishes: 3 })
    expect(r.byDay).toEqual([
      { date: '2026-11-20', orders: 1, revenue: 11000 },
      { date: '2026-11-21', orders: 1, revenue: 3500 }
    ])
    expect(r.byHour.find((h) => h.hour === 13)).toEqual({ hour: 13, orders: 2, revenue: 14500 })
    expect(r.byHour).toHaveLength(24)
    expect(r.byType).toEqual([{ type: 'dine_in', orders: 1, revenue: 3500 }, { type: 'takeaway', orders: 1, revenue: 11000 }])
  })

  it('breaks down sizes, add-ons (counted per dish), items and cashiers', () => {
    const cashier = repo.createUser({ name: 'أحمد', pin: '1111', role: 'cashier' })
    const pepsi = repo.createItem({ name: 'بيبسي', price: 1500 })
    sell('2026-11-21T12:00:00', [koshary('كبير', 2, ['بصل مقرمش', 'شطة'])])
    sell('2026-11-21T12:30:00', [koshary('كبير', 1, ['بصل مقرمش']), { kind: 'item', refId: pepsi.id, name: 'بيبسي', unitPrice: 1500, addons: [], qty: 3 }], 'takeaway', cashier.id)

    const r = salesReport(repo.db, { from: '2026-11-21', to: '2026-11-21' })
    expect(r.sizes).toEqual([{ name: 'كبير', qty: 3, revenue: 13500 }])
    expect(r.addons).toEqual([
      { name: 'بصل مقرمش', qty: 3, revenue: 3000 },
      { name: 'شطة', qty: 2, revenue: 600 }
    ])
    expect(r.items).toEqual([{ name: 'بيبسي', qty: 3, revenue: 4500 }])
    expect(r.cashiers.map((c) => c.name).sort()).toEqual(['أحمد', 'المدير'].sort())
    expect(r.summary.dishes).toBe(3)
  })

  it('empty range returns zeros, not NaN', () => {
    const r = salesReport(repo.db, { from: '2026-01-01', to: '2026-01-01' })
    expect(r.summary).toEqual({ revenue: 0, orders: 0, avgOrder: 0, cancelledCount: 0, cancelledTotal: 0, dishes: 0 })
    expect(r.byDay).toEqual([])
  })

  it('rejects malformed or reversed dates', () => {
    expect(() => salesReport(repo.db, { from: 'x', to: '2026-01-01' })).toThrow()
    expect(() => salesReport(repo.db, { from: '2026-02-01', to: '2026-01-01' })).toThrow()
  })
})

describe('presetRange', () => {
  // 2026-11-21 is a Saturday; Egyptian week starts Saturday
  it('today / week (from Saturday) / month', () => {
    const now = at('2026-11-24T15:00:00') // Tuesday
    expect(presetRange('today', now)).toEqual({ from: '2026-11-24', to: '2026-11-24' })
    expect(presetRange('week', now)).toEqual({ from: '2026-11-21', to: '2026-11-24' })
    expect(presetRange('month', now)).toEqual({ from: '2026-11-01', to: '2026-11-24' })
  })
  it('week on a Saturday starts that day', () => {
    expect(presetRange('week', at('2026-11-21T10:00:00')).from).toBe('2026-11-21')
  })
})

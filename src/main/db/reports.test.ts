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
  it('counts standalone add-ons in add-on sales, not in dishes or items', () => {
    const salsa = repo.listAddons().find((a) => a.name === 'صلصة زيادة')!
    const alone = { kind: 'addon', refId: salsa.id, name: salsa.name, unitPrice: salsa.price, addons: [], qty: 3 } as CartLine
    sell('2026-11-21T12:00:00', [koshary('كبير', 2, ['صلصة زيادة'])])   // salsa on 2 dishes
    sell('2026-11-21T12:30:00', [alone])                                // 3 salsa on their own
    const r = salesReport(repo.db, { from: '2026-11-21', to: '2026-11-21' })
    expect(r.addons).toEqual([{ name: 'صلصة زيادة', qty: 5, revenue: salsa.price * 5 }])
    expect(r.summary.dishes).toBe(2)
    expect(r.items).toEqual([])
  })

  it('summarises revenue, counts, average, and excludes cancelled orders', () => {
    // seed prices: كبير 45, وسط 35, بصل مقرمش 10
    sell('2026-11-20T13:10:00', [koshary('كبير', 2, ['بصل مقرمش'])])           // 110
    sell('2026-11-21T13:40:00', [koshary('وسط', 1)], 'dine_in')                 // 35
    const c = sell('2026-11-21T19:00:00', [koshary('كبير', 1)])                 // 45, cancelled
    repo.cancelOrder(c.id, uid, 'خطأ')
    sell('2026-11-23T10:00:00', [koshary('وسط', 1)])                            // outside range

    const r = salesReport(repo.db, { from: '2026-11-20', to: '2026-11-21' })
    expect(r.summary).toEqual({ revenue: 14500, orders: 2, avgOrder: 7250, cancelledCount: 1, cancelledTotal: 4500, dishes: 3, deliveryFees: 0 })
    expect(r.byDay).toEqual([
      { date: '2026-11-20', orders: 1, revenue: 11000 },
      { date: '2026-11-21', orders: 1, revenue: 3500 }
    ])
    expect(r.byHour.find((h) => h.hour === 13)).toEqual({ hour: 13, orders: 2, revenue: 14500 })
    expect(r.byHour).toHaveLength(24)
    expect(r.byType).toEqual([{ type: 'dine_in', orders: 1, revenue: 3500 }, { type: 'takeaway', orders: 1, revenue: 11000 }, { type: 'delivery', orders: 0, revenue: 0 }])
  })

  it('breaks down sizes, add-ons (counted per dish), items and cashiers', () => {
    const cashier = repo.createUser({ name: 'أحمد', pin: '1111', role: 'cashier' })
    const pepsi = repo.createItem({ name: 'بيبسي', price: 1500 })
    sell('2026-11-21T12:00:00', [koshary('كبير', 2, ['بصل مقرمش', 'شطة'])])
    repo.handoverShift(cashier.id, 0, at('2026-11-21T12:15:00'))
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
    expect(r.summary).toEqual({ revenue: 0, orders: 0, avgOrder: 0, cancelledCount: 0, cancelledTotal: 0, dishes: 0, deliveryFees: 0 })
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

describe('order-type filter, expenses and net (v0.4)', () => {
  function seedTypes() {
    const area = repo.createArea({ name: 'المعادي', price: 1000 })
    sell('2026-11-21T12:00:00', [koshary('كبير', 1)], 'dine_in')                     // 45
    sell('2026-11-21T12:10:00', [koshary('وسط', 2)], 'takeaway')                      // 70
    repo.createOrder({ clientRef: 'dlv' + ++ref, userId: uid, type: 'delivery', received: 1_000_000, lines: [koshary('عائلي', 1)], deliveryAreaId: area.id,
      customer: { phone: '01001234567', address: 'شارع 9' } }, at('2026-11-21T13:00:00'))   // 90 + 10 fee
    const cat = repo.listExpenseCategories().find((c) => c.name === 'خامات')!.id
    const admin = repo.getUser(uid)!
    repo.addExpense({ categoryId: cat, amount: 3000 }, admin, at('2026-11-21T09:00:00'))
    repo.addExpense({ categoryId: repo.listExpenseCategories().find((c) => c.name === 'إيجار')!.id, amount: 2000 }, admin, at('2026-11-21T09:00:00'))
  }
  const day = { from: '2026-11-21', to: '2026-11-21' }

  it('AC6: filtering by type narrows revenue, counts and breakdowns', () => {
    seedTypes()
    const d = salesReport(repo.db, day, { type: 'delivery' })
    expect([d.summary.revenue, d.summary.orders, d.summary.dishes]).toEqual([10000, 1, 1])
    expect(d.sizes).toEqual([{ name: 'عائلي', qty: 1, revenue: 9000 }])
    expect(d.summary.deliveryFees).toBe(1000)
  })
  it('always shows all three order types, even with a filter or no sales', () => {
    seedTypes()
    const d = salesReport(repo.db, day, { type: 'takeaway' })
    expect(d.byType.map((t) => [t.type, t.orders, t.revenue])).toEqual([['dine_in', 1, 4500], ['takeaway', 1, 7000], ['delivery', 1, 10000]])
    expect(salesReport(repo.db, { from: '2026-01-01', to: '2026-01-01' }).byType.map((t) => t.orders)).toEqual([0, 0, 0])
  })
  it('expenses by category and net = sales - expenses (only for all types)', () => {
    seedTypes()
    const all = salesReport(repo.db, day)
    expect(all.expenses.total).toBe(5000)
    expect(all.expenses.byCategory).toEqual([{ name: 'خامات', amount: 3000 }, { name: 'إيجار', amount: 2000 }])
    expect(all.net).toBe(21500 - 5000)
    expect(salesReport(repo.db, day, { type: 'dine_in' }).net).toBeNull()
  })
  it('rejects an unknown type', () => {
    expect(() => salesReport(repo.db, day, { type: 'drive' as any })).toThrow()
  })
})

describe('delivery by area (v0.4.2)', () => {
  const day = { from: '2026-11-21', to: '2026-11-21' }
  const deliver = (areaId: number, iso = '2026-11-21T13:00:00') => repo.createOrder({ clientRef: 'area' + ++ref, userId: uid, type: 'delivery', received: 1_000_000,
    lines: [koshary('وسط', 1)], deliveryAreaId: areaId, customer: { phone: '01001234567', address: 'شارع 9' } }, at(iso))

  it('counts paid delivery orders, fees and sales per area, busiest first', () => {
    const maadi = repo.createArea({ name: 'المعادي', price: 1000 })
    const helwan = repo.createArea({ name: 'حلوان', price: 2000 })
    deliver(maadi.id); deliver(helwan.id); deliver(helwan.id)
    repo.cancelOrder(deliver(maadi.id).id, uid, 'خطأ')
    deliver(maadi.id, '2026-11-22T13:00:00') // outside the range
    sell('2026-11-21T12:00:00', [koshary('كبير', 1)], 'takeaway')
    expect(salesReport(repo.db, day).byArea).toEqual([
      { name: 'حلوان', orders: 2, fees: 4000, revenue: 11000 },
      { name: 'المعادي', orders: 1, fees: 1000, revenue: 4500 }
    ])
  })

  it('older delivery orders without an area are grouped as بدون منطقة', () => {
    const a = repo.createArea({ name: 'المعادي', price: 1000 })
    const o = deliver(a.id)
    repo.db.prepare('UPDATE orders SET delivery_area_id = NULL, delivery_area_name = NULL WHERE id = ?').run(o.id)
    expect(salesReport(repo.db, day).byArea).toEqual([{ name: 'بدون منطقة', orders: 1, fees: 1000, revenue: 4500 }])
  })

  it('is empty when filtered to another order type', () => {
    deliver(repo.createArea({ name: 'المعادي', price: 1000 }).id)
    expect(salesReport(repo.db, day, { type: 'takeaway' }).byArea).toEqual([])
  })
})

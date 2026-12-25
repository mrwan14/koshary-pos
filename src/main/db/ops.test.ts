import { describe, it, expect, beforeEach } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { openDb } from './schema'
import { Repo, PosError } from './repo'
import type { User } from '../../shared/types'

let repo: Repo
let admin: User
let cashier: User
const at = (iso: string) => new Date(iso)
let ref = 0
function sell(total: number, userId: number, iso = '2026-12-13T12:00:00') {
  const item = repo.createItem({ name: 'x' + ++ref, price: total })
  return repo.createOrder({ clientRef: 'o' + ref, userId, type: 'takeaway', received: total, lines: [{ kind: 'item', refId: item.id, name: '', unitPrice: 0, addons: [], qty: 1 }] }, at(iso))
}
const cat = (name: string) => repo.listExpenseCategories().find((c) => c.name === name)!.id

beforeEach(() => {
  repo = new Repo(openDb(new DatabaseSync(':memory:')))
  admin = repo.verifyPin('0000')!
  cashier = repo.createUser({ name: 'أحمد', pin: '1111', role: 'cashier' })
})

describe('expenses (R11-R13)', () => {
  it('cashier expenses are always from the drawer and need an open shift', () => {
    expect(() => repo.addExpense({ categoryId: cat('أنابيب غاز'), amount: 5000 }, cashier)).toThrow(/وردية/)
    repo.openShift(cashier.id, 0)
    const e = repo.addExpense({ categoryId: cat('أنابيب غاز'), amount: 5000, fromDrawer: false, note: 'أنبوبة' }, cashier, at('2026-12-13T10:00:00'))
    expect(e.fromDrawer).toBe(true)
    expect(e.shiftId).toBe(repo.currentShift()!.id)
    expect(e.categoryName).toBe('أنابيب غاز')
    expect(e.userName).toBe('أحمد')
  })
  it('admin expenses are not from the drawer unless asked, and do not need a shift', () => {
    const e = repo.addExpense({ categoryId: cat('إيجار'), amount: 300000 }, admin, at('2026-12-01T10:00:00'))
    expect([e.fromDrawer, e.shiftId, e.businessDate]).toEqual([false, null, '2026-12-01'])
  })
  it('validates amount and category', () => {
    expect(() => repo.addExpense({ categoryId: cat('أخرى'), amount: 0 }, admin)).toThrow(PosError)
    expect(() => repo.addExpense({ categoryId: 9999, amount: 100 }, admin)).toThrow(PosError)
    const off = repo.createExpenseCategory('قديم'); repo.updateExpenseCategory(off.id, { active: false })
    expect(() => repo.addExpense({ categoryId: off.id, amount: 100 }, admin)).toThrow(PosError)
  })
  it('listShiftExpenses returns only that shift, newest first, without deleted ones', () => {
    repo.openShift(cashier.id, 0)
    const sid = repo.currentShift()!.id
    const a = repo.addExpense({ categoryId: cat('أخرى'), amount: 100 }, cashier)
    const b = repo.addExpense({ categoryId: cat('أخرى'), amount: 200 }, cashier)
    repo.addExpense({ categoryId: cat('إيجار'), amount: 999 }, admin) // not tied to the shift
    repo.deleteExpense(a.id, admin)
    expect(repo.listShiftExpenses(sid).map((e) => e.id)).toEqual([b.id])
  })
  it('only an admin can delete; deleted expenses disappear from lists', () => {
    const e = repo.addExpense({ categoryId: cat('أخرى'), amount: 1000 }, admin, at('2026-12-13T10:00:00'))
    expect(() => repo.deleteExpense(e.id, cashier)).toThrow(/للمدير/)
    repo.deleteExpense(e.id, admin)
    expect(repo.listExpenses({ from: '2026-12-13', to: '2026-12-13' })).toEqual([])
  })
})

describe('shifts (R8-R10)', () => {
  it('AC4: expected cash subtracts drawer expenses only', () => {
    repo.openShift(cashier.id, 50000, at('2026-12-13T08:00:00'))
    sell(120000, cashier.id)
    repo.addExpense({ categoryId: cat('خامات'), amount: 5000 }, cashier, at('2026-12-13T13:00:00'))
    repo.addExpense({ categoryId: cat('إيجار'), amount: 999900 }, admin, at('2026-12-13T13:00:00')) // not from drawer
    const z = repo.closeShift(cashier.id, 164000, at('2026-12-13T22:00:00'))
    expect([z.revenue, z.drawerExpenses, z.expectedCash, z.difference]).toEqual([120000, 5000, 165000, -1000])
  })
  it('deleted drawer expenses no longer reduce expected cash', () => {
    repo.openShift(cashier.id, 0)
    const e = repo.addExpense({ categoryId: cat('أخرى'), amount: 2000 }, cashier)
    repo.deleteExpense(e.id, admin)
    expect(repo.shiftReport(repo.currentShift()!.id).drawerExpenses).toBe(0)
  })
  it('lists shifts by date range and cashier, newest first, open shift included', () => {
    repo.openShift(cashier.id, 0, at('2026-12-12T08:00:00')); sell(1000, cashier.id, '2026-12-12T09:00:00'); repo.closeShift(cashier.id, 1000, at('2026-12-12T20:00:00'))
    repo.openShift(admin.id, 0, at('2026-12-13T08:00:00'))
    const all = repo.listShifts({ from: '2026-12-12', to: '2026-12-13' })
    expect(all.map((s) => [s.openedBy, s.closedAt === null])).toEqual([['المدير', true], ['أحمد', false]])
    expect(all[1].revenue).toBe(1000)
    expect(repo.listShifts({ from: '2026-12-12', to: '2026-12-13', userId: cashier.id })).toHaveLength(1)
    expect(repo.listShifts({ from: '2026-12-14', to: '2026-12-14' })).toEqual([])
  })
})

describe('inventory (R14-R17)', () => {
  const rice = () => repo.listStockItems().find((i) => i.name === 'رز')!
  it('AC5: receiving with cost adds stock and a raw-materials drawer expense when a cashier records it', () => {
    repo.openShift(cashier.id, 100000)
    const m = repo.addStockMove({ itemId: rice().id, kind: 'in', qty: 25, cost: 75000, note: 'شيكارة' }, cashier, at('2026-12-13T09:00:00'))
    expect(rice().qty).toBe(25)
    expect(m.expenseId).not.toBeNull()
    const [e] = repo.listExpenses({ from: '2026-12-13', to: '2026-12-13' })
    expect([e.amount, e.categoryName, e.fromDrawer]).toEqual([75000, 'خامات', true])
    expect(repo.shiftReport(repo.currentShift()!.id).expectedCash).toBe(100000 - 75000)
  })
  it('using stock lowers the balance; it may go negative; decimals are kept to 3 places', () => {
    repo.addStockMove({ itemId: rice().id, kind: 'in', qty: 2.5 }, admin)
    repo.addStockMove({ itemId: rice().id, kind: 'out', qty: 3.1234 }, admin)
    expect(rice().qty).toBeCloseTo(-0.623, 3)
    expect(repo.listExpenses({ from: '2000-01-01', to: '2100-01-01' })).toEqual([]) // no cost -> no expense
  })
  it('low stock flag uses the minimum quantity', () => {
    repo.updateStockItem(rice().id, { minQty: 10 })
    repo.addStockMove({ itemId: rice().id, kind: 'in', qty: 5 }, admin)
    expect(rice().low).toBe(true)
    repo.addStockMove({ itemId: rice().id, kind: 'in', qty: 6 }, admin)
    expect(rice().low).toBe(false)
  })
  it('validates moves and items; only admins manage items', () => {
    expect(() => repo.addStockMove({ itemId: rice().id, kind: 'in', qty: 0 }, admin)).toThrow(PosError)
    expect(() => repo.addStockMove({ itemId: rice().id, kind: 'sideways' as any, qty: 1 }, admin)).toThrow(PosError)
    expect(() => repo.addStockMove({ itemId: 9999, kind: 'in', qty: 1 }, admin)).toThrow(PosError)
    expect(() => repo.createStockItem({ name: 'سكر', unit: 'كجم', minQty: 0 }, cashier)).toThrow(/للمدير/)
    expect(repo.createStockItem({ name: 'سكر', unit: 'كجم', minQty: 2 }, admin).name).toBe('سكر')
  })
  it('lists recent moves with item and user names', () => {
    repo.addStockMove({ itemId: rice().id, kind: 'in', qty: 1, note: 'تجربة' }, cashier, at('2026-12-13T09:00:00'))
    const [m] = repo.listStockMoves({ limit: 10 })
    expect([m.itemName, m.unit, m.userName, m.kind, m.qty, m.note]).toEqual(['رز', 'كجم', 'أحمد', 'in', 1, 'تجربة'])
  })
})

describe('one shift = one cashier (v0.4.1)', () => {
  let other: User
  beforeEach(() => { other = repo.createUser({ name: 'محمود', pin: '2222', role: 'cashier' }) })

  it('S1: nobody can sell inside someone else\'s open shift', () => {
    repo.openShift(cashier.id, 0)
    expect(() => sell(1000, other.id)).toThrow(/أحمد/)
    expect(repo.shiftReport(repo.currentShift()!.id).ordersCount).toBe(0)
  })
  it('S1: a cashier cannot pay a drawer expense from someone else\'s shift; the admin still can', () => {
    repo.openShift(cashier.id, 50000)
    expect(() => repo.addExpense({ categoryId: cat('أخرى'), amount: 1000 }, other)).toThrow(/أحمد/)
    expect(() => repo.addStockMove({ itemId: repo.listStockItems()[0].id, kind: 'in', qty: 1, cost: 1000 }, other)).toThrow(/أحمد/)
    const e = repo.addExpense({ categoryId: cat('أخرى'), amount: 1000, fromDrawer: true }, admin)
    expect(e.shiftId).toBe(repo.currentShift()!.id)
  })
  it('S2: opening a shift while someone else\'s is open points to take-over', () => {
    repo.openShift(cashier.id, 0)
    expect(() => repo.openShift(other.id, 0)).toThrow(/استلام/)
  })
  it('S3: take-over closes the old shift with the count and opens a new one with the same amount', () => {
    repo.openShift(cashier.id, 50000, at('2026-12-13T08:00:00'))
    sell(20000, cashier.id, '2026-12-13T09:00:00')
    const mine = repo.handoverShift(other.id, 69000, at('2026-12-13T15:00:00'))
    expect([mine.userId, mine.openingCash, mine.openedAt]).toEqual([other.id, 69000, '2026-12-13 15:00:00'])
    const [now, old] = repo.listShifts({ from: '2026-12-13', to: '2026-12-13' })
    expect(now.shiftId).toBe(mine.id)
    expect([old.closedAt, old.closedBy, old.closedById, old.countedCash, old.difference]).toEqual(['2026-12-13 15:00:00', 'محمود', other.id, 69000, -1000])
    sell(5000, other.id, '2026-12-13T16:00:00')
    expect(repo.shiftReport(mine.id).revenue).toBe(5000)
    expect(repo.shiftReport(old.shiftId).revenue).toBe(20000)
  })
  it('S3: take-over needs someone else\'s open shift and a valid amount, and is all-or-nothing', () => {
    expect(() => repo.handoverShift(other.id, 0)).toThrow(/لا توجد وردية/)
    repo.openShift(cashier.id, 0)
    expect(() => repo.handoverShift(cashier.id, 0)).toThrow(/ورديتك/)
    expect(() => repo.handoverShift(other.id, -5)).toThrow(PosError)
    expect(repo.currentShift()!.userId).toBe(cashier.id)
  })
  it('S1: only the owner can close a shift (others take it over instead)', () => {
    repo.openShift(cashier.id, 0)
    expect(() => repo.closeShift(other.id, 0)).toThrow(/أحمد/)
    expect(repo.currentShift()!.userId).toBe(cashier.id)
  })
  it('S4: hasOwnOpenShift is true only for the owner of the open shift', () => {
    repo.openShift(cashier.id, 0)
    expect([repo.hasOwnOpenShift(cashier.id), repo.hasOwnOpenShift(other.id)]).toEqual([true, false])
    repo.closeShift(cashier.id, 0)
    expect(repo.hasOwnOpenShift(cashier.id)).toBe(false)
  })
  it('S5: the report credits each sale to whoever made it, so old mixed shifts read correctly', () => {
    repo.openShift(cashier.id, 0, at('2026-12-13T08:00:00'))
    sell(1000, cashier.id); const o = sell(3000, cashier.id)
    repo.db.prepare('UPDATE orders SET user_id = ? WHERE id = ?').run(other.id, o.id) // data saved before v0.4.1
    const z = repo.shiftReport(repo.currentShift()!.id)
    expect(z.cashiers).toEqual([
      { userId: other.id, name: 'محمود', orders: 1, revenue: 3000 },
      { userId: cashier.id, name: 'أحمد', orders: 1, revenue: 1000 }
    ])
    expect(repo.listShifts({ from: '2026-12-13', to: '2026-12-13', userId: other.id }).map((s) => s.shiftId)).toEqual([z.shiftId])
  })
})

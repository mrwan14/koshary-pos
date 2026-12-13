import { describe, it, expect } from 'vitest'
import { lineTotal, computeTotals, changeDue, formatEGP, toPiasters, suggestAmounts, type CartLine } from './pricing'

const large = (qty: number, addons: { id: number; name: string; price: number }[] = []): CartLine => ({
  kind: 'koshary', refId: 3, name: 'كبير', unitPrice: 4000, addons, qty
})

describe('lineTotal', () => {
  it('multiplies (size + addons) by quantity', () => {
    expect(lineTotal(large(2, [{ id: 1, name: 'بصل', price: 500 }]))).toBe(9000)
  })
  it('handles simple items', () => {
    expect(lineTotal({ kind: 'item', refId: 1, name: 'بيبسي', unitPrice: 1500, addons: [], qty: 3 })).toBe(4500)
  })
})

describe('computeTotals', () => {
  it('AC1: 2x Large + onions = 90.00 with no tax/service', () => {
    const t = computeTotals([large(2, [{ id: 1, name: 'بصل', price: 500 }])], { taxPct: 0, servicePct: 0 })
    expect(t).toEqual({ subtotal: 9000, service: 0, tax: 0, deliveryFee: 0, total: 9000 })
  })
  it('applies service on subtotal and tax on subtotal+service, rounded to piasters', () => {
    const t = computeTotals([large(1)], { taxPct: 14, servicePct: 12 })
    expect(t.service).toBe(480)
    expect(t.tax).toBe(627) // 14% of 4480 = 627.2
    expect(t.total).toBe(4000 + 480 + 627)
  })
  it('empty cart totals zero', () => {
    expect(computeTotals([], { taxPct: 14, servicePct: 12 }).total).toBe(0)
  })
})

describe('changeDue', () => {
  it('AC2: received 100 for 90 -> 10', () => {
    expect(changeDue(9000, 10000)).toBe(1000)
  })
  it('AC2: received less than total -> null', () => {
    expect(changeDue(9000, 8000)).toBeNull()
  })
  it('exact amount -> 0', () => {
    expect(changeDue(9000, 9000)).toBe(0)
  })
})

describe('money helpers', () => {
  it('toPiasters parses strings and numbers safely', () => {
    expect(toPiasters('12.5')).toBe(1250)
    expect(toPiasters(0.1 + 0.2)).toBe(30)
    expect(toPiasters('abc')).toBeNull()
    expect(toPiasters('-5')).toBeNull()
  })
  it('formatEGP drops .00 and keeps decimals otherwise', () => {
    expect(formatEGP(9000)).toBe('90 ج.م')
    expect(formatEGP(1250)).toBe('12.50 ج.م')
    expect(formatEGP(5762500)).toBe('57,625 ج.م')
    expect(formatEGP(-1000)).toBe('-10 ج.م')
  })
})

describe('input amounts (regression: separators broke pay/price inputs)', () => {
  it('toInputAmount has no separators and round-trips through toPiasters', async () => {
    const { toInputAmount } = await import('./pricing')
    for (const p of [0, 1250, 123456, 5762500]) expect(toPiasters(toInputAmount(p))).toBe(p)
    expect(toInputAmount(123456)).toBe('1234.56')
  })
  it('toPiasters tolerates thousands separators', () => {
    expect(toPiasters('1,250')).toBe(125000)
  })
})

describe('suggestAmounts (likely notes the customer hands over)', () => {
  it('145 -> 150, 200, 500', () => { expect(suggestAmounts(14500)).toEqual([15000, 20000, 50000]) })
  it('37 -> 40, 50, 100', () => { expect(suggestAmounts(3700)).toEqual([4000, 5000, 10000]) })
  it('never suggests the exact total (that is the "exact" button)', () => { expect(suggestAmounts(15000)).toEqual([20000, 50000]) })
  it('handles piasters and zero', () => {
    expect(suggestAmounts(1250)).toEqual([2000, 5000, 10000])
    expect(suggestAmounts(0)).toEqual([1000, 5000, 10000])
  })
  it('large totals still get sensible options', () => { expect(suggestAmounts(123400)).toEqual([124000, 125000, 130000]) })
})

describe('order types (v0.4)', () => {
  const hundred: CartLine = { kind: 'item', refId: 1, name: 'x', unitPrice: 10000, addons: [], qty: 1 }
  const rates = { taxPct: 14, servicePct: 12 }
  it('AC1: dine-in gets service then tax', () => {
    expect(computeTotals([hundred], rates, { type: 'dine_in', deliveryFee: 1500 }))
      .toEqual({ subtotal: 10000, service: 1200, tax: 1568, deliveryFee: 0, total: 12768 })
  })
  it('AC1: delivery gets no service, tax on items only, plus the delivery fee', () => {
    expect(computeTotals([hundred], rates, { type: 'delivery', deliveryFee: 1500 }))
      .toEqual({ subtotal: 10000, service: 0, tax: 1400, deliveryFee: 1500, total: 12900 })
  })
  it('takeaway: no service, no fee', () => {
    expect(computeTotals([hundred], rates, { type: 'takeaway', deliveryFee: 1500 }).total).toBe(11400)
  })
  it('empty delivery cart has no fee (nothing to deliver)', () => {
    expect(computeTotals([], rates, { type: 'delivery', deliveryFee: 1500 }).total).toBe(0)
  })
})

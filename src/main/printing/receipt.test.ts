import { describe, it, expect } from 'vitest'
import { receiptHtml, zReportHtml, sampleOrder, kitchenHtml } from './receipt'
import { DEFAULT_SETTINGS, type Order, type ZReport } from '../../shared/types'

const order: Order = {
  id: 1, dailyNo: 12, businessDate: '2026-11-21', createdAt: '2026-11-21 13:05:00', type: 'dine_in',
  subtotal: 11000, service: 0, tax: 0, total: 11000, received: 20000, change: 9000, status: 'paid',
  userId: 1, userName: 'أحمد', shiftId: 1, cancelReason: null,
  deliveryFee: 0, customerName: null, customerPhone: null, customerAddress: null, note: null,
  lines: [
    { kind: 'koshary', refId: 3, name: 'كبير', unitPrice: 4500, qty: 2, lineTotal: 11000, addons: [{ id: 1, name: 'بصل مقرمش', price: 1000 }] }
  ]
}

describe('receiptHtml', () => {
  it('includes order number, type, lines, totals and is RTL', () => {
    const h = receiptHtml(order, { ...DEFAULT_SETTINGS, shopName: 'كشري التحرير' })
    expect(h).toContain('dir="rtl"')
    expect(h).toContain('كشري التحرير')
    expect(h).toContain('#12')
    expect(h).toContain('صالة')
    expect(h).toContain('كشري كبير')
    expect(h).toContain('بصل مقرمش')
    expect(h).toContain('110')
    expect(h).toContain('الباقي')
  })
  it('escapes HTML in user-controlled text', () => {
    const h = receiptHtml(order, { ...DEFAULT_SETTINGS, shopName: '<script>x</script>' })
    expect(h).not.toContain('<script>x')
    expect(h).toContain('&lt;script&gt;')
  })
  it('shows tax/service rows only when non-zero', () => {
    expect(receiptHtml(order, DEFAULT_SETTINGS)).not.toContain('ضريبة')
    expect(receiptHtml({ ...order, tax: 100 }, DEFAULT_SETTINGS)).toContain('ضريبة')
  })
  it('only embeds a logo that is an image data URL', () => {
    expect(receiptHtml(order, { ...DEFAULT_SETTINGS, logo: 'javascript:alert(1)' })).not.toContain('<img')
    expect(receiptHtml(order, { ...DEFAULT_SETTINGS, logo: 'data:image/png;base64,AAAA' })).toContain('<img')
  })
})

describe('zReportHtml', () => {
  it('shows expected, counted and difference', () => {
    const z: ZReport = { shiftId: 3, openedAt: 'a', closedAt: 'b', openedBy: 'أحمد', openingCash: 50000, ordersCount: 2, revenue: 120000, cancelledCount: 0, cancelledTotal: 0, expectedCash: 170000, countedCash: 169000, difference: -1000, drawerExpenses: 0, userId: 1, closedBy: null }
    const h = zReportHtml(z, DEFAULT_SETTINGS)
    expect(h).toContain('1,700')
    expect(h).toContain('1,690')
    expect(h).toContain('-10')
  })
})

describe('number direction', () => {
  it('forces LTR on the numbers column so -10 and dates do not flip in RTL', () => {
    expect(receiptHtml(order, DEFAULT_SETTINGS)).toMatch(/td\.n \{[^}]*direction: ltr/)
  })
})

describe('sampleOrder', () => {
  it('has totals that add up, so the preview never shows wrong maths', () => {
    const o = sampleOrder()
    expect(o.lines.reduce((a, l) => a + l.lineTotal, 0)).toBe(o.subtotal)
    expect(o.received - o.total).toBe(o.change)
  })
})

describe('delivery receipt and kitchen ticket (v0.4)', () => {
  const delivery: Order = { ...order, type: 'delivery', deliveryFee: 1500, total: 12500, customerName: 'محمد', customerPhone: '01001234567', customerAddress: 'شارع 9', note: 'بدون شطة' }
  it('customer receipt shows delivery details and fee', () => {
    const h = receiptHtml(delivery, DEFAULT_SETTINGS)
    expect(h).toContain('توصيل')
    expect(h).toContain('01001234567')
    expect(h).toContain('شارع 9')
    expect(h).toContain('خدمة التوصيل')
  })
  it('AC3: kitchen ticket has items, add-ons, note and type, but no prices or money', () => {
    const h = kitchenHtml(delivery, DEFAULT_SETTINGS)
    expect(h).toContain('#12')
    expect(h).toContain('2 × كشري كبير')
    expect(h).toContain('بصل مقرمش')
    expect(h).toContain('بدون شطة')
    expect(h).toContain('توصيل')
    expect(h).not.toContain('ج.م')
    expect(h).not.toContain('110')
    expect(h).not.toContain('01001234567')
  })
  it('escapes the note', () => {
    expect(kitchenHtml({ ...delivery, note: '<b>x</b>' }, DEFAULT_SETTINGS)).not.toContain('<b>x</b>')
  })
})

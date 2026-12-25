import { formatAmount } from '../../shared/pricing'
import { ORDER_TYPE_LABEL, type Order, type Settings, type ZReport } from '../../shared/types'

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const money = (p: number) => esc(formatAmount(p))
const SAFE_LOGO = /^data:image\/(png|jpeg|jpg|gif|webp|bmp);base64,[A-Za-z0-9+/=]+$/

/**
 * Thermal heads can't print the full paper width: 80mm rolls print 72mm (576 dots @203dpi),
 * 58mm rolls print 48mm (384 dots). The driver starts that area at its own origin, so laying out
 * at full paper width pushes content right and clips it. Lay out at the printable width and pin
 * the body left: in an RTL document a narrower block would otherwise hug the right edge.
 */
const PRINTABLE_MM = { 80: 72, 58: 48 } as const
const sheetCss = (w: 80 | 58) =>
  `@page { margin: 0; size: ${w}mm auto; }
  * { box-sizing: border-box; }
  html { margin: 0; padding: 0; }
  body { margin: 0 auto 0 0; width: ${PRINTABLE_MM[w]}mm; padding: 2mm 1.5mm 6mm; overflow-wrap: anywhere;`

function page(s: Settings, body: string): string {
  const w = s.paperWidth === 58 ? 58 : 80
  const logo = SAFE_LOGO.test(s.logo) ? `<img class="logo" src="${s.logo}" alt="">` : ''
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<style>
  ${sheetCss(w)} font-family: Tahoma, 'Segoe UI', Arial, sans-serif; font-size: ${w === 58 ? 11 : 13}px; color: #000; font-weight: 600; }
  .c { text-align: center; } .logo { display: block; margin: 0 auto 2mm; max-width: 60%; max-height: 22mm; filter: grayscale(1) contrast(1.4); }
  h1 { font-size: 1.5em; margin: 0 0 1mm; text-align: center; } .muted { font-size: .9em; text-align: center; }
  .no { font-size: 2.4em; font-weight: 900; text-align: center; margin: 2mm 0 1mm; }
  hr { border: 0; border-top: 1px dashed #000; margin: 2mm 0; }
  table { width: 100%; border-collapse: collapse; } td { padding: .6mm 0; vertical-align: top; } td.n { text-align: left; white-space: nowrap; direction: ltr; unicode-bidi: isolate; }
  .add { font-size: .88em; padding-right: 3mm; font-weight: 500; } .big td { font-size: 1.35em; font-weight: 900; }
  .foot { text-align: center; margin-top: 3mm; }
</style></head><body>${logo}<h1>${esc(s.shopName)}</h1>
${s.address ? `<div class="muted">${esc(s.address)}</div>` : ''}${s.phone ? `<div class="muted">${esc(s.phone)}</div>` : ''}
${body}</body></html>`
}

const row = (label: string, value: string, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="n">${value}</td></tr>`

export function receiptHtml(o: Order, s: Settings): string {
  const lines = o.lines.map((l) => {
    const title = l.kind === 'koshary' ? `كشري ${esc(l.name)}` : esc(l.name)
    const unit = l.unitPrice + l.addons.reduce((a, b) => a + b.price, 0)
    const addons = l.addons.map((a) => `<tr><td class="add">+ ${esc(a.name)}</td><td class="n add">${a.price ? money(a.price) : ''}</td></tr>`).join('')
    return `<tr><td>${l.qty} × ${title}${l.qty > 1 ? ` <span class="add">(${money(unit)})</span>` : ''}</td><td class="n">${money(l.lineTotal)}</td></tr>${addons}`
  }).join('')
  const body = `<hr><div class="c">طلب رقم</div><div class="no">#${o.dailyNo}</div>
<div class="c">${ORDER_TYPE_LABEL[o.type] ?? ''}${o.status === 'cancelled' ? ' — ملغي' : ''}</div>
<table>${row('التاريخ', esc(o.createdAt))}${row('الكاشير', esc(o.userName))}</table>
${o.type === 'delivery' ? `<hr><table>${o.deliveryAreaName ? row('المنطقة', esc(o.deliveryAreaName)) : ''}${o.customerName ? row('العميل', esc(o.customerName)) : ''}${row('التليفون', esc(o.customerPhone))}</table><div>العنوان: ${esc(o.customerAddress)}</div>` : ''}
<hr><table>${lines}</table>${o.note ? `<div class="add">ملاحظة: ${esc(o.note)}</div>` : ''}<hr><table>
${o.service || o.tax || o.deliveryFee ? row('المجموع', money(o.subtotal)) : ''}
${o.service ? row('خدمة', money(o.service)) : ''}${o.tax ? row('ضريبة', money(o.tax)) : ''}${o.deliveryFee ? row('خدمة التوصيل', money(o.deliveryFee)) : ''}
${row('الإجمالي', `${money(o.total)} ج.م`, 'big')}${row('المدفوع', money(o.received))}${row('الباقي', money(o.change))}
</table>${s.footer ? `<div class="foot">${esc(s.footer)}</div>` : ''}`
  return page(s, body)
}

export function zReportHtml(z: ZReport, s: Settings): string {
  const body = `<hr><div class="no" style="font-size:1.6em">تقرير إغلاق وردية</div>
<table>${row('الوردية', `#${z.shiftId}`)}${row('فتحها', esc(z.openedBy))}${row('من', esc(z.openedAt))}${row('إلى', esc(z.closedAt ?? '-'))}${z.closedBy ? row('أغلقها', esc(z.closedBy)) : ''}</table><hr>
<table>${row('عدد الطلبات', String(z.ordersCount))}${row('المبيعات', money(z.revenue))}
${row('طلبات ملغاة', `${z.cancelledCount} (${money(z.cancelledTotal)})`)}${z.drawerExpenses ? row('مصروفات من الدرج', money(z.drawerExpenses)) : ''}</table><hr>
<table>${row('نقدية البداية', money(z.openingCash))}${row('النقدية المتوقعة', money(z.expectedCash), 'big')}
${row('النقدية الفعلية', z.countedCash == null ? '-' : money(z.countedCash))}
${row('الفرق', z.difference == null ? '-' : money(z.difference), 'big')}</table>
${z.cashiers.length > 1 ? `<hr><div>مبيعات كل كاشير</div><table>${z.cashiers.map((c) => row(`${esc(c.name)} (${c.orders})`, money(c.revenue))).join('')}</table>` : ''}`
  return page(s, body)
}

/** A realistic sample order for test prints and the settings preview. */
export function sampleOrder(): Order {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return {
    id: 0, dailyNo: 12, businessDate: '', createdAt: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`,
    type: 'takeaway', subtotal: 14500, service: 0, tax: 0, total: 14500, received: 20000, change: 5500, status: 'paid',
    userId: 0, userName: 'أحمد', shiftId: 0, cancelReason: null,
    deliveryFee: 0, customerName: null, customerPhone: null, customerAddress: null, note: null, deliveryAreaId: null, deliveryAreaName: null,
    lines: [
      { kind: 'koshary', refId: 0, name: 'كبير', unitPrice: 4500, qty: 2, lineTotal: 11000, addons: [{ id: 0, name: 'بصل مقرمش', price: 1000 }] },
      { kind: 'koshary', refId: 0, name: 'وسط', unitPrice: 3500, qty: 1, lineTotal: 3500, addons: [] }
    ]
  }
}

/** Kitchen ticket: what to cook, nothing about money or the customer. */
export function kitchenHtml(o: Order, s: Settings): string {
  const w = s.paperWidth === 58 ? 58 : 80
  const items = o.lines.map((l) => {
    const title = l.kind === 'koshary' ? `كشري ${esc(l.name)}` : esc(l.name)
    const adds = l.addons.map((a) => `<div class="add">+ ${esc(a.name)}</div>`).join('')
    return `<div class="item"><div>${l.qty} × ${title}</div>${adds}</div>`
  }).join('')
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
  ${sheetCss(w)} font-family: Tahoma, 'Segoe UI', Arial, sans-serif; color: #000; font-weight: 700; font-size: ${w === 58 ? 14 : 17}px; }
  .head { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #000; padding-bottom: 1mm; }
  .no { font-size: 2.2em; font-weight: 900; }
  .type { font-size: 1.3em; font-weight: 900; border: 2px solid #000; padding: 0 2mm; }
  .time { font-size: .85em; margin: 1mm 0 2mm; }
  .item { padding: 1.2mm 0; border-bottom: 1px dashed #000; font-size: 1.15em; }
  .add { font-size: .85em; padding-right: 4mm; }
  .note { margin-top: 2mm; border: 2px solid #000; padding: 1.5mm 2mm; font-size: 1.2em; }
</style></head><body>
<div class="head"><span class="no">#${o.dailyNo}</span><span class="type">${ORDER_TYPE_LABEL[o.type] ?? ''}</span></div>
<div class="time">${esc(o.createdAt.slice(11, 16))} · المطبخ${o.type === 'delivery' && o.deliveryAreaName ? ` · ${esc(o.deliveryAreaName)}` : ''}</div>
${items}
${o.note ? `<div class="note">ملاحظة: ${esc(o.note)}</div>` : ''}
</body></html>`
}

import ExcelJS from 'exceljs'
import type { Order, SalesReport } from '../shared/types'

const egp = (p: number) => Math.round(p) / 100
const HOURS = (h: number) => `${String(h).padStart(2, '0')}:00`

function sheet(wb: ExcelJS.Workbook, name: string, headers: string[], rows: (string | number)[][], widths?: number[]) {
  const ws = wb.addWorksheet(name, { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] })
  ws.addRow(headers)
  ws.getRow(1).font = { bold: true }
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE8DC' } }
  rows.forEach((r) => ws.addRow(r))
  ws.columns.forEach((c, i) => { c.width = widths?.[i] ?? 18 })
  return ws
}

export async function buildWorkbook(r: SalesReport, orders: Order[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Koshary POS'
  wb.created = new Date()
  const s = r.summary

  const summary = wb.addWorksheet('ملخص', { views: [{ rightToLeft: true }] })
  ;[
    ['من', r.range.from], ['إلى', r.range.to],
    ['إجمالي المبيعات (ج.م)', egp(s.revenue)], ['عدد الطلبات', s.orders], ['متوسط الطلب (ج.م)', egp(s.avgOrder)],
    ['عدد أطباق الكشري', s.dishes], ['طلبات ملغاة', s.cancelledCount], ['قيمة الملغى (ج.م)', egp(s.cancelledTotal)],
    ...r.byType.map((t) => [t.type === 'dine_in' ? 'صالة (ج.م)' : 'تيك أواي (ج.م)', egp(t.revenue)])
  ].forEach((row) => summary.addRow(row))
  summary.getColumn(1).width = 26
  summary.getColumn(1).font = { bold: true }
  summary.getColumn(2).width = 18

  const rowsOf = (list: { name: string; qty: number; revenue: number }[]) => list.map((x) => [x.name, x.qty, egp(x.revenue)])
  sheet(wb, 'حسب اليوم', ['التاريخ', 'عدد الطلبات', 'المبيعات (ج.م)'], r.byDay.map((d) => [d.date, d.orders, egp(d.revenue)]))
  sheet(wb, 'الأحجام', ['الحجم', 'الكمية', 'المبيعات (ج.م)'], rowsOf(r.sizes))
  sheet(wb, 'الإضافات', ['الإضافة', 'الكمية', 'المبيعات (ج.م)'], rowsOf(r.addons))
  sheet(wb, 'أصناف أخرى', ['الصنف', 'الكمية', 'المبيعات (ج.م)'], rowsOf(r.items))
  sheet(wb, 'حسب الساعة', ['الساعة', 'عدد الطلبات', 'المبيعات (ج.م)'], r.byHour.filter((h) => h.orders).map((h) => [HOURS(h.hour), h.orders, egp(h.revenue)]))
  sheet(wb, 'الكاشير', ['الكاشير', 'عدد الطلبات', 'المبيعات (ج.م)'], r.cashiers.map((c) => [c.name, c.orders, egp(c.revenue)]))
  sheet(wb, 'الطلبات',
    ['رقم اليوم', 'التاريخ والوقت', 'النوع', 'الأصناف', 'الإجمالي (ج.م)', 'الحالة', 'الكاشير', 'سبب الإلغاء'],
    [...orders].reverse().map((o) => [
      o.dailyNo, o.createdAt, o.type === 'dine_in' ? 'صالة' : 'تيك أواي',
      o.lines.map((l) => `${l.qty}× ${l.kind === 'koshary' ? 'كشري ' : ''}${l.name}${l.addons.length ? ` (+${l.addons.map((a) => a.name).join(' +')})` : ''}`).join('، '),
      egp(o.total), o.status === 'paid' ? 'مدفوع' : 'ملغي', o.userName, o.cancelReason ?? ''
    ]),
    [10, 20, 10, 60, 14, 10, 14, 24])

  return Buffer.from(await wb.xlsx.writeBuffer())
}

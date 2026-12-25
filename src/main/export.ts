import ExcelJS from 'exceljs'
import { DEFAULT_SETTINGS, ORDER_TYPE_LABEL, type Expense, type Settings, type Order, type OrderType, type SalesReport, type ZReport } from '../shared/types'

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

const AREAS_SHEET = 'مناطق التوصيل'
const FIXED_SHEETS = ['ملخص', 'حسب اليوم', 'الأحجام', 'حسب الساعة', 'الكاشير', AREAS_SHEET, 'الطلبات', 'المصروفات', 'الورديات']

/** An admin-written title as an Excel sheet name: no : \ / ? * [ ], no edge apostrophes, ≤31 chars,
 *  and unique; otherwise the stock name. */
function sheetName(title: string | undefined, fallback: string, taken: string[]): string {
  const n = (title ?? '').replace(/[:\\/?*[\]]/g, '').replace(/\s+/g, ' ').trim().replace(/^'+|'+$/g, '').slice(0, 31).trim()
  return n && !taken.some((t) => t.toLowerCase() === n.toLowerCase()) ? n : fallback
}

export async function buildWorkbook(r: SalesReport, orders: Order[], extra: { expenses: Expense[]; shifts: ZReport[]; type?: OrderType | null; titles?: Pick<Settings, 'addonsTitle' | 'itemsTitle'> } = { expenses: [], shifts: [] }): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Koshary POS'
  wb.created = new Date()
  const s = r.summary

  const summary = wb.addWorksheet('ملخص', { views: [{ rightToLeft: true }] })
  ;[
    ['من', r.range.from], ['إلى', r.range.to], ['نوع الطلب', extra.type ? ORDER_TYPE_LABEL[extra.type] : 'الكل'],
    ['إجمالي المبيعات (ج.م)', egp(s.revenue)], ['عدد الطلبات', s.orders], ['متوسط الطلب (ج.م)', egp(s.avgOrder)],
    ['عدد أطباق الكشري', s.dishes], ['رسوم التوصيل (ج.م)', egp(s.deliveryFees)], ['طلبات ملغاة', s.cancelledCount], ['قيمة الملغى (ج.م)', egp(s.cancelledTotal)],
    ['المصروفات (ج.م)', egp(r.expenses.total)], ...(r.net === null ? [] : [['الصافي (ج.م)', egp(r.net)]]),
    ...r.byType.map((t) => [`${ORDER_TYPE_LABEL[t.type]} (ج.م)`, egp(t.revenue)])
  ].forEach((row) => summary.addRow(row))
  summary.getColumn(1).width = 26
  summary.getColumn(1).font = { bold: true }
  summary.getColumn(2).width = 18

  const rowsOf = (list: { name: string; qty: number; revenue: number }[]) => list.map((x) => [x.name, x.qty, egp(x.revenue)])
  sheet(wb, 'حسب اليوم', ['التاريخ', 'عدد الطلبات', 'المبيعات (ج.م)'], r.byDay.map((d) => [d.date, d.orders, egp(d.revenue)]))
  sheet(wb, 'الأحجام', ['الحجم', 'الكمية', 'المبيعات (ج.م)'], rowsOf(r.sizes))
  const addonsSheet = sheetName(extra.titles?.addonsTitle, DEFAULT_SETTINGS.addonsTitle, [...FIXED_SHEETS, DEFAULT_SETTINGS.itemsTitle])
  const itemsSheet = sheetName(extra.titles?.itemsTitle, DEFAULT_SETTINGS.itemsTitle, [...FIXED_SHEETS, addonsSheet])
  sheet(wb, addonsSheet, ['الإضافة', 'الكمية', 'المبيعات (ج.م)'], rowsOf(r.addons))
  sheet(wb, itemsSheet, ['الصنف', 'الكمية', 'المبيعات (ج.م)'], rowsOf(r.items))
  sheet(wb, 'حسب الساعة', ['الساعة', 'عدد الطلبات', 'المبيعات (ج.م)'], r.byHour.filter((h) => h.orders).map((h) => [HOURS(h.hour), h.orders, egp(h.revenue)]))
  sheet(wb, 'الكاشير', ['الكاشير', 'عدد الطلبات', 'المبيعات (ج.م)'], r.cashiers.map((c) => [c.name, c.orders, egp(c.revenue)]))
  if (r.byArea.length) sheet(wb, AREAS_SHEET, ['المنطقة', 'عدد الطلبات', 'رسوم التوصيل (ج.م)', 'المبيعات (ج.م)'], r.byArea.map((a) => [a.name, a.orders, egp(a.fees), egp(a.revenue)]))
  sheet(wb, 'الطلبات',
    ['رقم اليوم', 'التاريخ والوقت', 'النوع', 'الأصناف', 'الإجمالي (ج.م)', 'الحالة', 'الكاشير', 'سبب الإلغاء'],
    [...orders].reverse().map((o) => [
      o.dailyNo, o.createdAt, `${ORDER_TYPE_LABEL[o.type] ?? o.type}${o.deliveryAreaName ? ` — ${o.deliveryAreaName}` : ''}`,
      o.lines.map((l) => `${l.qty}× ${l.kind === 'koshary' ? 'كشري ' : ''}${l.name}${l.addons.length ? ` (+${l.addons.map((a) => a.name).join(' +')})` : ''}`).join('، '),
      egp(o.total), o.status === 'paid' ? 'مدفوع' : 'ملغي', o.userName, o.cancelReason ?? ''
    ]),
    [10, 20, 10, 60, 14, 10, 14, 24])

  sheet(wb, 'المصروفات', ['التاريخ', 'التصنيف', 'ملاحظة', 'المبلغ (ج.م)', 'من الدرج', 'بواسطة'],
    extra.expenses.map((e) => [e.createdAt, e.categoryName, e.note ?? '', egp(e.amount), e.fromDrawer ? 'نعم' : 'لا', e.userName]), [20, 16, 36, 14, 10, 14])
  sheet(wb, 'الورديات', ['الوردية', 'الكاشير', 'من', 'إلى', 'أغلقها', 'بداية الدرج', 'الطلبات', 'المبيعات', 'مصروفات الدرج', 'المتوقع', 'الفعلي', 'الفرق', 'باع فيها'],
    extra.shifts.map((z) => [z.shiftId, z.openedBy, z.openedAt, z.closedAt ?? 'مفتوحة', z.closedBy ?? '', egp(z.openingCash), z.ordersCount, egp(z.revenue),
      egp(z.drawerExpenses), egp(z.expectedCash), z.countedCash == null ? '' : egp(z.countedCash), z.difference == null ? '' : egp(z.difference),
      z.cashiers.map((c) => `${c.name}: ${egp(c.revenue)}`).join('، ')]))

  return Buffer.from(await wb.xlsx.writeBuffer())
}

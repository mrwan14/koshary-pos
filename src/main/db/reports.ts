import type { DatabaseSync } from 'node:sqlite'
import type { OrderType, SalesReport, SalesRow } from '../../shared/types'
import { isIsoDate, type DateRange } from '../../shared/dates'
import { PosError } from './repo'

export { presetRange } from '../../shared/dates'

type Row = Record<string, any>
// ?1 = from, ?2 = to, ?3 = order type or NULL for all
const PAID = "o.status = 'paid' AND o.business_date BETWEEN ?1 AND ?2 AND (?3 IS NULL OR o.type = ?3)"
const TYPES: OrderType[] = ['dine_in', 'takeaway', 'delivery']
export const NO_AREA = 'بدون منطقة'

export function salesReport(db: DatabaseSync, range: DateRange, opts: { type?: OrderType | null } = {}): SalesReport {
  const { from, to } = range
  const type = opts.type ?? null
  if (type !== null && !TYPES.includes(type)) throw new PosError('نوع الطلب غير صحيح')
  if (!isIsoDate(from) || !isIsoDate(to)) throw new PosError('التاريخ غير صحيح')
  if (from > to) throw new PosError('تاريخ البداية بعد تاريخ النهاية')
  const all = <T = Row>(sql: string) => db.prepare(sql).all(from, to, type) as T[]
  const one = (sql: string) => db.prepare(sql).get(from, to, type) as Row

  const s = one(`SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS revenue, COALESCE(SUM(delivery_fee), 0) AS fees FROM orders o WHERE ${PAID}`)
  const c = one(`SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS t FROM orders o WHERE o.status = 'cancelled' AND o.business_date BETWEEN ?1 AND ?2 AND (?3 IS NULL OR o.type = ?3)`)
  // always all three types, ignoring the filter, so the owner can compare them side by side
  const typeRows = new Map((db.prepare(`SELECT o.type, COUNT(*) AS orders, SUM(o.total) AS revenue FROM orders o
    WHERE o.status = 'paid' AND o.business_date BETWEEN ? AND ? GROUP BY o.type`).all(from, to) as Row[]).map((r) => [r.type, r]))
  const exp = db.prepare(`SELECT c.name, SUM(e.amount) AS amount FROM expenses e JOIN expense_categories c ON c.id = e.category_id
    WHERE e.deleted_at IS NULL AND e.business_date BETWEEN ? AND ? GROUP BY c.id ORDER BY amount DESC, c.name`).all(from, to) as Row[]
  const expTotal = exp.reduce((a, r) => a + r.amount, 0)
  const d = one(`SELECT COALESCE(SUM(l.qty), 0) AS n FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE ${PAID} AND l.kind = 'koshary'`)

  const hours = new Map(all(`SELECT o.hour, COUNT(*) AS orders, SUM(o.total) AS revenue FROM orders o WHERE ${PAID} GROUP BY o.hour`).map((r) => [r.hour, r]))
  const rows = (sql: string): SalesRow[] => all(sql).map((r) => ({ name: r.name, qty: r.qty, revenue: r.revenue }))

  return {
    range: { from, to },
    summary: {
      revenue: s.revenue, orders: s.orders, avgOrder: s.orders ? Math.round(s.revenue / s.orders) : 0,
      cancelledCount: c.n, cancelledTotal: c.t, dishes: d.n, deliveryFees: s.fees
    },
    expenses: { total: expTotal, byCategory: exp.map((r) => ({ name: r.name, amount: r.amount })) },
    net: type === null ? s.revenue - expTotal : null,
    byDay: all(`SELECT o.business_date AS date, COUNT(*) AS orders, SUM(o.total) AS revenue FROM orders o WHERE ${PAID} GROUP BY o.business_date ORDER BY o.business_date`)
      .map((r) => ({ date: r.date, orders: r.orders, revenue: r.revenue })),
    byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, orders: hours.get(hour)?.orders ?? 0, revenue: hours.get(hour)?.revenue ?? 0 })),
    byType: TYPES.map((t) => ({ type: t, orders: typeRows.get(t)?.orders ?? 0, revenue: typeRows.get(t)?.revenue ?? 0 })),
    // size revenue = dish price only; add-on revenue is reported separately
    sizes: rows(`SELECT l.name, SUM(l.qty) AS qty, SUM(l.unit_price * l.qty) AS revenue FROM order_lines l JOIN orders o ON o.id = l.order_id
      WHERE ${PAID} AND l.kind = 'koshary' GROUP BY l.name ORDER BY qty DESC, l.name`),
    // add-ons on dishes (counted per dish) plus add-ons sold on their own
    addons: rows(`SELECT name, SUM(qty) AS qty, SUM(revenue) AS revenue FROM (
        SELECT a.name, l.qty, a.price * l.qty AS revenue FROM order_line_addons a JOIN order_lines l ON l.id = a.line_id JOIN orders o ON o.id = l.order_id WHERE ${PAID}
        UNION ALL
        SELECT l.name, l.qty, l.line_total AS revenue FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE ${PAID} AND l.kind = 'addon'
      ) GROUP BY name ORDER BY qty DESC, name`),
    items: rows(`SELECT l.name, SUM(l.qty) AS qty, SUM(l.line_total) AS revenue FROM order_lines l JOIN orders o ON o.id = l.order_id
      WHERE ${PAID} AND l.kind = 'item' GROUP BY l.name ORDER BY qty DESC, l.name`),
    cashiers: all(`SELECT u.name, COUNT(*) AS orders, SUM(o.total) AS revenue FROM orders o JOIN users u ON u.id = o.user_id WHERE ${PAID} GROUP BY u.id ORDER BY revenue DESC`)
      .map((r) => ({ name: r.name, orders: r.orders, revenue: r.revenue })),
    byArea: all(`SELECT COALESCE(o.delivery_area_name, '${NO_AREA}') AS name, COUNT(*) AS orders, SUM(o.delivery_fee) AS fees, SUM(o.total) AS revenue
      FROM orders o WHERE ${PAID} AND o.type = 'delivery' GROUP BY 1 ORDER BY orders DESC, revenue DESC, name`)
      .map((r) => ({ name: r.name, orders: r.orders, fees: r.fees, revenue: r.revenue }))
  }
}

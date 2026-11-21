import type { DatabaseSync } from 'node:sqlite'
import type { SalesReport, SalesRow } from '../../shared/types'
import { isIsoDate, type DateRange } from '../../shared/dates'
import { PosError } from './repo'

export { presetRange } from '../../shared/dates'

type Row = Record<string, any>
const PAID = "o.status = 'paid' AND o.business_date BETWEEN ? AND ?"

export function salesReport(db: DatabaseSync, range: DateRange): SalesReport {
  const { from, to } = range
  if (!isIsoDate(from) || !isIsoDate(to)) throw new PosError('التاريخ غير صحيح')
  if (from > to) throw new PosError('تاريخ البداية بعد تاريخ النهاية')
  const all = <T = Row>(sql: string) => db.prepare(sql).all(from, to) as T[]
  const one = (sql: string) => db.prepare(sql).get(from, to) as Row

  const s = one(`SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS revenue FROM orders o WHERE ${PAID}`)
  const c = one(`SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS t FROM orders o WHERE o.status = 'cancelled' AND o.business_date BETWEEN ? AND ?`)
  const d = one(`SELECT COALESCE(SUM(l.qty), 0) AS n FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE ${PAID} AND l.kind = 'koshary'`)

  const hours = new Map(all(`SELECT o.hour, COUNT(*) AS orders, SUM(o.total) AS revenue FROM orders o WHERE ${PAID} GROUP BY o.hour`).map((r) => [r.hour, r]))
  const rows = (sql: string): SalesRow[] => all(sql).map((r) => ({ name: r.name, qty: r.qty, revenue: r.revenue }))

  return {
    range: { from, to },
    summary: {
      revenue: s.revenue, orders: s.orders, avgOrder: s.orders ? Math.round(s.revenue / s.orders) : 0,
      cancelledCount: c.n, cancelledTotal: c.t, dishes: d.n
    },
    byDay: all(`SELECT o.business_date AS date, COUNT(*) AS orders, SUM(o.total) AS revenue FROM orders o WHERE ${PAID} GROUP BY o.business_date ORDER BY o.business_date`)
      .map((r) => ({ date: r.date, orders: r.orders, revenue: r.revenue })),
    byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, orders: hours.get(hour)?.orders ?? 0, revenue: hours.get(hour)?.revenue ?? 0 })),
    byType: all(`SELECT o.type, COUNT(*) AS orders, SUM(o.total) AS revenue FROM orders o WHERE ${PAID} GROUP BY o.type ORDER BY o.type`)
      .map((r) => ({ type: r.type, orders: r.orders, revenue: r.revenue })),
    // size revenue = dish price only; add-on revenue is reported separately
    sizes: rows(`SELECT l.name, SUM(l.qty) AS qty, SUM(l.unit_price * l.qty) AS revenue FROM order_lines l JOIN orders o ON o.id = l.order_id
      WHERE ${PAID} AND l.kind = 'koshary' GROUP BY l.name ORDER BY qty DESC, l.name`),
    addons: rows(`SELECT a.name, SUM(l.qty) AS qty, SUM(a.price * l.qty) AS revenue FROM order_line_addons a JOIN order_lines l ON l.id = a.line_id JOIN orders o ON o.id = l.order_id
      WHERE ${PAID} GROUP BY a.name ORDER BY qty DESC, a.name`),
    items: rows(`SELECT l.name, SUM(l.qty) AS qty, SUM(l.line_total) AS revenue FROM order_lines l JOIN orders o ON o.id = l.order_id
      WHERE ${PAID} AND l.kind = 'item' GROUP BY l.name ORDER BY qty DESC, l.name`),
    cashiers: all(`SELECT u.name, COUNT(*) AS orders, SUM(o.total) AS revenue FROM orders o JOIN users u ON u.id = o.user_id WHERE ${PAID} GROUP BY u.id ORDER BY revenue DESC`)
      .map((r) => ({ name: r.name, orders: r.orders, revenue: r.revenue }))
  }
}

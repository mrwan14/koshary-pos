import { useCallback, useEffect, useMemo, useState } from 'react'
import type { User, ZReport } from '@shared/types'
import { formatAmount } from '@shared/pricing'
import { api } from '../../api'
import { Button, Spinner, toast } from '../../components/ui'
import { Panel, RangeBar, SimpleTable, Stat, money, useRange } from '../../components/admin'

const time = (s: string | null) => (s ? `${s.slice(5, 10)} ${s.slice(11, 16)}` : '')

export default function ShiftsPanel() {
  const r = useRange('today')
  const [users, setUsers] = useState<User[]>([])
  const [userId, setUserId] = useState<number | ''>('')
  const [shifts, setShifts] = useState<ZReport[] | null>(null)
  const [error, setError] = useState('')
  const [printing, setPrinting] = useState<number | null>(null)

  useEffect(() => { api.users().then(setUsers).catch(() => {}) }, [])
  const load = useCallback(() => {
    setError('')
    api.listShifts(r.range.from, r.range.to, userId || undefined).then(setShifts).catch((e) => setError(e.message))
  }, [r.range, userId])
  useEffect(() => { load() }, [load])

  const byCashier = useMemo(() => {
    const m = new Map<string, { shifts: number; orders: number; revenue: number; diff: number }>()
    for (const z of shifts ?? []) {
      const c = m.get(z.openedBy) ?? { shifts: 0, orders: 0, revenue: 0, diff: 0 }
      c.shifts++; c.orders += z.ordersCount; c.revenue += z.revenue; c.diff += z.difference ?? 0
      m.set(z.openedBy, c)
    }
    return [...m.entries()].sort((a, b) => b[1].revenue - a[1].revenue)
  }, [shifts])

  const print = async (id: number) => {
    setPrinting(id)
    try { await api.printShift(id); toast.ok('تم إرسال تقرير الوردية للطابعة') } catch (e) { toast.error((e as Error).message) } finally { setPrinting(null) }
  }
  const diffCell = (d: number | null) => d === null ? <span className="text-muted">—</span>
    : <span className={`font-extrabold ${d < 0 ? 'text-danger' : d > 0 ? 'text-lentil' : 'text-ok'}`}>{d > 0 ? '+' : ''}{formatAmount(d)}</span>

  const total = (shifts ?? []).reduce((a, z) => ({ revenue: a.revenue + z.revenue, diff: a.diff + (z.difference ?? 0), open: a.open + (z.closedAt ? 0 : 1) }), { revenue: 0, diff: 0, open: 0 })

  return (
    <>
      <RangeBar r={r}>
        <select value={userId} onChange={(e) => setUserId(e.target.value ? Number(e.target.value) : '')} aria-label="الكاشير"
          className="p-2 rounded-xl border-2 border-line bg-surface font-bold">
          <option value="">كل الكاشيرية</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </RangeBar>
      {error ? <p className="text-danger font-bold">{error}</p> : !shifts ? <Spinner /> : (
        <>
          <div className="grid grid-cols-3 gap-3 mb-5">
            <Stat label="مبيعات الورديات" value={money(total.revenue)} tone="brand" />
            <Stat label="عدد الورديات" value={String(shifts.length)} sub={total.open ? `${total.open} مفتوحة الآن` : undefined} />
            <Stat label="إجمالي فرق الدرج" value={`${total.diff > 0 ? '+' : ''}${formatAmount(total.diff)}`} tone={total.diff < 0 ? 'danger' : total.diff > 0 ? undefined : 'ok'} sub="الفعلي − المتوقع" />
          </div>
          <Panel title="دخل كل كاشير في الفترة">
            <SimpleTable head={['الكاشير', 'الورديات', 'الطلبات', 'المبيعات', 'فرق الدرج']} empty="لا توجد ورديات في هذه الفترة"
              rows={byCashier.map(([name, c]) => [name, String(c.shifts), String(c.orders), money(c.revenue), diffCell(c.diff)])} />
          </Panel>
          <Panel title="الورديات">
            <SimpleTable head={['الكاشير', 'من', 'إلى', 'بداية الدرج', 'الطلبات', 'المبيعات', 'مصروف الدرج', 'المتوقع', 'الفعلي', 'الفرق', '']} empty="لا توجد ورديات في هذه الفترة"
              rows={shifts.map((z) => [
                z.openedBy, time(z.openedAt), z.closedAt ? time(z.closedAt) : <span className="rounded-full bg-ok-soft text-ok px-2 py-0.5 text-sm font-bold">مفتوحة</span>,
                formatAmount(z.openingCash), String(z.ordersCount), formatAmount(z.revenue), z.drawerExpenses ? formatAmount(z.drawerExpenses) : '—',
                formatAmount(z.expectedCash), z.countedCash === null ? '—' : formatAmount(z.countedCash), diffCell(z.difference),
                <Button variant="ghost" disabled={printing === z.shiftId} onClick={() => print(z.shiftId)}>طباعة</Button>
              ])} />
          </Panel>
        </>
      )}
    </>
  )
}

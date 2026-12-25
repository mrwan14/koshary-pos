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

  // sales go to whoever made them; shifts and the drawer difference go to the shift's owner
  const byCashier = useMemo(() => {
    const m = new Map<number, { name: string; shifts: number; orders: number; revenue: number; diff: number }>()
    const get = (id: number, name: string) => { let c = m.get(id); if (!c) m.set(id, (c = { name, shifts: 0, orders: 0, revenue: 0, diff: 0 })); return c }
    for (const z of shifts ?? []) {
      const owner = get(z.userId, z.openedBy)
      owner.shifts++; owner.diff += z.difference ?? 0
      for (const c of z.cashiers) { const r = get(c.userId, c.name); r.orders += c.orders; r.revenue += c.revenue }
    }
    return [...m.entries()].filter(([id]) => !userId || id === userId).map(([, c]) => c).sort((a, b) => b.revenue - a.revenue)
  }, [shifts, userId])

  const print = async (id: number) => {
    setPrinting(id)
    try { await api.printShift(id); toast.ok('تم إرسال تقرير الوردية للطابعة') } catch (e) { toast.error((e as Error).message) } finally { setPrinting(null) }
  }
  const diffCell = (d: number | null) => d === null ? <span className="text-muted">—</span>
    : <span className={`font-extrabold ${d < 0 ? 'text-danger' : d > 0 ? 'text-lentil' : 'text-ok'}`}>{d > 0 ? '+' : ''}{formatAmount(d)}</span>

  const total = {
    revenue: byCashier.reduce((a, c) => a + c.revenue, 0),
    diff: byCashier.reduce((a, c) => a + c.diff, 0),
    open: (shifts ?? []).filter((z) => !z.closedAt).length
  }
  /** who closed it: the owner, or the person who took it over */
  const closer = (z: ZReport) => !z.closedAt ? '' : z.closedById === z.userId ? z.openedBy : <span className="font-bold text-lentil" title="استلم الوردية بعد عدّ الدرج">استلمها {z.closedBy}</span>
  /** shifts saved before v0.4.1 may hold other people's sales */
  const owner = (z: ZReport) => {
    const others = z.cashiers.filter((c) => c.userId !== z.userId)
    return others.length === 0 ? z.openedBy : (
      <span>{z.openedBy}<span className="block text-sm text-danger font-bold">باع فيها أيضاً: {others.map((c) => `${c.name} (${formatAmount(c.revenue)})`).join('، ')}</span></span>
    )
  }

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
            <Stat label={userId ? 'مبيعات الكاشير' : 'مبيعات الورديات'} value={money(total.revenue)} tone="brand" />
            <Stat label="عدد الورديات" value={String(shifts.length)} sub={total.open ? `${total.open} مفتوحة الآن` : undefined} />
            <Stat label="إجمالي فرق الدرج" value={`${total.diff > 0 ? '+' : ''}${formatAmount(total.diff)}`} tone={total.diff < 0 ? 'danger' : total.diff > 0 ? undefined : 'ok'} sub="الفعلي − المتوقع" />
          </div>
          <Panel title="دخل كل كاشير في الفترة">
            <SimpleTable head={['الكاشير', 'الورديات', 'الطلبات', 'المبيعات', 'فرق الدرج']} empty="لا توجد ورديات في هذه الفترة"
              rows={byCashier.map((c) => [c.name, String(c.shifts), String(c.orders), money(c.revenue), c.shifts ? diffCell(c.diff) : <span className="text-muted">—</span>])} />
          </Panel>
          <Panel title="الورديات">
            <SimpleTable head={['الكاشير', 'من', 'إلى', 'أغلقها', 'بداية الدرج', 'الطلبات', 'المبيعات', 'مصروف الدرج', 'المتوقع', 'الفعلي', 'الفرق', '']} empty="لا توجد ورديات في هذه الفترة"
              rows={shifts.map((z) => [
                owner(z), time(z.openedAt), z.closedAt ? time(z.closedAt) : <span className="rounded-full bg-ok-soft text-ok px-2 py-0.5 text-sm font-bold">مفتوحة</span>, closer(z),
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

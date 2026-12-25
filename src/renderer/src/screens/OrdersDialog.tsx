import { useEffect, useState } from 'react'
import { ORDER_TYPE_LABEL, type Order, type OrderType } from '@shared/types'
import { formatAmount } from '@shared/pricing'
import { localDate } from '@shared/dates'
import { api } from '../api'
import { Button, Modal, Spinner, toast } from '../components/ui'

export default function OrdersDialog({ onClose, isAdmin }: { onClose: () => void; isAdmin: boolean }) {
  return <Modal title={isAdmin ? 'الطلبات' : 'طلبات اليوم'} onClose={onClose} width="max-w-5xl"><OrdersView isAdmin={isAdmin} /></Modal>
}

/** Order list with reprint (receipt / kitchen) and admin-PIN cancel. Admins can pick any date range. */
export function OrdersView({ isAdmin }: { isAdmin: boolean }) {
  const today = localDate(new Date())
  const [typeFilter, setTypeFilter] = useState<OrderType | 'all'>('all')
  const [range, setRange] = useState({ from: today, to: today })
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const [cancelling, setCancelling] = useState<Order | null>(null)

  const load = () => {
    setError('')
    const isToday = range.from === today && range.to === today
    ;(isToday ? api.todayOrders() : api.listOrders(range.from, range.to)).then(setOrders).catch((e) => setError(e.message))
  }
  useEffect(load, [range.from, range.to])
  const shown = orders?.filter((o) => typeFilter === 'all' || o.type === typeFilter) ?? null
  const total = shown?.filter((o) => o.status === 'paid').reduce((a, o) => a + o.total, 0) ?? 0

  const reprint = async (o: Order, what: 'receipt' | 'kitchen') => {
    setBusyId(o.id)
    try { await api.reprint(o.id, what); toast.ok(`تمت طباعة ${what === 'kitchen' ? 'تذكرة المطبخ' : 'إيصال'} الطلب ${o.dailyNo}`) } catch (e) { toast.error((e as Error).message) } finally { setBusyId(null) }
  }

  return (
    <>
      {isAdmin && (
        <div className="flex items-center gap-2 mb-4">
          <span className="text-muted">من</span>
          <input type="date" value={range.from} max={range.to} aria-label="من تاريخ" onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} className="p-2 rounded-xl border-2 border-line tabular" />
          <span className="text-muted">إلى</span>
          <input type="date" value={range.to} min={range.from} aria-label="إلى تاريخ" onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} className="p-2 rounded-xl border-2 border-line tabular" />
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as OrderType | 'all')} aria-label="نوع الطلب" className="p-2 rounded-xl border-2 border-line bg-surface font-bold">
            <option value="all">كل الأنواع</option>{(Object.keys(ORDER_TYPE_LABEL) as OrderType[]).map((t) => <option key={t} value={t}>{ORDER_TYPE_LABEL[t]}</option>)}
          </select>
          {shown && <span className="mr-auto text-muted">{shown.length} طلب · <b className="text-ink tabular">{formatAmount(total)} ج.م</b></span>}
        </div>
      )}
      {error ? <div className="text-center flex flex-col gap-3 items-center"><p className="text-danger font-bold">{error}</p><Button onClick={load}>إعادة المحاولة</Button></div>
        : !shown ? <Spinner />
        : shown.length === 0 ? <p className="text-center text-muted text-xl py-10">{range.from === today && range.to === today ? 'لا توجد طلبات اليوم بعد' : 'لا توجد طلبات في هذه الفترة'}</p>
        : (
          <table className="w-full text-lg">
            <thead><tr className="text-muted text-right border-b border-line"><th className="py-2">رقم</th><th>{range.from === range.to ? 'الوقت' : 'التاريخ'}</th><th>الأصناف</th><th>النوع</th><th>الإجمالي</th><th></th></tr></thead>
            <tbody>
              {shown.map((o) => (
                <tr key={o.id} className={`border-b border-line ${o.status === 'cancelled' ? 'opacity-50 line-through' : ''}`}>
                  <td className="py-2 font-extrabold tabular">#{o.dailyNo}</td>
                  <td className="tabular">{range.from === range.to ? o.createdAt.slice(11, 16) : o.createdAt.slice(5, 16)}</td>
                  <td className="text-sm">{o.lines.map((l) => `${l.qty}× ${l.kind === 'koshary' ? 'كشري ' : ''}${l.name}`).join('، ')}
                    {o.note && <div className="text-lentil">ملاحظة: {o.note}</div>}
                    {o.type === 'delivery' && <div className="text-muted">{o.deliveryAreaName && <b className="text-ink">{o.deliveryAreaName} · </b>}{o.customerPhone} · {o.customerAddress}</div>}</td>
                  <td>{ORDER_TYPE_LABEL[o.type]}</td>
                  <td className="font-bold tabular">{formatAmount(o.total)}</td>
                  <td className="flex gap-2 py-2 justify-end no-underline">
                    <Button variant="ghost" disabled={busyId === o.id} onClick={() => reprint(o, 'receipt')}>الإيصال</Button>
                    <Button variant="ghost" disabled={busyId === o.id} onClick={() => reprint(o, 'kitchen')}>المطبخ</Button>
                    {o.status === 'paid' && <Button variant="ghost" className="text-danger" onClick={() => setCancelling(o)}>إلغاء</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      {cancelling && <CancelDialog order={cancelling} onClose={() => setCancelling(null)} onDone={() => { setCancelling(null); load() }} />}
    </>
  )
}

function CancelDialog({ order, onClose, onDone }: { order: Order; onClose: () => void; onDone: () => void }) {
  const [pin, setPin] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setBusy(true)
    try { await api.cancelOrder(order.id, pin, reason); toast.ok(`تم إلغاء الطلب ${order.dailyNo}`); onDone() }
    catch (e) { toast.error((e as Error).message); setBusy(false) }
  }
  return (
    <Modal title={`إلغاء الطلب #${order.dailyNo}`} onClose={onClose}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <label className="flex flex-col gap-1"><span className="font-bold">سبب الإلغاء</span>
          <input autoFocus value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} className="text-xl p-3 rounded-xl border-2 border-line focus:border-brand outline-none" /></label>
        <label className="flex flex-col gap-1"><span className="font-bold">الرقم السري للمدير</span>
          <input type="password" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className="text-2xl p-3 rounded-xl border-2 border-line focus:border-brand outline-none tabular text-center" dir="ltr" /></label>
        <Button type="submit" variant="danger" size="lg" disabled={busy || pin.length !== 4 || reason.trim().length < 2}>تأكيد الإلغاء</Button>
      </form>
    </Modal>
  )
}

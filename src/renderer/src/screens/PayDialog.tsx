import { useEffect, useMemo, useRef, useState } from 'react'
import type { MenuEntry, Order, OrderType } from '@shared/types'
import { changeDue, formatAmount, suggestAmounts, toInputAmount, toPiasters, MAX_RECEIVED } from '@shared/pricing'
import type { KeyedLine } from '@shared/cart'
import { api } from '../api'
import { Button, Icon, Keypad, Modal, toast } from '../components/ui'

type Done = { order: Order; printed: boolean; printError?: string; kitchenPrinted: boolean | null; kitchenError?: string }

export default function PayDialog({ cart, type, totalFor, areas, isAdmin, onPaid, onClose }: {
  cart: KeyedLine[]; type: OrderType
  /** order total for a given delivery fee (0 for dine-in and takeaway) */
  totalFor: (deliveryFee: number) => number
  /** active delivery areas */
  areas: MenuEntry[]; isAdmin: boolean
  onPaid: (o: Order) => void; onClose: () => void
}) {
  const isDelivery = type === 'delivery'
  // one area: nothing to choose, so it is picked for the cashier
  const [areaId, setAreaId] = useState<number | null>(isDelivery && areas.length === 1 ? areas[0].id : null)
  const area = isDelivery ? areas.find((a) => a.id === areaId) ?? null : null
  const total = totalFor(area?.price ?? 0)
  const [received, setReceived] = useState(toInputAmount(total))
  const [fresh, setFresh] = useState(true) // first key press replaces the pre-filled amount
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [showNote, setShowNote] = useState(false)
  const phoneOk = /^\+?[\d\s-]{6,20}$/.test(phone.trim())
  const addressOk = address.trim().length >= 2
  const missing = isDelivery ? [!area && 'المنطقة', !phoneOk && 'التليفون', !addressOk && 'العنوان'].filter(Boolean) as string[] : []
  const deliveryOk = missing.length === 0
  // one id per checkout so a double click / retry never creates two orders
  const clientRef = useRef(crypto.randomUUID())

  const receivedP = toPiasters(received || '0')
  const change = receivedP === null || receivedP > MAX_RECEIVED ? null : changeDue(total, receivedP)
  const quick = useMemo(() => suggestAmounts(total), [total])

  const press = (k: string) => {
    setFresh(false)
    setReceived((r) => {
      const base = fresh ? '' : r
      if (k === '⌫') return base.slice(0, -1)
      if (k === '.') return base.includes('.') ? base : (base || '0') + '.'
      return (base + k).replace(/^0+(?=\d)/, '').slice(0, 9)
    })
  }
  const setAmount = (p: number) => { setReceived(toInputAmount(p)); setFresh(true) }
  const pickArea = (a: MenuEntry) => {
    // keep "exact amount" exact when the fee changes; an amount the cashier typed stays as typed
    if (receivedP === total) setAmount(totalFor(a.price))
    setAreaId(a.id)
  }

  const pay = async () => {
    if (busy || change === null || receivedP === null) return
    if (!deliveryOk) return toast.error(`أكمل بيانات التوصيل: ${missing.join('، ')}`)
    setBusy(true)
    try {
      const r = await api.createOrder({
        clientRef: clientRef.current, type, received: receivedP, lines: cart.map(({ key: _k, ...l }) => l),
        note: note.trim() || undefined, customer: isDelivery ? { phone, address, name } : undefined,
        deliveryAreaId: area?.id
      })
      onPaid(r.order)
      setDone(r)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (done) return <PaidView done={done} onNext={onClose} />

  return (
    <Modal title={isDelivery ? 'طلب توصيل — الدفع' : 'الدفع نقداً'} onClose={busy ? undefined : onClose} width="max-w-4xl">
      <form onSubmit={(e) => { e.preventDefault(); pay() }} className="grid grid-cols-2 gap-x-6 gap-y-4">
        {isDelivery && (
          <fieldset className="col-span-2 rounded-xl border-2 border-brand bg-brand-soft/40 p-3 grid grid-cols-[1fr_1fr_2fr] gap-3">
            <legend className="px-2 font-extrabold">بيانات التوصيل</legend>
            <label><span className="block text-sm font-bold mb-1">التليفون *</span>
              <input autoFocus value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d\s+-]/g, '').slice(0, 20))} inputMode="tel" dir="ltr"
                className="w-full p-2.5 rounded-lg border-2 border-line focus:border-brand outline-none text-lg tabular text-right bg-surface" /></label>
            <label><span className="block text-sm font-bold mb-1">الاسم</span>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="w-full p-2.5 rounded-lg border-2 border-line focus:border-brand outline-none text-lg bg-surface" /></label>
            <label><span className="block text-sm font-bold mb-1">العنوان *</span>
              <input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} placeholder="الشارع، رقم العمارة، الدور، علامة مميزة"
                className="w-full p-2.5 rounded-lg border-2 border-line focus:border-brand outline-none text-lg bg-surface" /></label>
            <div className="col-span-3">
              <span className="block text-sm font-bold mb-1" id="area-label">المنطقة *</span>
              {areas.length === 0 ? (
                <p className="rounded-lg bg-danger-soft text-danger font-bold p-2.5" role="alert">
                  لا توجد مناطق توصيل. {isAdmin ? 'أضفها من لوحة المدير ← مناطق التوصيل.' : 'اطلب من المدير إضافتها.'}
                </p>
              ) : (
                <div role="radiogroup" aria-labelledby="area-label" className="flex flex-wrap gap-2">
                  {areas.map((a) => {
                    const on = a.id === areaId
                    return (
                      <button key={a.id} type="button" role="radio" aria-checked={on} onClick={() => pickArea(a)}
                        className={`min-w-28 px-3 py-2 rounded-lg border-2 text-right leading-tight ${on ? 'bg-ink text-white border-ink' : 'bg-surface border-line hover:border-brand'}`}>
                        <span className="block font-extrabold text-lg">{a.name}</span>
                        <span className={`block text-sm tabular ${on ? 'text-white/80' : 'text-muted'}`}>{a.price ? `${formatAmount(a.price)} ج.م` : 'مجاناً'}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </fieldset>
        )}
        <div className="col-span-2">
          {showNote || note ? (
            <label className="flex items-center gap-3"><span className="font-bold shrink-0">ملاحظة للمطبخ</span>
              <input autoFocus={!isDelivery} value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="مثلاً: بدون شطة، الصلصة على جنب"
                className="flex-1 p-2.5 rounded-lg border-2 border-line focus:border-brand outline-none text-lg" /></label>
          ) : (
            <button type="button" onClick={() => setShowNote(true)} className="font-bold text-lentil flex items-center gap-1"><Icon.plus />ملاحظة للمطبخ</button>
          )}
        </div>
        <div className="flex flex-col gap-4">
          {area && area.price > 0 && (
            <div className="flex justify-between text-muted -mb-3"><span>منها توصيل {area.name}</span><span className="tabular">{formatAmount(area.price)}</span></div>
          )}
          <div className="flex justify-between items-baseline">
            <span className="text-xl text-muted">الإجمالي</span>
            <span className="text-4xl font-extrabold tabular">{formatAmount(total)} ج.م</span>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xl text-muted">المبلغ المستلم من العميل</span>
            <input autoFocus={!isDelivery && !showNote} inputMode="decimal" value={received} aria-label="المبلغ المستلم"
              onFocus={(e) => e.target.select()}
              onChange={(e) => { setFresh(false); setReceived(e.target.value.replace(/[^\d.]/g, '').slice(0, 9)) }}
              className="text-center text-6xl font-extrabold py-3 rounded-xl border-2 border-line focus:border-brand outline-none tabular" />
          </label>
          <div className="grid grid-cols-4 gap-2" aria-label="مبالغ سريعة">
            <Button type="button" variant="ghost" size="lg" onClick={() => setAmount(total)}
              className={receivedP === total ? '!border-brand' : ''}>بالضبط</Button>
            {quick.map((v) => (
              <Button key={v} type="button" variant="ghost" size="lg" onClick={() => setAmount(v)}
                className={`tabular ${receivedP === v ? '!border-brand' : ''}`}>{formatAmount(v)}</Button>
            ))}
          </div>
          <div className={`rounded-xl p-4 flex justify-between items-baseline ${change === null ? 'bg-danger-soft text-danger' : 'bg-ok-soft text-ok'}`} aria-live="polite">
            <span className="text-2xl font-bold">{change === null ? 'المبلغ أقل من الإجمالي' : 'الباقي للعميل'}</span>
            {change !== null && <span className="text-5xl font-extrabold tabular">{formatAmount(change)}</span>}
          </div>
          {!deliveryOk && <p className="text-danger font-bold -mb-2">لإكمال طلب التوصيل: {missing.join('، ')}</p>}
          <Button type="submit" variant="ok" size="xl" disabled={busy || change === null || !deliveryOk}>
            {busy ? 'جاري الحفظ والطباعة…' : change ? `تأكيد · الباقي ${formatAmount(change)}` : 'تأكيد وطباعة'}
          </Button>
        </div>
        <Keypad onKey={press} showDot />
      </form>
    </Modal>
  )
}

/** Stays on screen after paying so the cashier can read the change while counting it out. */
function PaidView({ done, onNext }: { done: Done; onNext: () => void }) {
  const nextRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { nextRef.current?.focus() }, [])
  const o = done.order

  return (
    <Modal title={`تم حفظ الطلب #${o.dailyNo}`} onClose={onNext} width="max-w-xl">
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="w-16 h-16 rounded-full bg-ok text-white grid place-items-center"><Icon.check className="w-9 h-9" /></div>
        {o.change > 0 ? (
          <div>
            <div className="text-2xl font-bold text-muted">الباقي للعميل</div>
            <div className="text-8xl font-extrabold tabular text-ok leading-tight">{formatAmount(o.change)}</div>
            <div className="text-muted tabular">استلمت {formatAmount(o.received)} · الإجمالي {formatAmount(o.total)}</div>
          </div>
        ) : (
          <div className="text-3xl font-extrabold">لا يوجد باقي</div>
        )}
        <PrintStatus orderId={o.id} what="receipt" label="إيصال العميل" ok={done.printed} error={done.printError} />
        {done.kitchenPrinted !== null && <PrintStatus orderId={o.id} what="kitchen" label="تذكرة المطبخ" ok={done.kitchenPrinted} error={done.kitchenError} />}
        <Button ref={nextRef} variant="primary" size="xl" className="w-full" onClick={onNext}>طلب جديد <kbd className="!border-white/40 text-base">Enter</kbd></Button>
      </div>
    </Modal>
  )
}

function PrintStatus({ orderId, what, label, ok, error }: { orderId: number; what: 'receipt' | 'kitchen'; label: string; ok: boolean; error?: string }) {
  const [printed, setPrinted] = useState(ok)
  const [err, setErr] = useState(error)
  const [busy, setBusy] = useState(false)
  const retry = async () => {
    setBusy(true)
    try { await api.reprint(orderId, what); setPrinted(true); setErr(undefined) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className={`w-full rounded-xl px-4 py-2.5 flex items-center gap-3 font-bold ${printed ? 'bg-ok-soft text-ok' : 'bg-danger-soft text-danger'}`} role="status">
      {printed ? <Icon.print /> : <Icon.warn />}
      <span className="flex-1 text-right">{label}: {printed ? 'تمت الطباعة' : `لم تتم الطباعة${err ? ` — ${err}` : ''}`}</span>
      {!printed && <Button variant="ghost" disabled={busy} onClick={retry}>{busy ? 'جاري…' : 'إعادة'}</Button>}
    </div>
  )
}

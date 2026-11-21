import { useEffect, useMemo, useRef, useState } from 'react'
import type { Order, OrderType } from '@shared/types'
import { changeDue, formatAmount, suggestAmounts, toInputAmount, toPiasters, MAX_RECEIVED } from '@shared/pricing'
import type { KeyedLine } from '@shared/cart'
import { api } from '../api'
import { Button, Icon, Keypad, Modal, toast } from '../components/ui'

type Done = { order: Order; printed: boolean; printError?: string }

export default function PayDialog({ cart, type, total, onPaid, onClose }: {
  cart: KeyedLine[]; type: OrderType; total: number; onPaid: (o: Order) => void; onClose: () => void
}) {
  const [received, setReceived] = useState(toInputAmount(total))
  const [fresh, setFresh] = useState(true) // first key press replaces the pre-filled amount
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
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

  const pay = async () => {
    if (busy || change === null || receivedP === null) return
    setBusy(true)
    try {
      const r = await api.createOrder({ clientRef: clientRef.current, type, received: receivedP, lines: cart.map(({ key: _k, ...l }) => l) })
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
    <Modal title="الدفع نقداً" onClose={busy ? undefined : onClose} width="max-w-4xl">
      <form onSubmit={(e) => { e.preventDefault(); pay() }} className="grid grid-cols-2 gap-6">
        <div className="flex flex-col gap-4">
          <div className="flex justify-between items-baseline">
            <span className="text-xl text-muted">الإجمالي</span>
            <span className="text-4xl font-extrabold tabular">{formatAmount(total)} ج.م</span>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xl text-muted">المبلغ المستلم من العميل</span>
            <input autoFocus inputMode="decimal" value={received} aria-label="المبلغ المستلم"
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
          <Button type="submit" variant="ok" size="xl" disabled={busy || change === null}>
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
  const [printed, setPrinted] = useState(done.printed)
  const [printError, setPrintError] = useState(done.printError)
  const [printing, setPrinting] = useState(false)
  const nextRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { nextRef.current?.focus() }, [])

  const reprint = async () => {
    setPrinting(true)
    try { await api.reprint(done.order.id); setPrinted(true); setPrintError(undefined) }
    catch (e) { setPrintError((e as Error).message) } finally { setPrinting(false) }
  }
  const o = done.order

  return (
    <Modal title={`تم حفظ الطلب #${o.dailyNo}`} onClose={onNext} width="max-w-xl">
      <div className="flex flex-col items-center gap-5 text-center">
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
        <div className={`w-full rounded-xl px-4 py-3 flex items-center gap-3 text-lg font-bold ${printed ? 'bg-ok-soft text-ok' : 'bg-danger-soft text-danger'}`} role="status">
          {printed ? <Icon.print /> : <Icon.warn />}
          <span className="flex-1 text-right">{printed ? 'تمت طباعة الإيصال' : `لم تتم الطباعة${printError ? `: ${printError}` : ''}`}</span>
          {!printed && <Button variant="ghost" disabled={printing} onClick={reprint}>{printing ? 'جاري…' : 'إعادة الطباعة'}</Button>}
        </div>
        <Button ref={nextRef} variant="primary" size="xl" className="w-full" onClick={onNext}>طلب جديد <kbd className="!border-white/40 text-base">Enter</kbd></Button>
      </div>
    </Modal>
  )
}

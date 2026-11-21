import { useMemo, useRef, useState } from 'react'
import type { OrderType } from '@shared/types'
import { changeDue, formatAmount, toInputAmount, toPiasters, MAX_RECEIVED } from '@shared/pricing'
import type { KeyedLine } from '@shared/cart'
import { api } from '../api'
import { Button, Keypad, Modal, toast } from '../components/ui'

export default function PayDialog({ cart, type, total, onClose, onPaid }: {
  cart: KeyedLine[]; type: OrderType; total: number; onClose: () => void; onPaid: (dailyNo: number) => void
}) {
  const [received, setReceived] = useState(toInputAmount(total))
  const [fresh, setFresh] = useState(true) // first key press replaces the pre-filled amount
  const [busy, setBusy] = useState(false)
  // one id per checkout attempt so a double click / retry never creates two orders
  const clientRef = useRef(crypto.randomUUID())

  const receivedP = toPiasters(received || '0')
  const change = receivedP === null || receivedP > MAX_RECEIVED ? null : changeDue(total, receivedP)
  const quick = useMemo(() => [...new Set([50, 100, 200, 500].map((v) => v * 100).filter((v) => v > total))].slice(0, 3), [total])

  const press = (k: string) => {
    setFresh(false)
    setReceived((r) => {
      const base = fresh ? '' : r
      if (k === '⌫') return base.slice(0, -1)
      if (k === '.') return base.includes('.') ? base : (base || '0') + '.'
      return (base + k).replace(/^0+(?=\d)/, '').slice(0, 9)
    })
  }

  const pay = async () => {
    if (busy || change === null || receivedP === null) return
    setBusy(true)
    try {
      const r = await api.createOrder({
        clientRef: clientRef.current, type, received: receivedP,
        lines: cart.map(({ key: _k, ...l }) => l)
      })
      if (!r.printed) toast.error(`تم حفظ الطلب لكن لم تتم الطباعة: ${r.printError ?? ''} — أعد الطباعة من قائمة الطلبات`)
      onPaid(r.order.dailyNo)
    } catch (e) {
      toast.error((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal title="الدفع نقداً" onClose={busy ? undefined : onClose} width="max-w-4xl">
      <form onSubmit={(e) => { e.preventDefault(); pay() }} className="grid grid-cols-2 gap-6">
        <div className="flex flex-col gap-4">
        <div className="flex justify-between items-baseline">
          <span className="text-xl text-muted">الإجمالي</span>
          <span className="text-4xl font-extrabold tabular">{formatAmount(total)} ج.م</span>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-xl text-muted">المبلغ المستلم</span>
          <input autoFocus inputMode="decimal" value={received} aria-label="المبلغ المستلم"
            onFocus={(e) => e.target.select()}
            onChange={(e) => { setFresh(false); setReceived(e.target.value.replace(/[^\d.]/g, '').slice(0, 9)) }}
            className="text-center text-5xl font-extrabold py-3 rounded-xl border-2 border-line focus:border-brand outline-none tabular" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="ghost" size="lg" onClick={() => { setReceived(toInputAmount(total)); setFresh(true) }}>بالضبط</Button>
          {quick.map((v) => (
            <Button key={v} type="button" variant="ghost" size="lg" className="tabular" onClick={() => { setReceived(toInputAmount(v)); setFresh(true) }}>{formatAmount(v)}</Button>
          ))}
        </div>
        <div className={`rounded-xl p-4 flex justify-between items-baseline ${change === null ? 'bg-danger-soft text-danger' : 'bg-ok-soft text-ok'}`} aria-live="polite">
          <span className="text-2xl font-bold">{change === null ? 'المبلغ غير كافٍ' : 'الباقي للعميل'}</span>
          {change !== null && <span className="text-5xl font-extrabold tabular">{formatAmount(change)}</span>}
        </div>
        <Button type="submit" variant="ok" size="xl" disabled={busy || change === null}>{busy ? 'جاري الحفظ والطباعة…' : 'تأكيد وطباعة'}</Button>
        </div>
        <Keypad onKey={press} showDot />
      </form>
    </Modal>
  )
}

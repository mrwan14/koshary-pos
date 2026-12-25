import { useState } from 'react'
import { formatAmount, toPiasters } from '@shared/pricing'
import { api } from '../api'
import { Button, Icon, Keypad, Modal, toast } from '../components/ui'

/** Blind close: the cashier enters what is in the drawer and never sees the expected amount. */
export default function CloseShiftDialog({ onClose, onClosed }: { onClose: () => void; onClosed: () => void }) {
  const [counted, setCounted] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const press = (k: string) => setCounted((c) => (k === '⌫' ? c.slice(0, -1) : k === '.' ? (c.includes('.') ? c : (c || '0') + '.') : (c + k).replace(/^0+(?=\d)/, '').slice(0, 9)))

  const close = async () => {
    const p = toPiasters(counted)
    if (p === null) return toast.error('اكتب النقدية الموجودة في الدرج')
    if (!window.confirm(`تأكيد: النقدية في الدرج ${formatAmount(p)} ج.م؟`)) return
    setBusy(true)
    try { await api.closeShift(p); setDone(true) } catch (e) { toast.error((e as Error).message); setBusy(false) }
  }

  if (done) {
    return (
      <Modal title="تم إغلاق الوردية">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="w-16 h-16 rounded-full bg-ok text-white grid place-items-center"><Icon.check className="w-9 h-9" /></div>
          <p className="text-xl">تم تسجيل النقدية. يراجع المدير تفاصيل الوردية من لوحة المدير.</p>
          <Button size="lg" className="w-full" onClick={onClosed}>تسجيل الخروج</Button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title="إنهاء الوردية والخروج" onClose={busy ? undefined : onClose}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); close() }}>
        <p className="text-lg text-muted">عُدّ كل النقدية الموجودة في الدرج واكتبها هنا.</p>
        <input autoFocus inputMode="decimal" value={counted} aria-label="النقدية الموجودة في الدرج" placeholder="0"
          onChange={(e) => setCounted(e.target.value.replace(/[^\d.]/g, '').slice(0, 9))}
          className="text-center text-5xl font-extrabold py-4 rounded-xl border-2 border-line focus:border-brand outline-none tabular" />
        <Keypad onKey={press} showDot />
        <Button type="submit" variant="danger" size="lg" disabled={busy || !counted}>إغلاق الوردية والخروج</Button>
      </form>
    </Modal>
  )
}

import { useState } from 'react'
import type { Shift, User } from '@shared/types'
import { formatAmount, toPiasters } from '@shared/pricing'
import { api } from '../api'
import { Button, Keypad, toast } from '../components/ui'

/**
 * Shown after login when the user has no shift of their own.
 * - no open shift: count the till to open one.
 * - someone else's shift is open: count the till to take it over (closes theirs, opens yours with the same cash).
 * Admins can go to the dashboard instead, without touching the shift.
 */
export default function OpenShift({ user, current, onOpened, onRefresh, onAdmin, onLogout }: {
  user: User; current: Shift | null; onOpened: (s: Shift) => void; onRefresh: () => void; onAdmin?: () => void; onLogout: () => void
}) {
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const takeOver = current !== null && current.userId !== user.id
  const press = (k: string) => setAmount((a) => (k === '⌫' ? a.slice(0, -1) : k === 'C' ? '' : k === '.' ? (a.includes('.') ? a : (a || '0') + '.') : (a + k).replace(/^0+(?=\d)/, '').slice(0, 9)))

  const submit = async () => {
    const p = toPiasters(amount)
    if (p === null) return toast.error('اكتب النقدية الموجودة في الدرج')
    if (takeOver && !window.confirm(`تأكيد: النقدية في الدرج ${formatAmount(p)} ج.م؟\nسيتم إغلاق وردية ${current.userName} بهذا المبلغ وفتح ورديتك.`)) return
    setBusy(true)
    try {
      const s = takeOver ? await api.handoverShift(p) : await api.openShift(p)
      toast.ok(takeOver ? 'تم استلام الوردية' : 'تم فتح الوردية')
      onOpened(s)
    } catch (e) {
      toast.error((e as Error).message)
      onRefresh() // the shift may have changed (e.g. opened elsewhere); show the right mode
    } finally { setBusy(false) }
  }

  return (
    <main className="h-full flex flex-col items-center justify-center gap-5">
      <h1 className="text-3xl font-extrabold">{takeOver ? 'استلام الوردية' : 'فتح وردية جديدة'}</h1>
      {takeOver ? (
        <div className="w-96 rounded-xl border-2 border-lentil bg-surface p-4 text-center flex flex-col gap-1">
          <p className="text-xl font-bold">وردية <b>{current.userName}</b> ما زالت مفتوحة (من {current.openedAt.slice(11, 16)})</p>
          <p className="text-muted">{user.name} — عُدّ كل النقدية في الدرج واكتبها. سيتم إغلاق ورديته بهذا المبلغ وفتح ورديتك به.</p>
        </div>
      ) : (
        <p className="text-xl text-muted">{user.name} — عُدّ النقدية الموجودة في الدرج الآن واكتبها.</p>
      )}
      <form className="w-80 flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, '').slice(0, 9))}
          placeholder="0" aria-label="النقدية الموجودة في الدرج"
          className="w-full text-center text-4xl font-bold py-4 rounded-xl border-2 border-line focus:border-brand outline-none tabular" />
        <Keypad onKey={press} showDot />
        <Button type="submit" size="lg" disabled={busy || !amount}>{takeOver ? 'استلام الوردية' : 'فتح الوردية'}</Button>
        {onAdmin && <Button type="button" variant="ghost" onClick={onAdmin} disabled={busy}>لوحة المدير (بدون وردية)</Button>}
        <Button type="button" variant="ghost" onClick={onLogout} disabled={busy}>تسجيل خروج</Button>
      </form>
    </main>
  )
}

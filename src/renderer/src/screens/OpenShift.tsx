import { useState } from 'react'
import type { Shift, User } from '@shared/types'
import { toPiasters } from '@shared/pricing'
import { api } from '../api'
import { Button, Keypad, toast } from '../components/ui'

export default function OpenShift({ user, onOpened, onLogout }: { user: User; onOpened: (s: Shift) => void; onLogout: () => void }) {
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const press = (k: string) => setAmount((a) => (k === '⌫' ? a.slice(0, -1) : k === 'C' ? '' : (a + k).replace(/^0+(?=\d)/, '').slice(0, 7)))

  const open = async () => {
    const p = toPiasters(amount || '0')
    if (p === null) return toast.error('المبلغ غير صحيح')
    setBusy(true)
    try { onOpened(await api.openShift(p)); toast.ok('تم فتح الوردية') } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <main className="h-full flex flex-col items-center justify-center gap-5">
      <h1 className="text-3xl font-extrabold">فتح وردية جديدة</h1>
      <p className="text-xl text-muted">{user.name} — كم نقدية في الدرج الآن؟</p>
      <form className="w-80 flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); open() }}>
        <input autoFocus inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 7))}
          placeholder="0" aria-label="نقدية البداية"
          className="w-full text-center text-4xl font-bold py-4 rounded-xl border-2 border-line focus:border-brand outline-none tabular" />
        <Keypad onKey={press} />
        <Button type="submit" size="lg" disabled={busy}>فتح الوردية</Button>
        <Button type="button" variant="ghost" onClick={onLogout}>تسجيل خروج</Button>
      </form>
    </main>
  )
}

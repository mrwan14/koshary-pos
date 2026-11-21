import { useState } from 'react'
import type { User } from '@shared/types'
import { api } from '../api'
import { PinEntry } from '../components/PinEntry'
import { Button, toast } from '../components/ui'

export default function ChangePin({ user, onDone, onCancel }: { user: User; onDone: (u: User) => void; onCancel: () => void }) {
  const [first, setFirst] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const step = async (pin: string) => {
    setError('')
    if (!first) {
      if (pin === '0000') return setError('اختر رقماً غير 0000')
      return setFirst(pin)
    }
    if (pin !== first) { setFirst(null); return setError('الرقمان غير متطابقين، أعد المحاولة') }
    setBusy(true)
    try { const u = await api.changePin(pin); toast.ok('تم تغيير الرقم السري'); onDone(u) }
    catch (e) { setFirst(null); setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <main className="h-full flex flex-col items-center justify-center gap-5">
      <h1 className="text-3xl font-extrabold">مرحباً {user.name}</h1>
      <p className="text-xl text-muted">{first ? 'أعد إدخال الرقم السري الجديد للتأكيد' : 'اختر رقماً سرياً جديداً من 4 أرقام'}</p>
      <PinEntry key={first ? 'confirm' : 'new'} onComplete={step} busy={busy} error={error} />
      <Button variant="ghost" onClick={onCancel}>رجوع</Button>
    </main>
  )
}

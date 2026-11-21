import { useEffect, useState } from 'react'
import type { User } from '@shared/types'
import { api } from '../api'
import { PinEntry } from '../components/PinEntry'

export default function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [shopName, setShopName] = useState('كشري')
  useEffect(() => { api.publicInfo().then((i) => setShopName(i.shopName)).catch(() => {}) }, [])

  const submit = async (pin: string) => {
    setBusy(true); setError('')
    try { onLogin(await api.login(pin)) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <main className="h-full flex flex-col items-center justify-center gap-6">
      <div className="text-6xl" aria-hidden>🍲</div>
      <h1 className="text-4xl font-extrabold">{shopName}</h1>
      <p className="text-xl text-muted">أدخل الرقم السري</p>
      <PinEntry onComplete={submit} busy={busy} error={error} />
    </main>
  )
}

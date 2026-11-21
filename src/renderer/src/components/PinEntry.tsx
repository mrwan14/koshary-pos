import { useEffect, useState } from 'react'
import { Keypad } from './ui'

/** 4-digit PIN entry with on-screen keypad + physical keyboard. Calls onComplete when 4 digits are entered. */
export function PinEntry({ onComplete, busy, error }: { onComplete: (pin: string) => void; busy?: boolean; error?: string }) {
  const [pin, setPin] = useState('')

  const press = (k: string) => {
    if (busy) return
    if (k === '⌫') return setPin((p) => p.slice(0, -1))
    if (k === 'C') return setPin('')
    if (!/^\d$/.test(k)) return
    setPin((p) => {
      const next = (p + k).slice(0, 4)
      if (next.length === 4) setTimeout(() => { onComplete(next); setPin('') }, 60)
      return next
    })
  }

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') press('⌫')
      else if (e.key === 'Escape') press('C')
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  return (
    <div className="w-80">
      <div className="flex justify-center gap-4 mb-3" dir="ltr" aria-label={`تم إدخال ${pin.length} من 4`}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`w-5 h-5 rounded-full border-2 ${i < pin.length ? 'bg-brand border-brand' : 'border-muted'}`} />
        ))}
      </div>
      <div className="h-8 text-center text-danger font-bold">{error}</div>
      <Keypad onKey={press} />
    </div>
  )
}

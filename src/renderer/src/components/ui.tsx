import { useEffect, type ReactNode } from 'react'
import { create } from 'zustand'

// ---------- toast ----------
type Toast = { id: number; kind: 'ok' | 'error' | 'info'; text: string }
export const useToasts = create<{ list: Toast[]; push: (kind: Toast['kind'], text: string) => void; drop: (id: number) => void }>((set) => ({
  list: [],
  push: (kind, text) => {
    const id = Date.now() + Math.random()
    set((s) => ({ list: [...s.list, { id, kind, text }] }))
    setTimeout(() => set((s) => ({ list: s.list.filter((t) => t.id !== id) })), kind === 'error' ? 6000 : 3000)
  },
  drop: (id) => set((s) => ({ list: s.list.filter((t) => t.id !== id) }))
}))
export const toast = {
  ok: (t: string) => useToasts.getState().push('ok', t),
  error: (t: string) => useToasts.getState().push('error', t),
  info: (t: string) => useToasts.getState().push('info', t)
}
export function Toasts() {
  const { list, drop } = useToasts()
  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 items-center" role="status" aria-live="polite">
      {list.map((t) => (
        <button key={t.id} onClick={() => drop(t.id)}
          className={`px-6 py-3 rounded-xl shadow-lg text-lg font-bold text-white ${t.kind === 'ok' ? 'bg-ok' : t.kind === 'error' ? 'bg-danger' : 'bg-ink'}`}>
          {t.text}
        </button>
      ))}
    </div>
  )
}

// ---------- modal ----------
export function Modal({ title, onClose, children, width = 'max-w-lg' }: { title: string; onClose?: () => void; children: ReactNode; width?: string }) {
  useEffect(() => {
    if (!onClose) return
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', h, true)
    return () => window.removeEventListener('keydown', h, true)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.() }}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`bg-surface rounded-2xl shadow-2xl w-full ${width} max-h-[92vh] flex flex-col`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-line">
          <h2 className="text-2xl font-extrabold">{title}</h2>
          {onClose && <button onClick={onClose} aria-label="إغلاق" className="text-3xl leading-none text-muted hover:text-ink px-2">×</button>}
        </div>
        <div className="p-6 overflow-auto">{children}</div>
      </div>
    </div>
  )
}

// ---------- buttons ----------
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'ok'; size?: 'md' | 'lg' | 'xl' }
export function Button({ variant = 'primary', size = 'md', className = '', ...p }: BtnProps) {
  const v = {
    primary: 'bg-brand text-white hover:bg-brand-dark disabled:bg-line disabled:text-muted',
    ok: 'bg-ok text-white hover:brightness-95 disabled:bg-line disabled:text-muted',
    danger: 'bg-danger text-white hover:brightness-95 disabled:bg-line disabled:text-muted',
    ghost: 'bg-surface text-ink border-2 border-line hover:border-brand disabled:text-muted'
  }[variant]
  const s = { md: 'px-4 py-2 text-base', lg: 'px-6 py-3 text-xl', xl: 'px-8 py-5 text-3xl' }[size]
  return <button {...p} className={`rounded-xl font-bold transition active:scale-[.98] ${v} ${s} ${className}`} />
}

// ---------- numeric keypad ----------
export function Keypad({ onKey, showDot = false }: { onKey: (k: string) => void; showDot?: boolean }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', showDot ? '.' : 'C', '0', '⌫']
  return (
    <div className="grid grid-cols-3 gap-2 content-center" dir="ltr">
      {keys.map((k) => (
        <button key={k} type="button" onClick={() => onKey(k)}
          className="h-16 rounded-xl bg-bg border-2 border-line text-3xl font-bold hover:border-brand active:bg-brand-soft tabular">{k}</button>
      ))}
    </div>
  )
}

export function Spinner({ label = 'جاري التحميل…' }: { label?: string }) {
  return <div className="flex items-center justify-center gap-3 text-muted text-xl p-10"><span className="w-6 h-6 border-4 border-line border-t-brand rounded-full animate-spin" />{label}</div>
}

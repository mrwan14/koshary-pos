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
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'ok'; size?: 'md' | 'lg' | 'xl'; ref?: React.Ref<HTMLButtonElement> }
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

// ---------- switch ----------
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={`relative w-14 h-8 rounded-full transition shrink-0 disabled:opacity-40 ${checked ? 'bg-ok' : 'bg-line'}`}>
      <span className={`absolute top-1 w-6 h-6 rounded-full bg-white shadow transition-all ${checked ? 'right-1' : 'right-7'}`} />
    </button>
  )
}

// ---------- icons (stroke, inherit color) ----------
const I = (d: React.ReactNode) => ({ className = 'w-5 h-5' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>{d}</svg>
)
export const Icon = {
  trash: I(<><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></>),
  x: I(<path d="M18 6 6 18M6 6l12 12" />),
  check: I(<path d="m5 12 5 5L20 7" />),
  undo: I(<><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></>),
  print: I(<><path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="8" /></>),
  warn: I(<><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></>),
  menu: I(<><path d="M4 7h16M4 12h16M4 17h10" /></>),
  users: I(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6" /></>),
  store: I(<><path d="M3 9 5 3h14l2 6M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v8h14v-8" /></>),
  db: I(<><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>),
  back: I(<path d="M9 18l6-6-6-6" />),
  plus: I(<path d="M12 5v14M5 12h14" />),
  chart: I(<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />),
  clock: I(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  receipt: I(<><path d="M6 2h12v20l-3-2-3 2-3-2-3 2z" /><path d="M9 7h6M9 11h6M9 15h4" /></>),
  wallet: I(<><rect x="2" y="6" width="20" height="14" rx="2" /><path d="M2 10h20M16 15h2" /></>),
  pin: I(<><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>),
  box: I(<><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="M3 8l9 5 9-5M12 13v8" /></>)
}

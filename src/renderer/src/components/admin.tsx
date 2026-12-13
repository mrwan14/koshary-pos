import { useState, type ReactNode } from 'react'
import { formatAmount } from '@shared/pricing'
import { presetRange, type DateRange, type Preset } from '@shared/dates'

export const money = (p: number) => `${formatAmount(p)} ج.م`
const field = 'p-2 rounded-xl border-2 border-line focus:border-brand outline-none bg-surface tabular'
const PRESETS: [Preset, string][] = [['today', 'اليوم'], ['week', 'هذا الأسبوع'], ['month', 'هذا الشهر']]

/** Date range state shared by reports, shifts and expenses: presets + custom from/to. */
export function useRange(initial: Preset = 'today') {
  const [preset, setPreset] = useState<Preset | 'custom'>(initial)
  const [range, setRange] = useState<DateRange>(presetRange(initial))
  return {
    preset, range,
    pick: (p: Preset) => { setPreset(p); setRange(presetRange(p)) },
    setFrom: (from: string) => { if (from) { setPreset('custom'); setRange((r) => ({ ...r, from })) } },
    setTo: (to: string) => { if (to) { setPreset('custom'); setRange((r) => ({ ...r, to })) } }
  }
}

/** One filter row above the content: presets, custom dates, then any extra controls. */
export function RangeBar({ r, children }: { r: ReturnType<typeof useRange>; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 mb-5">
      {PRESETS.map(([p, l]) => (
        <button key={p} aria-pressed={r.preset === p} onClick={() => r.pick(p)}
          className={`px-4 py-2 rounded-xl font-bold border-2 ${r.preset === p ? 'bg-ink text-white border-ink' : 'border-line hover:border-brand bg-surface'}`}>{l}</button>
      ))}
      <span className="text-muted mr-2">من</span>
      <input type="date" value={r.range.from} max={r.range.to} aria-label="من تاريخ" className={field} onChange={(e) => r.setFrom(e.target.value)} />
      <span className="text-muted">إلى</span>
      <input type="date" value={r.range.to} min={r.range.from} aria-label="إلى تاريخ" className={field} onChange={(e) => r.setTo(e.target.value)} />
      {children}
    </div>
  )
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="inline-flex rounded-xl border-2 border-line p-0.5 bg-surface" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`px-3 py-1.5 rounded-lg font-bold ${value === v ? 'bg-ink text-white' : ''}`}>{l}</button>
      ))}
    </div>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'brand' | 'ok' | 'danger' }) {
  const t = { brand: 'border-brand bg-brand-soft', ok: 'border-ok bg-ok-soft', danger: 'border-danger bg-danger-soft' }[tone ?? 'brand']
  return (
    <div className={`rounded-2xl p-4 border-2 ${tone ? t : 'border-line bg-surface'}`}>
      <div className="text-muted font-bold">{label}</div>
      <div className="text-3xl font-extrabold tabular mt-1">{value}</div>
      {sub && <div className="text-sm text-muted tabular">{sub}</div>}
    </div>
  )
}

export function Panel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line p-5 bg-surface mb-5">
      <div className="flex items-center gap-3 mb-4"><h3 className="text-lg font-extrabold flex-1">{title}</h3>{action}</div>
      {children}
    </section>
  )
}

export function SimpleTable({ head, rows, empty = 'لا توجد بيانات' }: { head: string[]; rows: ReactNode[][]; empty?: string }) {
  if (rows.length === 0) return <p className="text-muted py-4">{empty}</p>
  return (
    <table className="w-full">
      <thead><tr className="text-muted text-right border-b border-line text-sm">{head.map((h, i) => <th key={i} className={`py-1.5 font-bold ${i ? 'text-left' : ''}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-line last:border-0">{r.map((c, j) => <td key={j} className={`py-2 tabular ${j ? 'text-left' : 'font-bold'}`}>{c}</td>)}</tr>)}</tbody>
    </table>
  )
}

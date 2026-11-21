import { useState } from 'react'

export interface Bar { key: string; label: string; value: number; tip: string }

/** Single-series vertical bar chart with hover tooltip. Bars: 4px rounded tops, 2px gaps, recessive baseline. */
export function BarChart({ data, height = 200, labelEvery = 1, ariaLabel }: { data: Bar[]; height?: number; labelEvery?: number; ariaLabel: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...data.map((d) => d.value))
  const peak = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0)
  return (
    <div className="relative pt-7" role="img" aria-label={ariaLabel} dir="ltr">
      <div className="flex items-end gap-[2px] border-b border-line" style={{ height }} onMouseLeave={() => setHover(null)}>
        {data.map((d, i) => (
          <div key={d.key} className="flex-1 h-full flex items-end relative" onMouseEnter={() => setHover(i)}>
            {/* hit target is the full column, bigger than the bar */}
            <div className={`w-full rounded-t-[4px] transition-opacity ${hover !== null && hover !== i ? 'opacity-50' : ''}`}
              style={{ height: d.value ? `${Math.max(2, (d.value / max) * 100)}%` : 0, background: 'var(--color-brand)' }} />
            {i === peak && d.value > 0 && hover === null && (
              <span className="absolute -top-6 left-1/2 -translate-x-1/2 text-xs font-bold text-ink whitespace-nowrap tabular">{d.tip.split('\n')[1] ?? ''}</span>
            )}
          </div>
        ))}
      </div>
      <div className="flex gap-[2px] mt-1">
        {data.map((d, i) => (
          <span key={d.key} className="flex-1 text-center text-[11px] text-muted tabular overflow-hidden whitespace-nowrap">{i % labelEvery === 0 ? d.label : ''}</span>
        ))}
      </div>
      {hover !== null && (
        <div className="absolute z-10 pointer-events-none bg-ink text-white rounded-lg px-3 py-2 text-sm shadow-lg whitespace-pre text-right"
          style={{ bottom: height + 8, left: `${((hover + 0.5) / data.length) * 100}%`, transform: 'translateX(-50%)' }} dir="rtl">
          {data[hover].tip}
        </div>
      )}
    </div>
  )
}

/** Ranked horizontal bars with direct labels (name, qty, revenue) — doubles as the table view. */
export function RankList({ rows, money }: { rows: { name: string; qty: number; revenue: number }[]; money: (p: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.qty))
  if (rows.length === 0) return <p className="text-muted py-4">لا توجد بيانات</p>
  return (
    <table className="w-full">
      <thead className="sr-only"><tr><th>الاسم</th><th>الكمية</th><th>المبيعات</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name} className="align-middle">
            <td className="py-1.5 pl-3 w-[38%]">
              <div className="font-bold">{r.name}</div>
              <div className="h-2 mt-1 rounded-[4px] bg-bg overflow-hidden">
                <div className="h-full rounded-[4px]" style={{ width: `${(r.qty / max) * 100}%`, background: 'var(--color-brand)' }} />
              </div>
            </td>
            <td className="text-left tabular font-bold w-[20%]">{r.qty}</td>
            <td className="text-left tabular text-muted">{money(r.revenue)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

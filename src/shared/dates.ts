const pad = (n: number) => String(n).padStart(2, '0')
export const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const isIsoDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))

export type Preset = 'today' | 'week' | 'month'
export interface DateRange { from: string; to: string }

/** Week starts on Saturday (Egypt). */
export function presetRange(p: Preset, now = new Date()): DateRange {
  const to = localDate(now)
  if (p === 'today') return { from: to, to }
  if (p === 'month') return { from: `${to.slice(0, 8)}01`, to }
  const back = (now.getDay() + 1) % 7 // Sat=6 -> 0, Sun=0 -> 1, ... Fri=5 -> 6
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back)
  return { from: localDate(start), to }
}

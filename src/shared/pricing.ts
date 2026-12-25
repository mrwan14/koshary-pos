/** All money values are integer piasters (1 EGP = 100). */
export type Piasters = number

export interface CartAddon { id: number; name: string; price: Piasters }

/** koshary = a dish of one size; item = other menu item; addon = an add-on sold on its own */
export type LineKind = 'koshary' | 'item' | 'addon'

export interface CartLine {
  kind: LineKind
  /** size id for koshary, item id for items, add-on id for standalone add-ons */
  refId: number
  name: string
  unitPrice: Piasters
  addons: CartAddon[]
  qty: number
}

export interface Rates { taxPct: number; servicePct: number }
export interface Totals { subtotal: Piasters; service: Piasters; tax: Piasters; deliveryFee: Piasters; total: Piasters }
export type OrderKind = 'dine_in' | 'takeaway' | 'delivery'
export interface PricingOptions { type: OrderKind; deliveryFee: Piasters }

export const MAX_QTY = 99
export const MAX_RECEIVED: Piasters = 100_000 * 100

export function lineUnit(line: CartLine): Piasters {
  return line.unitPrice + line.addons.reduce((s, a) => s + a.price, 0)
}

export function lineTotal(line: CartLine): Piasters {
  return lineUnit(line) * line.qty
}

/**
 * Service applies to dine-in only; tax applies to items (+service); the delivery fee is added
 * last, untaxed, and only when there is something to deliver.
 */
export function computeTotals(lines: CartLine[], rates: Rates, opts: PricingOptions = { type: 'dine_in', deliveryFee: 0 }): Totals {
  const subtotal = lines.reduce((s, l) => s + lineTotal(l), 0)
  const service = opts.type === 'dine_in' ? Math.round((subtotal * rates.servicePct) / 100) : 0
  const tax = Math.round(((subtotal + service) * rates.taxPct) / 100)
  const deliveryFee = opts.type === 'delivery' && subtotal > 0 ? opts.deliveryFee : 0
  return { subtotal, service, tax, deliveryFee, total: subtotal + service + tax + deliveryFee }
}

const NOTES = [10, 50, 100, 200, 500].map((n) => n * 100)

/** Up to 3 amounts a customer is likely to hand over (next round notes above the total). */
export function suggestAmounts(total: Piasters): Piasters[] {
  const base = Math.max(total, 1)
  const set = new Set(NOTES.map((n) => Math.ceil(base / n) * n).filter((v) => v > total))
  return [...set].sort((a, b) => a - b).slice(0, 3)
}

/** Returns change in piasters, or null when the received amount does not cover the total. */
export function changeDue(total: Piasters, received: Piasters): Piasters | null {
  return received >= total ? received - total : null
}

export function toPiasters(v: string | number): Piasters | null {
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').trim())
  if (!Number.isFinite(n) || n < 0 || (typeof v === 'string' && v.trim() === '')) return null
  return Math.round(n * 100)
}

export function formatAmount(p: Piasters): string {
  const whole = p % 100 === 0
  return (p / 100).toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })
}

/** Plain amount for editable inputs: no thousands separators, "12.5" style. */
export function toInputAmount(p: Piasters): string {
  const s = (p / 100).toFixed(2)
  return s.endsWith('.00') ? s.slice(0, -3) : s
}

export function formatEGP(p: Piasters): string {
  return `${formatAmount(p)} ج.م`
}

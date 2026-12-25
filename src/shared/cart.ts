import { MAX_QTY, type CartAddon, type CartLine } from './pricing'

export interface KeyedLine extends CartLine { key: string }
export interface CartState { lines: KeyedLine[]; selected: string | null }

let seq = 0
const newKey = () => `l${Date.now().toString(36)}${(seq++).toString(36)}`

export function addLine(s: CartState, p: Pick<CartLine, 'kind' | 'refId' | 'name' | 'unitPrice'>): CartState {
  // same item, or same koshary size with no add-ons yet -> bump quantity instead of a new line
  const existing = s.lines.find((l) => l.kind === p.kind && l.refId === p.refId && l.addons.length === 0)
  if (existing) return setQty({ ...s, selected: existing.key }, existing.key, existing.qty + 1)
  const line: KeyedLine = { ...p, addons: [], qty: 1, key: newKey() }
  return { lines: [...s.lines, line], selected: line.key }
}

export function toggleAddon(s: CartState, a: CartAddon): CartState {
  const target = s.lines.find((l) => l.key === s.selected)
  if (!target || target.kind !== 'koshary') return s
  const has = target.addons.some((x) => x.id === a.id)
  const addons = has ? target.addons.filter((x) => x.id !== a.id) : [...target.addons, a]
  return { ...s, lines: s.lines.map((l) => (l.key === target.key ? { ...l, addons } : l)) }
}

/**
 * Add-on button: with a koshary dish selected it toggles the add-on on that dish; otherwise the
 * add-on is sold on its own as a separate line (tapping again bumps that line's qty).
 */
export function tapAddon(s: CartState, a: CartAddon): CartState {
  const target = s.lines.find((l) => l.key === s.selected)
  if (target?.kind === 'koshary') return toggleAddon(s, a)
  return addLine(s, { kind: 'addon', refId: a.id, name: a.name, unitPrice: a.price })
}

export function setQty(s: CartState, key: string, qty: number): CartState {
  const q = Math.min(MAX_QTY, Math.max(1, Math.floor(qty) || 1))
  return { ...s, lines: s.lines.map((l) => (l.key === key ? { ...l, qty: q } : l)) }
}

export function removeLine(s: CartState, key: string): CartState {
  const lines = s.lines.filter((l) => l.key !== key)
  const selected = s.selected === key ? (lines.at(-1)?.key ?? null) : s.selected
  return { lines, selected }
}

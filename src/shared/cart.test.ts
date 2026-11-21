import { describe, it, expect } from 'vitest'
import { addLine, toggleAddon, setQty, removeLine, type CartState } from './cart'

const empty: CartState = { lines: [], selected: null }
const large = { kind: 'koshary' as const, refId: 3, name: 'كبير', unitPrice: 4500 }
const onions = { id: 1, name: 'بصل', price: 1000 }

describe('cart', () => {
  it('adding a size creates a selected line with qty 1', () => {
    const s = addLine(empty, large)
    expect(s.lines).toHaveLength(1)
    expect(s.lines[0].qty).toBe(1)
    expect(s.selected).toBe(s.lines[0].key)
  })
  it('toggles add-ons on the selected line', () => {
    let s = addLine(empty, large)
    s = toggleAddon(s, onions)
    expect(s.lines[0].addons).toEqual([onions])
    s = toggleAddon(s, onions)
    expect(s.lines[0].addons).toEqual([])
  })
  it('add-on toggle with no selected koshary line does nothing', () => {
    expect(toggleAddon(empty, onions)).toEqual(empty)
    const s = addLine(empty, { kind: 'item', refId: 1, name: 'بيبسي', unitPrice: 1500 })
    expect(toggleAddon(s, onions).lines[0].addons).toEqual([])
  })
  it('re-adding a simple item increments qty instead of a new line', () => {
    const pepsi = { kind: 'item' as const, refId: 1, name: 'بيبسي', unitPrice: 1500 }
    const s = addLine(addLine(empty, pepsi), pepsi)
    expect(s.lines).toHaveLength(1)
    expect(s.lines[0].qty).toBe(2)
  })
  it('tapping the same size again adds to the plain line instead of a new line', () => {
    const s = addLine(addLine(empty, large), large)
    expect(s.lines).toHaveLength(1)
    expect(s.lines[0].qty).toBe(2)
  })
  it('a line that already has add-ons is not merged; a new plain line is created', () => {
    let s = toggleAddon(addLine(empty, large), onions)
    s = addLine(s, large)
    expect(s.lines).toHaveLength(2)
    expect(s.lines[1].addons).toEqual([])
    expect(s.selected).toBe(s.lines[1].key)
    // and the plain one merges again
    s = addLine(s, large)
    expect(s.lines).toHaveLength(2)
    expect(s.lines[1].qty).toBe(2)
  })
  it('qty is clamped to 1..99 and remove re-selects the last line', () => {
    const medium = { kind: 'koshary' as const, refId: 2, name: 'وسط', unitPrice: 3500 }
    let s = addLine(addLine(empty, large), medium)
    const [a, b] = s.lines
    s = setQty(s, a.key, 0)
    expect(s.lines[0].qty).toBe(1)
    s = setQty(s, a.key, 500)
    expect(s.lines[0].qty).toBe(99)
    s = removeLine(s, b.key)
    expect(s.lines).toHaveLength(1)
    expect(s.selected).toBe(a.key)
  })
})

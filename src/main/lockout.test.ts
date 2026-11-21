import { describe, it, expect } from 'vitest'
import { Lockout } from './lockout'

describe('Lockout (AC8)', () => {
  it('blocks for 30s after 5 failures, then allows again', () => {
    let t = 0
    const l = new Lockout(5, 30_000, () => t)
    for (let i = 0; i < 4; i++) l.fail()
    expect(l.remainingMs()).toBe(0)
    l.fail()
    expect(l.remainingMs()).toBe(30_000)
    t = 29_999
    expect(l.remainingMs()).toBe(1)
    t = 30_000
    expect(l.remainingMs()).toBe(0)
    l.fail()
    expect(l.remainingMs()).toBe(0) // counter was reset after the lock ended
  })
  it('success resets the counter', () => {
    const l = new Lockout(2, 1000, () => 0)
    l.fail(); l.success(); l.fail()
    expect(l.remainingMs()).toBe(0)
  })
})

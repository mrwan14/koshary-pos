export class Lockout {
  private failures = 0
  private lockedUntil = 0
  constructor(private max = 5, private durationMs = 30_000, private now: () => number = Date.now) {}

  remainingMs(): number {
    const left = this.lockedUntil - this.now()
    if (left > 0) return left
    if (this.lockedUntil) { this.lockedUntil = 0; this.failures = 0 }
    return 0
  }
  fail() {
    if (this.remainingMs() > 0) return
    if (++this.failures >= this.max) this.lockedUntil = this.now() + this.durationMs
  }
  success() { this.failures = 0; this.lockedUntil = 0 }
}

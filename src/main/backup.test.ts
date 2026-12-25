import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, readdirSync, writeFileSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { openDb, SCHEMA_VERSION } from './db/schema'
import { Repo } from './db/repo'
import { backupNow, listBackups, listResetBackups, validateBackupFile, needsDailyBackup, BACKUP_KEEP } from './backup'

let dir: string
let repo: Repo
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'koshary-bk-'))
  repo = new Repo(openDb(new DatabaseSync(':memory:')))
})

describe('backup', () => {
  it('writes a valid, restorable copy with a dated name', () => {
    repo.createItem({ name: 'بيبسي', price: 1500 })
    const p = backupNow(repo.db, dir, new Date('2026-11-21T13:05:09'))
    expect(p.endsWith('koshary-2026-11-21_130509.db')).toBe(true)
    expect(validateBackupFile(p)).toBe(true)
    const copy = new Repo(new DatabaseSync(p))
    expect(copy.listItems().map((i) => i.name)).toEqual(['بيبسي'])
    copy.db.close()
  })

  it('creates the folder if missing and never overwrites in the same second', () => {
    const sub = join(dir, 'a', 'b')
    const now = new Date('2026-11-21T13:05:09')
    const a = backupNow(repo.db, sub, now)
    const b = backupNow(repo.db, sub, now)
    expect(a).not.toBe(b)
    expect(listBackups(sub)).toHaveLength(2)
  })

  it(`keeps only the newest ${BACKUP_KEEP} backups and ignores other files`, () => {
    writeFileSync(join(dir, 'notes.txt'), 'keep me')
    for (let i = 0; i < BACKUP_KEEP + 3; i++) {
      const p = backupNow(repo.db, dir, new Date(2026, 0, 1 + i, 10, 0, 0))
      utimesSync(p, new Date(2026, 0, 1 + i), new Date(2026, 0, 1 + i))
    }
    const list = listBackups(dir)
    expect(list).toHaveLength(BACKUP_KEEP)
    expect(list[0].name).toBe('koshary-2026-02-02_100000.db') // newest first
    expect(readdirSync(dir)).toContain('notes.txt')
  })

  it('rejects files that are not a Koshary database', () => {
    const junk = join(dir, 'junk.db')
    writeFileSync(junk, 'not sqlite at all')
    expect(validateBackupFile(junk)).toBe(false)
    const other = join(dir, 'other.db')
    const db = new DatabaseSync(other); db.exec('CREATE TABLE x (a)'); db.close()
    expect(validateBackupFile(other)).toBe(false)
    expect(validateBackupFile(join(dir, 'missing.db'))).toBe(false)
  })

  it('needsDailyBackup only when the last backup was not today', () => {
    const now = new Date('2026-11-21T09:00:00')
    expect(needsDailyBackup('', now)).toBe(true)
    expect(needsDailyBackup('2026-11-20', now)).toBe(true)
    expect(needsDailyBackup('2026-11-21', now)).toBe(false)
  })
})

describe('backup version guard', () => {
  it('rejects a backup from a newer app version', () => {
    const p = backupNow(repo.db, dir)
    expect(validateBackupFile(p, SCHEMA_VERSION())).toBe(true)
    expect(validateBackupFile(p, SCHEMA_VERSION() - 1)).toBe(false)
  })
})

describe('restoreInto', () => {
  it('replaces the live database with the backup contents', async () => {
    const { restoreInto } = await import('./backup')
    const livePath = join(dir, 'live.db')
    const live = new Repo(openDb(new DatabaseSync(livePath)))
    live.createItem({ name: 'قديم', price: 100 })
    const src = new Repo(openDb(new DatabaseSync(':memory:')))
    src.createItem({ name: 'من النسخة', price: 200 })
    const bk = backupNow(src.db, join(dir, 'bk'))

    restoreInto(bk, livePath, SCHEMA_VERSION(), () => live.db.close())
    const after = new Repo(new DatabaseSync(livePath))
    expect(after.listItems().map((i) => i.name)).toEqual(['من النسخة'])
    after.db.close()
    expect(readdirSync(dir).some((n) => n.endsWith('.restore'))).toBe(false)
  })

  it('leaves the live database untouched and open when the backup is invalid', async () => {
    const { restoreInto } = await import('./backup')
    const livePath = join(dir, 'live.db')
    const live = new Repo(openDb(new DatabaseSync(livePath)))
    live.createItem({ name: 'قديم', price: 100 })
    const junk = join(dir, 'junk.db'); writeFileSync(junk, 'nope')
    let closed = false
    expect(() => restoreInto(junk, livePath, SCHEMA_VERSION(), () => { closed = true })).toThrow()
    expect(closed).toBe(false)
    expect(live.listItems().map((i) => i.name)).toEqual(['قديم'])
  })
})

describe('safety backup before restore', () => {
  it('a before-reset backup is never pruned and still restores', () => {
    const kept = backupNow(repo.db, dir, new Date(2026, 0, 1, 9), BACKUP_KEEP, 'before-reset')
    expect(kept.endsWith('koshary-before-reset-2026-01-01_090000.db')).toBe(true)
    for (let i = 0; i < BACKUP_KEEP + 3; i++) backupNow(repo.db, dir, new Date(2026, 0, 2 + i, 10))
    expect(readdirSync(dir)).toContain('koshary-before-reset-2026-01-01_090000.db')
    expect(listBackups(dir)).toHaveLength(BACKUP_KEEP)
    expect(validateBackupFile(kept, SCHEMA_VERSION())).toBe(true)
  })

  it('before-reset backups are listed on their own, newest first, with their date', () => {
    backupNow(repo.db, dir, new Date(2026, 0, 5, 10))
    backupNow(repo.db, dir, new Date(2026, 0, 1, 9), BACKUP_KEEP, 'before-reset')
    backupNow(repo.db, dir, new Date(2026, 0, 3, 9), BACKUP_KEEP, 'before-reset')
    expect(listResetBackups(dir).map((b) => [b.name, b.date])).toEqual([
      ['koshary-before-reset-2026-01-03_090000.db', '2026-01-03'],
      ['koshary-before-reset-2026-01-01_090000.db', '2026-01-01']
    ])
    expect(listBackups(dir).map((b) => b.name)).toEqual(['koshary-2026-01-05_100000.db'])
    expect(listResetBackups(join(dir, 'missing'))).toEqual([])
  })

  it('keep=Infinity never prunes (the chosen oldest backup survives)', () => {
    for (let i = 0; i < BACKUP_KEEP; i++) backupNow(repo.db, dir, new Date(2026, 0, 1 + i, 10))
    const oldest = listBackups(dir).at(-1)!.name
    backupNow(repo.db, dir, new Date(2026, 5, 1), Infinity)
    expect(listBackups(dir).map((b) => b.name)).toContain(oldest)
  })
})

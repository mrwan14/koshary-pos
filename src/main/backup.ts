import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { localDate } from '../shared/dates'

export const BACKUP_KEEP = 30
const NAME = /^koshary-\d{4}-\d{2}-\d{2}_\d{6}(_\d+)?\.db$/

export interface BackupInfo { name: string; path: string; size: number; date: string }

const pad = (n: number) => String(n).padStart(2, '0')
const stamp = (d: Date) => `${localDate(d)}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`

const RESET_NAME = /^koshary-before-reset-(\d{4}-\d{2}-\d{2})_\d{6}(_\d+)?\.db$/

function list(dir: string, pattern: RegExp): BackupInfo[] {
  if (!dir || !existsSync(dir)) return []
  return readdirSync(dir)
    .filter((n) => pattern.test(n))
    .sort()
    .reverse()
    .map((name) => {
      const path = join(dir, name)
      return { name, path, size: statSync(path).size, date: /\d{4}-\d{2}-\d{2}/.exec(name)![0] }
    })
}

/** The daily rotation, newest first. Only these are pruned. */
export const listBackups = (dir: string): BackupInfo[] => list(dir, NAME)

/** Copies taken before «clear test data», newest first. Never pruned. */
export const listResetBackups = (dir: string): BackupInfo[] => list(dir, RESET_NAME)

/**
 * Writes a consistent copy of the live database (VACUUM INTO) and prunes old backups.
 * A `tag` (e.g. 'before-reset') gives the file a name outside the rotation, so it is never pruned.
 */
export function backupNow(db: DatabaseSync, dir: string, now = new Date(), keep = BACKUP_KEEP, tag?: 'before-reset'): string {
  mkdirSync(dir, { recursive: true })
  const base = tag ? `koshary-${tag}-${stamp(now)}` : `koshary-${stamp(now)}`
  let path = join(dir, `${base}.db`)
  for (let i = 2; existsSync(path); i++) path = join(dir, `${base}_${i}.db`)
  db.prepare('VACUUM INTO ?').run(path)
  for (const old of listBackups(dir).slice(keep)) {
    try { unlinkSync(old.path) } catch { /* in use or already gone */ }
  }
  return path
}

/** True only for a readable SQLite file that has the Koshary schema and passes an integrity check. */
export function validateBackupFile(path: string, maxVersion = Infinity): boolean {
  if (!existsSync(path)) return false
  let db: DatabaseSync | null = null
  try {
    db = new DatabaseSync(path, { readOnly: true })
    const { user_version: v } = db.prepare('PRAGMA user_version').get() as { user_version: number }
    if (v < 1 || v > maxVersion) return false
    const tables = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name))
    if (!['users', 'orders', 'order_lines', 'sizes', 'settings'].every((t) => tables.has(t))) return false
    const { integrity_check: ok } = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }
    return ok === 'ok'
  } catch {
    return false
  } finally {
    db?.close()
  }
}

export const needsDailyBackup = (lastBackupDate: string, now = new Date()) => lastBackupDate !== localDate(now)

/**
 * Replaces the live database file with a backup. The copy is staged and validated
 * before the live DB is closed, so a bad or partial copy never replaces good data.
 */
export function restoreInto(backupFile: string, dbPath: string, maxVersion: number, closeLiveDb: () => void): void {
  if (!validateBackupFile(backupFile, maxVersion)) throw new Error('invalid backup')
  const staged = dbPath + '.restore'
  copyFileSync(backupFile, staged)
  if (!validateBackupFile(staged, maxVersion)) { rmSync(staged, { force: true }); throw new Error('staged copy invalid') }
  closeLiveDb()
  for (const ext of ['-wal', '-shm']) rmSync(dbPath + ext, { force: true })
  renameSync(staged, dbPath)
}

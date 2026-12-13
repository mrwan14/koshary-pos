import { describe, it, expect } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { openDb, SCHEMA_VERSION } from './schema'

/** Builds a database exactly as v0.3 left it (schema v1) with real rows, then upgrades it. */
function v03Database() {
  const db = new DatabaseSync(':memory:')
  openDb(db, 1)
  db.exec(`
    INSERT INTO shifts (id, user_id, opened_at, opening_cash) VALUES (1, 1, '2026-11-21 08:00:00', 50000);
    INSERT INTO orders (id, client_ref, daily_no, business_date, created_at, hour, type, subtotal, service, tax, total, received, change, status, user_id, shift_id)
      VALUES (1, 'a', 1, '2026-11-21', '2026-11-21 13:00:00', 13, 'dine_in', 9000, 0, 0, 9000, 10000, 1000, 'paid', 1, 1),
             (2, 'b', 2, '2026-11-21', '2026-11-21 14:00:00', 14, 'takeaway', 4500, 0, 0, 4500, 5000, 500, 'cancelled', 1, 1);
    INSERT INTO order_lines (id, order_id, kind, ref_id, name, unit_price, qty, line_total) VALUES (1, 1, 'koshary', 3, 'كبير', 4500, 2, 9000);
    INSERT INTO order_line_addons (line_id, addon_id, name, price) VALUES (1, 3, 'بصل مقرمش', 0);
    INSERT INTO settings (key, value) VALUES ('shopName', '"كشري التحرير"');
  `)
  return db
}

describe('migration v1 -> v2 (AC7)', () => {
  it('keeps every order, line, add-on, shift and setting', () => {
    const db = v03Database()
    openDb(db)
    expect((db.prepare('PRAGMA user_version').get() as any).user_version).toBe(SCHEMA_VERSION())
    const orders = db.prepare('SELECT id, type, total, status, delivery_fee, note FROM orders ORDER BY id').all()
    expect(orders).toEqual([
      { id: 1, type: 'dine_in', total: 9000, status: 'paid', delivery_fee: 0, note: null },
      { id: 2, type: 'takeaway', total: 4500, status: 'cancelled', delivery_fee: 0, note: null }
    ])
    expect((db.prepare('SELECT COUNT(*) n FROM order_lines WHERE order_id = 1').get() as any).n).toBe(1)
    expect((db.prepare('SELECT COUNT(*) n FROM order_line_addons').get() as any).n).toBe(1)
    expect((db.prepare("SELECT value FROM settings WHERE key = 'shopName'").get() as any).value).toBe('"كشري التحرير"')
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    expect((db.prepare('PRAGMA foreign_keys').get() as any).foreign_keys).toBe(1)
  })

  it('allows delivery orders after the upgrade and still rejects unknown types', () => {
    const db = v03Database()
    openDb(db)
    const ins = (id: number, type: string) => db.prepare(`INSERT INTO orders (id, client_ref, daily_no, business_date, created_at, hour, type, subtotal, service, tax, total, received, change, user_id, shift_id)
      VALUES (?, ?, ?, '2026-11-22', '2026-11-22 10:00:00', 10, ?, 100, 0, 0, 100, 100, 0, 1, 1)`).run(id, 'r' + id, id, type)
    expect(() => ins(10, 'delivery')).not.toThrow()
    expect(() => ins(11, 'drive_thru')).toThrow()
  })

  it('seeds expense categories and stock items once', () => {
    const db = v03Database()
    openDb(db); openDb(db)
    expect((db.prepare('SELECT COUNT(*) n FROM expense_categories').get() as any).n).toBe(7)
    expect((db.prepare('SELECT COUNT(*) n FROM stock_items').get() as any).n).toBe(10)
  })

  it('a fresh install lands on the latest version with everything seeded', () => {
    const db = openDb(new DatabaseSync(':memory:'))
    expect((db.prepare('SELECT COUNT(*) n FROM sizes').get() as any).n).toBe(4)
    expect((db.prepare('SELECT COUNT(*) n FROM expense_categories').get() as any).n).toBe(7)
  })
})

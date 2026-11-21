import type { DatabaseSync } from 'node:sqlite'
import { hashPin } from './pin'

const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    pin_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin','cashier')),
    active INTEGER NOT NULL DEFAULT 1,
    must_change_pin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE sizes (id INTEGER PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE addons (id INTEGER PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE shifts (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    opened_at TEXT NOT NULL,
    opening_cash INTEGER NOT NULL,
    closed_at TEXT,
    closed_by INTEGER REFERENCES users(id),
    counted_cash INTEGER
  );
  CREATE TABLE orders (
    id INTEGER PRIMARY KEY,
    client_ref TEXT NOT NULL UNIQUE,
    daily_no INTEGER NOT NULL,
    business_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    hour INTEGER NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('dine_in','takeaway')),
    subtotal INTEGER NOT NULL,
    service INTEGER NOT NULL,
    tax INTEGER NOT NULL,
    total INTEGER NOT NULL,
    received INTEGER NOT NULL,
    change INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid','cancelled')),
    user_id INTEGER NOT NULL REFERENCES users(id),
    shift_id INTEGER NOT NULL REFERENCES shifts(id),
    cancelled_at TEXT,
    cancelled_by INTEGER REFERENCES users(id),
    cancel_reason TEXT,
    UNIQUE (business_date, daily_no)
  );
  CREATE INDEX idx_orders_date ON orders(business_date);
  CREATE INDEX idx_orders_shift ON orders(shift_id);
  CREATE TABLE order_lines (
    id INTEGER PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id),
    kind TEXT NOT NULL CHECK (kind IN ('koshary','item')),
    ref_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    unit_price INTEGER NOT NULL,
    qty INTEGER NOT NULL,
    line_total INTEGER NOT NULL
  );
  CREATE INDEX idx_lines_order ON order_lines(order_id);
  CREATE TABLE order_line_addons (
    id INTEGER PRIMARY KEY,
    line_id INTEGER NOT NULL REFERENCES order_lines(id),
    addon_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    price INTEGER NOT NULL
  );
  CREATE INDEX idx_line_addons_line ON order_line_addons(line_id);
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE audit_log (id INTEGER PRIMARY KEY, at TEXT NOT NULL DEFAULT (datetime('now')), user_id INTEGER, action TEXT NOT NULL, details TEXT);
  `
]

export const SCHEMA_VERSION = () => MIGRATIONS.length

function seed(db: DatabaseSync) {
  const sizes: [string, number][] = [['صغير', 2500], ['وسط', 3500], ['كبير', 4500], ['عائلي', 9000]]
  const s = db.prepare('INSERT INTO sizes (name, price, sort) VALUES (?, ?, ?)')
  sizes.forEach(([n, p], i) => s.run(n, p, i))
  const addons: [string, number][] = [['صلصة زيادة', 500], ['دقة زيادة', 500], ['بصل مقرمش', 1000], ['حمص زيادة', 500], ['شطة', 300]]
  const a = db.prepare('INSERT INTO addons (name, price, sort) VALUES (?, ?, ?)')
  addons.forEach(([n, p], i) => a.run(n, p, i))
  db.prepare("INSERT INTO users (name, pin_hash, role, must_change_pin) VALUES ('المدير', ?, 'admin', 1)").run(hashPin('0000'))
}

export function openDb(db: DatabaseSync): DatabaseSync {
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;')
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number }
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN')
    try {
      db.exec(MIGRATIONS[v])
      if (v === 0) seed(db)
      db.exec(`PRAGMA user_version = ${v + 1}`)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  return db
}

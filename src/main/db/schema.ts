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
  `,
  `
  CREATE TABLE orders_v2 (
    id INTEGER PRIMARY KEY,
    client_ref TEXT NOT NULL UNIQUE,
    daily_no INTEGER NOT NULL,
    business_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    hour INTEGER NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('dine_in','takeaway','delivery')),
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
    delivery_fee INTEGER NOT NULL DEFAULT 0,
    customer_name TEXT,
    customer_phone TEXT,
    customer_address TEXT,
    note TEXT,
    UNIQUE (business_date, daily_no)
  );
  INSERT INTO orders_v2 (id, client_ref, daily_no, business_date, created_at, hour, type, subtotal, service, tax, total, received, change, status, user_id, shift_id, cancelled_at, cancelled_by, cancel_reason)
    SELECT id, client_ref, daily_no, business_date, created_at, hour, type, subtotal, service, tax, total, received, change, status, user_id, shift_id, cancelled_at, cancelled_by, cancel_reason FROM orders;
  DROP TABLE orders;
  ALTER TABLE orders_v2 RENAME TO orders;
  CREATE INDEX idx_orders_date ON orders(business_date);
  CREATE INDEX idx_orders_shift ON orders(shift_id);
  CREATE INDEX idx_orders_user_date ON orders(user_id, business_date);

  CREATE TABLE expense_categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE stock_items (id INTEGER PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL, min_qty REAL NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE expenses (
    id INTEGER PRIMARY KEY,
    business_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    category_id INTEGER NOT NULL REFERENCES expense_categories(id),
    amount INTEGER NOT NULL CHECK (amount > 0),
    note TEXT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    shift_id INTEGER REFERENCES shifts(id),
    from_drawer INTEGER NOT NULL DEFAULT 0,
    stock_move_id INTEGER,
    deleted_at TEXT,
    deleted_by INTEGER REFERENCES users(id)
  );
  CREATE INDEX idx_expenses_date ON expenses(business_date);
  CREATE INDEX idx_expenses_shift ON expenses(shift_id);
  CREATE TABLE stock_moves (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES stock_items(id),
    kind TEXT NOT NULL CHECK (kind IN ('in','out')),
    qty REAL NOT NULL CHECK (qty > 0),
    cost INTEGER,
    note TEXT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    shift_id INTEGER REFERENCES shifts(id),
    created_at TEXT NOT NULL,
    business_date TEXT NOT NULL,
    expense_id INTEGER REFERENCES expenses(id)
  );
  CREATE INDEX idx_stock_moves_item ON stock_moves(item_id);
  `,
  // v0.4.2: delivery areas, each with its own fee. Orders keep a copy of the area's name; both
  // columns are nullable so older orders and non-delivery orders stay as they are.
  `
  CREATE TABLE delivery_areas (id INTEGER PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
  ALTER TABLE orders ADD COLUMN delivery_area_id INTEGER REFERENCES delivery_areas(id);
  ALTER TABLE orders ADD COLUMN delivery_area_name TEXT;
  `,
  // add-ons can be sold on their own: order_lines.kind gains 'addon'. SQLite cannot alter a CHECK,
  // so the table is rebuilt with the same ids (order_line_addons.line_id keeps pointing at them).
  `
  CREATE TABLE order_lines_v2 (
    id INTEGER PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id),
    kind TEXT NOT NULL CHECK (kind IN ('koshary','item','addon')),
    ref_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    unit_price INTEGER NOT NULL,
    qty INTEGER NOT NULL,
    line_total INTEGER NOT NULL
  );
  INSERT INTO order_lines_v2 (id, order_id, kind, ref_id, name, unit_price, qty, line_total)
    SELECT id, order_id, kind, ref_id, name, unit_price, qty, line_total FROM order_lines;
  DROP TABLE order_lines;
  ALTER TABLE order_lines_v2 RENAME TO order_lines;
  CREATE INDEX idx_lines_order ON order_lines(order_id);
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

function seedV2(db: DatabaseSync) {
  const c = db.prepare('INSERT INTO expense_categories (name, sort) VALUES (?, ?)')
  ;['إيجار', 'مرتبات', 'أنابيب غاز', 'كهرباء ومياه', 'خامات', 'صيانة', 'أخرى'].forEach((n, i) => c.run(n, i))
  const it = db.prepare('INSERT INTO stock_items (name, unit, sort) VALUES (?, ?, ?)')
  const items: [string, string][] = [['رز', 'كجم'], ['عدس', 'كجم'], ['مكرونة', 'كجم'], ['شعرية', 'كجم'], ['حمص', 'كجم'], ['بصل', 'كجم'], ['صلصة طماطم', 'كجم'], ['زيت', 'لتر'], ['خل', 'لتر'], ['أنابيب غاز', 'أنبوبة']]
  items.forEach(([n, u], i) => it.run(n, u, i))
}

/** The old flat delivery fee becomes one area, so delivery keeps working after the upgrade. */
function seedV3(db: DatabaseSync) {
  const r = db.prepare("SELECT value FROM settings WHERE key = 'deliveryFee'").get() as { value: string } | undefined
  const fee = r ? Number(JSON.parse(r.value)) : 0
  if (Number.isInteger(fee) && fee > 0) db.prepare("INSERT INTO delivery_areas (name, price, sort) VALUES ('عام', ?, 0)").run(fee)
}

const SEEDS: Record<number, (db: DatabaseSync) => void> = { 0: seed, 1: seedV2, 2: seedV3 }

/** Opens and migrates the database. `targetVersion` exists for upgrade tests only. */
export function openDb(db: DatabaseSync, targetVersion = MIGRATIONS.length): DatabaseSync {
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;')
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number }
  // Table rebuilds need foreign keys off (SQLite's documented ALTER procedure); they are
  // checked before each commit and switched back on afterwards.
  db.exec('PRAGMA foreign_keys = OFF')
  try {
    for (let v = version; v < targetVersion; v++) {
      db.exec('BEGIN')
      try {
        db.exec(MIGRATIONS[v])
        SEEDS[v]?.(db)
        const broken = db.prepare('PRAGMA foreign_key_check').all()
        if (broken.length) throw new Error(`migration ${v + 1} broke ${broken.length} foreign keys`)
        db.exec(`PRAGMA user_version = ${v + 1}`)
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    }
  } finally {
    db.exec('PRAGMA foreign_keys = ON')
  }
  return db
}

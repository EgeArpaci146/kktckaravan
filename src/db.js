import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const MIGRATIONS = [
  `
CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('caravan','part')),
  slug TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 1 AND 80),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  summary TEXT NOT NULL DEFAULT '' CHECK (length(summary) <= 300),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 4000),
  category TEXT NOT NULL DEFAULT '',
  sku TEXT UNIQUE,
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0 AND price_minor <= 100000000000),
  currency TEXT NOT NULL CHECK (currency IN ('TRY','GBP')),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  specs_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(specs_json)),
  images_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(images_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX idx_products_kind_active ON products(kind, active);

CREATE TABLE carts (
  id_hash TEXT PRIMARY KEY CHECK (length(id_hash) = 64),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
) STRICT;

CREATE TABLE cart_items (
  cart_id TEXT NOT NULL REFERENCES carts(id_hash) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 20),
  PRIMARY KEY (cart_id, product_id)
) STRICT;

CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  public_no TEXT NOT NULL UNIQUE,
  code_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('yeni','onaylandi','hazirlaniyor','teslim_edildi','iptal')),
  customer_name TEXT NOT NULL CHECK (length(customer_name) BETWEEN 2 AND 80),
  phone TEXT NOT NULL CHECK (length(phone) BETWEEN 10 AND 16),
  email TEXT CHECK (email IS NULL OR length(email) <= 120),
  delivery_method TEXT NOT NULL CHECK (delivery_method IN ('magazadan','adrese')),
  address_line TEXT CHECK (address_line IS NULL OR length(address_line) <= 200),
  town TEXT,
  notes TEXT CHECK (notes IS NULL OR length(notes) <= 500),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('havale','kapida','magazada')),
  subtotal_minor INTEGER NOT NULL CHECK (subtotal_minor >= 0),
  delivery_minor INTEGER NOT NULL CHECK (delivery_minor >= 0),
  total_minor INTEGER NOT NULL CHECK (total_minor >= 0),
  currency TEXT NOT NULL CHECK (currency = 'TRY'),
  idempotency_key TEXT NOT NULL UNIQUE,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (total_minor = subtotal_minor + delivery_minor),
  CHECK (payment_method <> 'magazada' OR delivery_method = 'magazadan'),
  CHECK (payment_method <> 'kapida' OR delivery_method = 'adrese'),
  CHECK (delivery_method <> 'adrese' OR (address_line IS NOT NULL AND town IS NOT NULL))
) STRICT;
CREATE INDEX idx_orders_status_created ON orders(status, created_at);

CREATE TABLE order_items (
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  name_snapshot TEXT NOT NULL,
  sku_snapshot TEXT,
  unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor >= 0),
  qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 20),
  line_total_minor INTEGER NOT NULL CHECK (line_total_minor = unit_price_minor * qty),
  PRIMARY KEY (order_id, product_id)
) STRICT;

CREATE TABLE inquiries (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('karavan','iletisim')),
  product_id INTEGER REFERENCES products(id),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  phone TEXT NOT NULL CHECK (length(phone) BETWEEN 10 AND 16),
  email TEXT CHECK (email IS NULL OR length(email) <= 120),
  message TEXT CHECK (message IS NULL OR length(message) <= 1000),
  status TEXT NOT NULL CHECK (status IN ('yeni','arandi','kapandi')),
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX idx_inquiries_status_created ON inquiries(status, created_at);

CREATE TABLE admins (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE CHECK (length(username) BETWEEN 3 AND 40),
  password_hash TEXT NOT NULL,
  failed_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  locked_until TEXT,
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE admin_sessions (
  id_hash TEXT PRIMARY KEY CHECK (length(id_hash) = 64),
  admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  ua_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
) STRICT;

CREATE TABLE visitor_state (
  visitor_hash TEXT PRIMARY KEY CHECK (length(visitor_hash) = 64),
  last_order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  flash_json TEXT CHECK (flash_json IS NULL OR json_valid(flash_json)),
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  detail_json TEXT CHECK (detail_json IS NULL OR json_valid(detail_json)),
  ip_hash TEXT
) STRICT;
CREATE INDEX idx_audit_at ON audit_log(at);
`,
  // 2: IP başına giriş kilidi, ürün sürüm sayacı (iyimser eşzamanlılık), slug kısıtı
  `
CREATE TABLE admin_login_locks (
  admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  ip_key_hash TEXT NOT NULL,
  failed_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  lock_level INTEGER NOT NULL DEFAULT 0 CHECK (lock_level >= 0),
  locked_until TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (admin_id, ip_key_hash)
) STRICT;
ALTER TABLE admins DROP COLUMN failed_count;
ALTER TABLE admins DROP COLUMN locked_until;
ALTER TABLE products ADD COLUMN rev INTEGER NOT NULL DEFAULT 0;
CREATE TRIGGER products_rev AFTER UPDATE OF stock, price_minor, active ON products
BEGIN UPDATE products SET rev = rev + 1 WHERE id = NEW.id; END;
CREATE TRIGGER products_slug_ins BEFORE INSERT ON products WHEN NEW.slug GLOB '*[^a-z0-9-]*'
BEGIN SELECT RAISE(ABORT, 'CHECK constraint failed: products.slug'); END;
CREATE TRIGGER products_slug_upd BEFORE UPDATE OF slug ON products WHEN NEW.slug GLOB '*[^a-z0-9-]*'
BEGIN SELECT RAISE(ABORT, 'CHECK constraint failed: products.slug'); END;
`,
];

export function openDb(file = ':memory:') {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 250; PRAGMA secure_delete = ON;');
  migrate(db);
  return db;
}

export function migrate(db) {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

// Tek yazma işlemi: BEGIN IMMEDIATE. İç içe çağrılmaz.
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // işlem zaten kapanmış olabilir
    }
    throw err;
  }
}

// Kısıt ihlali (CHECK/UNIQUE/FK) mi? Kullanıcı girdisinden doğan bu hata 500 değil 422 olmalı.
export const isConstraintError = (err) => err?.code === 'ERR_SQLITE_ERROR' && /constraint failed/i.test(String(err.message));
export const isBusyError = (err) => err?.code === 'ERR_SQLITE_ERROR' && (err.errcode === 5 || /database is locked/i.test(String(err.message)));

export const iso = (ms) => new Date(ms).toISOString();

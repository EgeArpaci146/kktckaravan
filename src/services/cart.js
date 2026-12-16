import { iso, transaction } from '../db.js';
import { mulMinor, addMinor } from '../lib/money.js';
import { hydrate } from './catalog.js';

export const MAX_LINES = 30;
export const MAX_QTY = 20;
const CART_TTL_MS = 30 * 24 * 3600 * 1000;

export function cartCount(db, visitorHash, now) {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(ci.qty), 0) AS n FROM cart_items ci JOIN carts c ON c.id_hash = ci.cart_id
       WHERE c.id_hash = ? AND c.expires_at > ?`,
    )
    .get(visitorHash, iso(now));
  return row.n;
}

// Sepet satırları ve toplam. Fiyat/ad yalnız DB'den gelir.
export function getCart(db, visitorHash, now) {
  const rows = db
    .prepare(
      `SELECT ci.qty, p.id, p.kind, p.slug, p.name, p.summary, p.description, p.category, p.sku, p.price_minor, p.currency,
              p.stock, p.active, p.specs_json, p.images_json
       FROM cart_items ci JOIN carts c ON c.id_hash = ci.cart_id JOIN products p ON p.id = ci.product_id
       WHERE c.id_hash = ? AND c.expires_at > ? ORDER BY p.id`,
    )
    .all(visitorHash, iso(now));
  const lines = rows.map((r) => {
    const product = hydrate(r);
    const sellable = r.kind === 'part' && r.active === 1 && r.currency === 'TRY';
    let problem = null;
    if (!sellable) problem = 'Bu ürün artık satışta değil.';
    else if (r.stock <= 0) problem = 'Stokta yok.';
    else if (r.stock < r.qty) problem = `Stokta en fazla ${r.stock} adet var.`;
    return { product, qty: r.qty, lineTotal: mulMinor(r.price_minor, r.qty), problem };
  });
  const subtotal = lines.reduce((s, l) => addMinor(s, l.lineTotal), 0);
  return { lines, subtotal, count: lines.reduce((s, l) => s + l.qty, 0), hasProblem: lines.some((l) => l.problem) };
}

function sellable(db, productId) {
  const p = db.prepare('SELECT id, kind, active, currency, stock FROM products WHERE id = ?').get(productId);
  if (!p || p.kind !== 'part' || p.active !== 1 || p.currency !== 'TRY') return null;
  return p;
}

// → { ok:true } | { error, field }
export function addToCart(db, visitorHash, productId, qty, now) {
  const p = sellable(db, productId);
  if (!p) return { error: 'Bu ürün sepete eklenemez.', field: 'product_id' };
  if (p.stock <= 0) return { error: 'Bu ürün şu an stokta yok.', field: 'qty' };
  return transaction(db, () => {
    db.prepare('DELETE FROM carts WHERE id_hash = ? AND expires_at <= ?').run(visitorHash, iso(now));
    db.prepare('INSERT OR IGNORE INTO carts (id_hash, created_at, updated_at, expires_at) VALUES (?,?,?,?)').run(
      visitorHash,
      iso(now),
      iso(now),
      iso(now + CART_TTL_MS),
    );
    const existing = db.prepare('SELECT qty FROM cart_items WHERE cart_id = ? AND product_id = ?').get(visitorHash, productId);
    if (!existing) {
      const lines = db.prepare('SELECT COUNT(*) AS n FROM cart_items WHERE cart_id = ?').get(visitorHash).n;
      if (lines >= MAX_LINES) return { error: `Sepette en çok ${MAX_LINES} farklı ürün olabilir.`, field: 'product_id' };
    }
    const next = (existing?.qty ?? 0) + qty;
    if (next > MAX_QTY) return { error: `Bir üründen en çok ${MAX_QTY} adet alınabilir.`, field: 'qty' };
    if (next > p.stock) return { error: `Stokta en fazla ${p.stock} adet var.`, field: 'qty' };
    db.prepare(
      `INSERT INTO cart_items (cart_id, product_id, qty) VALUES (?,?,?)
       ON CONFLICT(cart_id, product_id) DO UPDATE SET qty = excluded.qty`,
    ).run(visitorHash, productId, next);
    db.prepare('UPDATE carts SET updated_at = ?, expires_at = ? WHERE id_hash = ?').run(iso(now), iso(now + CART_TTL_MS), visitorHash);
    return { ok: true };
  });
}

export function setQty(db, visitorHash, productId, qty, now) {
  const inCart = db
    .prepare('SELECT ci.qty FROM cart_items ci JOIN carts c ON c.id_hash = ci.cart_id WHERE c.id_hash = ? AND c.expires_at > ? AND ci.product_id = ?')
    .get(visitorHash, iso(now), productId);
  if (!inCart) return { error: 'Bu ürün sepetinizde yok.', field: 'product_id' };
  if (qty === 0) {
    db.prepare('DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?').run(visitorHash, productId);
    return { ok: true };
  }
  const p = sellable(db, productId);
  if (!p) return { error: 'Bu ürün artık satışta değil.', field: 'qty' };
  if (qty > p.stock) return { error: `Stokta en fazla ${p.stock} adet var.`, field: 'qty' };
  db.prepare('UPDATE cart_items SET qty = ? WHERE cart_id = ? AND product_id = ?').run(qty, visitorHash, productId);
  return { ok: true };
}

export function removeFromCart(db, visitorHash, productId) {
  db.prepare('DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?').run(visitorHash, productId);
}

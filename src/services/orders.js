import { iso, transaction } from '../db.js';
import { addMinor, mulMinor } from '../lib/money.js';
import { hashTrackingCode, newOrderNo, newTrackingCode, safeEqual, sha256 } from '../lib/ids.js';
import { audit } from '../security/audit.js';
import { setLastOrder } from './visitor.js';

export const DELIVERY_METHODS = ['magazadan', 'adrese'];
export const PAYMENT_METHODS = ['havale', 'kapida', 'magazada'];
// Ödeme → izin verilen teslimat
export const PAYMENT_DELIVERY = { magazada: ['magazadan'], kapida: ['adrese'], havale: ['magazadan', 'adrese'] };

export const ORDER_STATUSES = ['yeni', 'onaylandi', 'hazirlaniyor', 'teslim_edildi', 'iptal'];
export const ORDER_TRANSITIONS = {
  yeni: ['onaylandi', 'iptal'],
  onaylandi: ['hazirlaniyor', 'iptal'],
  hazirlaniyor: ['teslim_edildi', 'iptal'],
  teslim_edildi: [],
  iptal: [],
};
export const STATUS_LABELS = {
  yeni: 'Yeni',
  onaylandi: 'Onaylandı',
  hazirlaniyor: 'Hazırlanıyor',
  teslim_edildi: 'Teslim edildi',
  iptal: 'İptal edildi',
};
export const DELIVERY_LABELS = { magazadan: 'Mağazadan teslim', adrese: 'Adrese teslimat' };
export const PAYMENT_LABELS = { havale: 'Havale / EFT', kapida: 'Kapıda ödeme', magazada: 'Mağazada ödeme' };

export const townList = (site) => Object.keys(site.delivery.fees_minor);

export function deliveryFee(site, delivery, town) {
  if (delivery === 'magazadan') return site.delivery.pickup_minor ?? 0;
  const fee = Object.hasOwn(site.delivery.fees_minor, town) ? site.delivery.fees_minor[town] : undefined;
  return Number.isSafeInteger(fee) ? fee : null;
}

class Abort extends Error {
  constructor(result) {
    super('abort');
    this.result = result;
  }
}

// Tek BEGIN IMMEDIATE işlemi. → { order, duplicate } | { error:'cart_empty' } | { error:'stock', problems }
export function placeOrder(db, { now, visitorHash, ipHash, orderKey, input, site }) {
  const keyHash = sha256(orderKey);
  try {
    return transaction(db, () => {
      const existing = db.prepare('SELECT id, public_no FROM orders WHERE idempotency_key = ?').get(keyHash);
      if (existing) {
        setLastOrder(db, visitorHash, now, existing.id, null);
        return { order: existing, duplicate: true };
      }

      const items = db
        .prepare(
          `SELECT ci.qty, p.id, p.kind, p.name, p.sku, p.price_minor, p.currency, p.stock, p.active
           FROM cart_items ci JOIN carts c ON c.id_hash = ci.cart_id JOIN products p ON p.id = ci.product_id
           WHERE c.id_hash = ? AND c.expires_at > ? ORDER BY p.id`,
        )
        .all(visitorHash, iso(now));
      if (items.length === 0) return { error: 'cart_empty' };

      const problems = [];
      for (const it of items) {
        if (it.kind !== 'part' || it.active !== 1 || it.currency !== 'TRY') {
          problems.push({ name: it.name, reason: 'Bu ürün artık satışta değil.' });
        } else if (it.stock <= 0) {
          problems.push({ name: it.name, reason: 'Stokta yok.' });
        } else if (it.stock < it.qty) {
          problems.push({ name: it.name, reason: `Stokta en fazla ${it.stock} adet var.` });
        }
      }
      if (problems.length) return { error: 'stock', problems };

      const fee = deliveryFee(site, input.delivery, input.town);
      if (fee === null) return { error: 'cart_empty' };
      let subtotal = 0;
      for (const it of items) subtotal = addMinor(subtotal, mulMinor(it.price_minor, it.qty));
      const total = addMinor(subtotal, fee);

      let publicNo = newOrderNo();
      while (db.prepare('SELECT 1 FROM orders WHERE public_no = ?').get(publicNo)) publicNo = newOrderNo();
      const code = newTrackingCode();
      const ts = iso(now);
      const adrese = input.delivery === 'adrese';

      const { lastInsertRowid } = db
        .prepare(
          `INSERT INTO orders (public_no, code_hash, status, customer_name, phone, email, delivery_method, address_line, town, notes,
             payment_method, subtotal_minor, delivery_minor, total_minor, currency, idempotency_key, ip_hash, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .run(
          publicNo,
          hashTrackingCode(publicNo, code),
          'yeni',
          input.name,
          input.phone,
          input.email || null,
          input.delivery,
          adrese ? input.address : null,
          adrese ? input.town : null,
          input.notes || null,
          input.payment,
          subtotal,
          fee,
          total,
          'TRY',
          keyHash,
          ipHash,
          ts,
          ts,
        );
      const orderId = Number(lastInsertRowid);

      for (const it of items) {
        const dec = db
          .prepare('UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ? AND stock >= ?')
          .run(it.qty, ts, it.id, it.qty);
        if (dec.changes !== 1) throw new Abort({ error: 'stock', problems: [{ name: it.name, reason: 'Stok yetersiz.' }] });
        db.prepare(
          `INSERT INTO order_items (order_id, product_id, name_snapshot, sku_snapshot, unit_price_minor, qty, line_total_minor)
           VALUES (?,?,?,?,?,?,?)`,
        ).run(orderId, it.id, it.name, it.sku, it.price_minor, it.qty, mulMinor(it.price_minor, it.qty));
      }

      db.prepare('DELETE FROM carts WHERE id_hash = ?').run(visitorHash);
      setLastOrder(db, visitorHash, now, orderId, code);
      audit(db, now, { actor: 'visitor', action: 'order_created', target: publicNo, detail: { total_minor: total, lines: items.length }, ipHash });
      return { order: { id: orderId, public_no: publicNo }, duplicate: false };
    });
  } catch (err) {
    if (err instanceof Abort) return err.result;
    throw err;
  }
}

export function getOrder(db, id) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!order) return null;
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY product_id').all(id);
  return { order, items };
}

// Yanlış numara ile yanlış kod aynı sonucu (null) verir; karşılaştırma her durumda yapılır.
export function lookupOrder(db, publicNo, code) {
  const row = db.prepare('SELECT id, code_hash FROM orders WHERE public_no = ?').get(publicNo);
  const expected = row?.code_hash ?? sha256('yok');
  const match = safeEqual(expected, hashTrackingCode(publicNo, code));
  return row && match ? getOrder(db, row.id) : null;
}

export function listOrders(db, { status } = {}) {
  const valid = ORDER_STATUSES.includes(status);
  const sql = `SELECT id, public_no, status, customer_name, total_minor, currency, payment_method, delivery_method, created_at
               FROM orders ${valid ? 'WHERE status = ?' : ''} ORDER BY id DESC LIMIT 200`;
  return valid ? db.prepare(sql).all(status) : db.prepare(sql).all();
}

// Durum makinesi. iptal stoku tam bir kez geri yükler (durum koşullu UPDATE + aynı işlem).
export function changeOrderStatus(db, { id, to, actor, ipHash, now }) {
  if (!ORDER_STATUSES.includes(to)) return { error: 'Geçersiz durum.' };
  return transaction(db, () => {
    const order = db.prepare('SELECT id, status, public_no FROM orders WHERE id = ?').get(id);
    if (!order) return { error: 'Sipariş bulunamadı.', notFound: true };
    if (!ORDER_TRANSITIONS[order.status].includes(to)) {
      return { error: `"${STATUS_LABELS[order.status]}" durumundan "${STATUS_LABELS[to]}" durumuna geçilemez.` };
    }
    const ts = iso(now);
    const upd = db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND status = ?').run(to, ts, id, order.status);
    if (upd.changes !== 1) return { error: 'Sipariş durumu başka bir işlemle değişmiş.' };
    if (to === 'iptal') {
      const items = db.prepare('SELECT product_id, qty FROM order_items WHERE order_id = ?').all(id);
      for (const it of items) {
        db.prepare('UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?').run(it.qty, ts, it.product_id);
      }
    }
    audit(db, now, { actor, action: 'status_change', target: order.public_no, detail: { from: order.status, to }, ipHash });
    return { ok: true };
  });
}

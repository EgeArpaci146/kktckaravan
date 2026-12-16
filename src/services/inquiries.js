import { iso, transaction } from '../db.js';
import { audit } from '../security/audit.js';

export const INQUIRY_STATUSES = ['yeni', 'arandi', 'kapandi'];
export const INQUIRY_TRANSITIONS = { yeni: ['arandi'], arandi: ['kapandi'], kapandi: [] };
export const INQUIRY_LABELS = { yeni: 'Yeni', arandi: 'Arandı', kapandi: 'Kapandı' };
export const INQUIRY_KINDS = { karavan: 'Karavan talebi', iletisim: 'İletişim' };

export function createInquiry(db, { kind, productId = null, name, phone, email, message, ipHash, now }) {
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO inquiries (kind, product_id, name, phone, email, message, status, ip_hash, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    )
    .run(kind, productId, name, phone, email || null, message || null, 'yeni', ipHash, iso(now));
  return Number(lastInsertRowid);
}

export function listInquiries(db, { status } = {}) {
  const valid = INQUIRY_STATUSES.includes(status);
  const sql = `SELECT i.id, i.kind, i.name, i.phone, i.email, i.message, i.status, i.created_at, p.name AS product_name, p.slug AS product_slug
               FROM inquiries i LEFT JOIN products p ON p.id = i.product_id ${valid ? 'WHERE i.status = ?' : ''}
               ORDER BY i.id DESC LIMIT 200`;
  return valid ? db.prepare(sql).all(status) : db.prepare(sql).all();
}

export function changeInquiryStatus(db, { id, to, actor, ipHash, now }) {
  if (!INQUIRY_STATUSES.includes(to)) return { error: 'Geçersiz durum.' };
  return transaction(db, () => {
    const row = db.prepare('SELECT id, status FROM inquiries WHERE id = ?').get(id);
    if (!row) return { error: 'Talep bulunamadı.', notFound: true };
    if (!INQUIRY_TRANSITIONS[row.status].includes(to)) {
      return { error: `"${INQUIRY_LABELS[row.status]}" durumundan "${INQUIRY_LABELS[to]}" durumuna geçilemez.` };
    }
    const upd = db.prepare('UPDATE inquiries SET status = ? WHERE id = ? AND status = ?').run(to, id, row.status);
    if (upd.changes !== 1) return { error: 'Talep durumu başka bir işlemle değişmiş.' };
    audit(db, now, { actor, action: 'inquiry_status', target: id, detail: { from: row.status, to }, ipHash });
    return { ok: true };
  });
}

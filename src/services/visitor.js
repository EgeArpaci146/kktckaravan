// visitor_state: sipariş sonrası sayfa, flash iletileri ve süreli takip kodu (ziyaretçi özeti anahtarlı).
import { iso } from '../db.js';

export const CODE_TTL_MS = 15 * 60 * 1000;
const MAX_CODES = 5;

const EMPTY = () => ({ messages: [], codes: [] });

function parse(json, now) {
  try {
    const v = JSON.parse(json);
    return {
      messages: Array.isArray(v?.messages) ? v.messages.slice(0, 3) : [],
      codes: Array.isArray(v?.codes)
        ? v.codes.filter((c) => c && Number.isInteger(c.orderId) && typeof c.value === 'string' && Date.parse(c.expires) > now).slice(-MAX_CODES)
        : [],
    };
  } catch {
    return EMPTY();
  }
}

// Salt okunur: yazma yok. Süresi dolan kodlar okunurken süzülür, kalıcı silme temizlik işinde yapılır.
export function getState(db, visitorHash, now) {
  const row = db.prepare('SELECT last_order_id, flash_json FROM visitor_state WHERE visitor_hash = ?').get(visitorHash);
  if (!row) return { lastOrderId: null, ...EMPTY() };
  return { lastOrderId: row.last_order_id, ...parse(row.flash_json, now) };
}

function save(db, visitorHash, now, { lastOrderId, messages, codes }) {
  db.prepare(
    `INSERT INTO visitor_state (visitor_hash, last_order_id, flash_json, updated_at) VALUES (?,?,?,?)
     ON CONFLICT(visitor_hash) DO UPDATE SET last_order_id = excluded.last_order_id,
       flash_json = excluded.flash_json, updated_at = excluded.updated_at`,
  ).run(visitorHash, lastOrderId, JSON.stringify({ messages, codes }), iso(now));
}

export function addFlash(db, visitorHash, now, type, text) {
  const s = getState(db, visitorHash, now);
  s.messages.push({ type: type === 'error' ? 'error' : 'ok', text: String(text).slice(0, 300) });
  save(db, visitorHash, now, { ...s, messages: s.messages.slice(-3) });
}

export function clearMessages(db, visitorHash, now) {
  const s = getState(db, visitorHash, now);
  if (s.messages.length === 0) return;
  save(db, visitorHash, now, { ...s, messages: [] });
}

// code verilirse düz metin takip kodu siparişe bağlı olarak 15 dk saklanır.
export function setLastOrder(db, visitorHash, now, orderId, code) {
  const s = getState(db, visitorHash, now);
  const codes = code ? [...s.codes.filter((c) => c.orderId !== orderId), { orderId, value: code, expires: iso(now + CODE_TTL_MS) }] : s.codes;
  save(db, visitorHash, now, { ...s, lastOrderId: orderId, codes: codes.slice(-MAX_CODES) });
}

// Temizlik işi: süresi dolan düz metin kodları kalıcı olarak siler.
export function purgeExpiredCodes(db, now) {
  const rows = db.prepare("SELECT visitor_hash, last_order_id, flash_json FROM visitor_state WHERE flash_json LIKE '%\"codes\":[{%'").all();
  for (const r of rows) {
    const s = parse(r.flash_json, now);
    db.prepare('UPDATE visitor_state SET flash_json = ? WHERE visitor_hash = ?').run(JSON.stringify({ messages: s.messages, codes: s.codes }), r.visitor_hash);
  }
}

import crypto from 'node:crypto';

export const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
export const hmac = (secret, s) => crypto.createHmac('sha256', secret).update(String(s)).digest('base64url');
export const randomToken = (bytes = 16) => crypto.randomBytes(bytes).toString('base64url');

export function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// I, L, O, 0, 1 yok: telefonda okunurken karışmaz.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function newOrderNo() {
  let s = '';
  for (let i = 0; i < 8; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return `KK-${s}`;
}

// Takip kodu CSPRNG ile üretilir (randomInt reddetme örneklemesi yapar: mod yanlılığı yok); DB'de yalnızca tuzlu özeti durur.
export function newTrackingCode() {
  let s = '';
  for (let i = 0; i < 10; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return s;
}

export function hashTrackingCode(publicNo, code) {
  return sha256(`${publicNo}|${code}`);
}

export function normalizeCode(s) {
  return String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function normalizeOrderNo(s) {
  const t = String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return t.startsWith('KK') ? `KK-${t.slice(2)}` : t;
}

export function formatCode(code) {
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

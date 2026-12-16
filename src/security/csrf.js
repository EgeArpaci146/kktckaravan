import crypto from 'node:crypto';
import { hmac, safeEqual } from '../lib/ids.js';

export const visitorCsrf = (secret, visitorId) => hmac(secret, `csrf|${visitorId}`);
export const adminCsrf = (secret, sessionToken) => hmac(secret, `admin-csrf|${sessionToken}`);

export function csrfValid(expected, given) {
  return typeof given === 'string' && given.length > 0 && safeEqual(expected, given);
}

// Form zaman damgası: imzalı; 2 sn'den erken ya da 2 saatten geç gönderim reddedilir.
const MIN_MS = 2000;
const MAX_MS = 2 * 60 * 60 * 1000;

export function formTimestamp(secret, visitorId, now) {
  return `${now}.${hmac(secret, `ts|${visitorId}|${now}`)}`;
}

export function checkFormTimestamp(secret, visitorId, value, now) {
  if (typeof value !== 'string') return { ok: false, reason: 'invalid' };
  const m = /^(\d{10,15})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if (!m) return { ok: false, reason: 'invalid' };
  if (!safeEqual(hmac(secret, `ts|${visitorId}|${m[1]}`), m[2])) return { ok: false, reason: 'invalid' };
  const age = now - Number(m[1]);
  if (age < MIN_MS) return { ok: false, reason: 'early' };
  if (age > MAX_MS) return { ok: false, reason: 'late' };
  return { ok: true };
}

// Sipariş anahtarı: ziyaretçiye bağlı, tek kullanımlık (orders.idempotency_key UNIQUE).
export function newOrderKey(secret, visitorId) {
  const rand = crypto.randomBytes(16).toString('base64url');
  return `${rand}.${hmac(secret, `order|${visitorId}|${rand}`)}`;
}

export function orderKeyValid(secret, visitorId, key) {
  if (typeof key !== 'string') return false;
  const m = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(key);
  return !!m && safeEqual(hmac(secret, `order|${visitorId}|${m[1]}`), m[2]);
}

import { hmac, randomToken, safeEqual, sha256 } from '../lib/ids.js';
import { iso } from '../db.js';

export const VISITOR_MAX_AGE_S = 30 * 24 * 3600;
export const ADMIN_IDLE_MS = 30 * 60 * 1000;
export const ADMIN_ABSOLUTE_MS = 8 * 60 * 60 * 1000;

export function parseCookies(header) {
  const out = new Map();
  if (typeof header !== 'string' || header.length > 4096) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k && !out.has(k)) out.set(k, v);
  }
  return out;
}

export function serializeCookie(name, value, { maxAge, sameSite = 'Lax', secure, httpOnly = true } = {}) {
  let c = `${name}=${value}; Path=/; SameSite=${sameSite}`;
  if (httpOnly) c += '; HttpOnly';
  if (secure) c += '; Secure';
  if (maxAge !== undefined) c += `; Max-Age=${maxAge}`;
  return c;
}

// ── Ziyaretçi çerezi: kimlik.imza ──
export function newVisitorId() {
  return randomToken(16);
}

export function signVisitor(secret, id) {
  return `${id}.${hmac(secret, `visitor|${id}`)}`;
}

export function readVisitorId(config, cookies) {
  const v = cookies.get(config.cookies.visitor);
  if (!v) return null;
  const m = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(v);
  if (!m) return null;
  return safeEqual(hmac(config.secret, `visitor|${m[1]}`), m[2]) ? m[1] : null;
}

export function visitorSetCookie(config, id) {
  return serializeCookie(config.cookies.visitor, signVisitor(config.secret, id), {
    maxAge: VISITOR_MAX_AGE_S,
    sameSite: 'Lax',
    secure: config.production,
  });
}

// ── Yönetici oturumu ──
export function adminSetCookie(config, token) {
  return serializeCookie(config.cookies.admin, token, {
    maxAge: ADMIN_ABSOLUTE_MS / 1000,
    sameSite: 'Strict',
    secure: config.production,
  });
}

export function adminClearCookie(config) {
  return serializeCookie(config.cookies.admin, '', { maxAge: 0, sameSite: 'Strict', secure: config.production });
}

// ── Bilinen cihaz çerezi: kimlik.imza; imza (yönetici, kimlik, parola özeti) üzerindendir ──
// Parola değişince (create-admin --update) parola özeti değişir ve tüm cihazlar geçersiz olur. Durumsuz doğrulanır.
export const DEVICE_MAX_AGE_S = 180 * 24 * 3600;
const deviceSig = (secret, admin, id) => hmac(secret, `dev|${admin.id}|${id}|${sha256(admin.password_hash)}`);

export function deviceCookieValue(secret, admin, id = randomToken(16)) {
  return `${id}.${deviceSig(secret, admin, id)}`;
}

// Geçerliyse cihaz kimliğini, değilse null döner (geçersiz/yabancı/eski çerez = çerezsiz).
export function verifyDeviceCookie(secret, admin, value) {
  const m = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(typeof value === 'string' ? value : '');
  if (!m) return null;
  return safeEqual(deviceSig(secret, admin, m[1]), m[2]) ? m[1] : null;
}

export function deviceSetCookie(config, value) {
  return serializeCookie(config.cookies.device, value, { maxAge: DEVICE_MAX_AGE_S, sameSite: 'Strict', secure: config.production });
}

export function createAdminSession(db, { adminId, userAgent, ipHash, now }) {
  const token = randomToken(32); // 256 bit
  db.prepare(
    'INSERT INTO admin_sessions (id_hash, admin_id, ua_hash, ip_hash, created_at, last_seen_at, expires_at) VALUES (?,?,?,?,?,?,?)',
  ).run(sha256(token), adminId, sha256(userAgent ?? ''), ipHash, iso(now), iso(now), iso(now + ADMIN_ABSOLUTE_MS));
  return token;
}

export function destroyAdminSession(db, token) {
  db.prepare('DELETE FROM admin_sessions WHERE id_hash = ?').run(sha256(token));
}

// Geçerliyse { id, username, token } döner ve boşta süreyi yeniler; değilse oturumu siler.
export function validateAdminSession(db, { token, userAgent, now, touch = true }) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const hash = sha256(token);
  const row = db
    .prepare(
      `SELECT s.ua_hash, s.last_seen_at, s.expires_at, a.id, a.username
       FROM admin_sessions s JOIN admins a ON a.id = s.admin_id WHERE s.id_hash = ?`,
    )
    .get(hash);
  if (!row) return null;
  const idleOk = Date.parse(row.last_seen_at) + ADMIN_IDLE_MS > now;
  const absOk = Date.parse(row.expires_at) > now;
  const uaOk = safeEqual(row.ua_hash, sha256(userAgent ?? ''));
  if (!idleOk || !absOk || !uaOk) {
    if (touch) db.prepare('DELETE FROM admin_sessions WHERE id_hash = ?').run(hash); // HEAD yan etki üretmez
    return null;
  }
  if (touch) db.prepare('UPDATE admin_sessions SET last_seen_at = ? WHERE id_hash = ?').run(iso(now), hash);
  return { id: row.id, username: row.username, token };
}

export function purgeExpired(db, now) {
  const t = iso(now);
  db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ? OR last_seen_at <= ?').run(t, iso(now - ADMIN_IDLE_MS));
  db.prepare('DELETE FROM carts WHERE expires_at <= ?').run(t);
  db.prepare('DELETE FROM audit_log WHERE at <= ?').run(iso(now - 90 * 24 * 3600 * 1000));
  db.prepare('DELETE FROM admin_login_locks WHERE updated_at <= ? AND (locked_until IS NULL OR locked_until <= ?)').run(iso(now - 25 * 3600 * 1000), t);
  db.prepare('DELETE FROM visitor_state WHERE updated_at <= ?').run(iso(now - 30 * 24 * 3600 * 1000));
}

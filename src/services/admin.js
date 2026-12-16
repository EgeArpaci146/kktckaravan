import { iso } from '../db.js';
import { hmac, sha256 } from '../lib/ids.js';
import { invalidateNav } from './catalog.js';
import { deviceCookieValue, verifyDeviceCookie } from '../security/session.js';
import { audit } from '../security/audit.js';
import { verifyDummy, verifyPassword } from '../security/password.js';
import { hydrate } from './catalog.js';

export const LOCK_THRESHOLD = 5;
export const LOCK_BASE_MS = 15 * 60 * 1000;
export const LOCK_MAX_MS = 24 * 60 * 60 * 1000;
export const LOW_STOCK = 3;
export const MAX_WAITING = 5;
export const MAX_WAITING_DEVICE = 2;

// İki şerit: herkese açık (çerezsiz) ve bilinen cihaz. Sıra (herkese açık şerit): IP hız sınırı (rota) → genel uçuştaki
// sayaç (tüm kullanıcı adları birlikte, tavan PUBLIC_MAX_INFLIGHT) → hesap başına kuyruk (1 + MAX_WAITING) → genel doğrulama kapısı.
export const PUBLIC_MAX_INFLIGHT = 8;
export const MAX_QUEUE_WAIT_MS = 8000;
export const RETRY_AFTER_S = 5;

const DROPPED = Symbol('istemci gitti');
const STALE = Symbol('bekleme süresi doldu');
const NO_CLIENT = { gone: () => false, onGone: () => () => {} };
const BUSY = (lane) => ({ ok: false, busy: true, retryAfter: RETRY_AFTER_S, lane });

const queues = new Map();
let publicInflight = 0;

// Yalnızca izleme/test için: iş yokken hepsi sıfır olmalıdır.
export const loginState = () => ({ queues: queues.size, gateWaiting: gate.waiting.length, gateActive: gate.pub + gate.dev, publicInflight });

const queueHasRoom = (key, maxWaiting) => {
  const q = queues.get(key);
  return !q || !q.active || q.waiting.length < maxWaiting;
};

// Hesap başına tek uçuşlu kuyruk. Bekleyen iş, istemci giderse sırasını beklemeden kuyruktan çıkarılır.
function serialize(key, maxWaiting, client, fn) {
  return new Promise((resolve, reject) => {
    let q = queues.get(key);
    if (!q) {
      q = { active: false, waiting: [] };
      queues.set(key, q);
    }
    const run = () => {
      q.active = true;
      Promise.resolve()
        .then(fn)
        .then(resolve, reject)
        .finally(() => {
          const next = q.waiting.shift();
          if (next) next.start();
          else queues.delete(key);
        });
    };
    if (!q.active) {
      run();
      return;
    }
    if (q.waiting.length >= maxWaiting) {
      resolve({ ok: false, busy: true, retryAfter: RETRY_AFTER_S });
      return;
    }
    const item = {
      start: () => {
        unsub();
        run();
      },
    };
    const unsub = client.onGone(() => {
      const i = q.waiting.indexOf(item);
      if (i >= 0) {
        q.waiting.splice(i, 1);
        resolve({ ok: false, dropped: true });
      }
    });
    q.waiting.push(item);
  });
}

// Genel CPU sınırı: aynı anda en çok 2 parola doğrulaması; biri bilinen cihaz şeridine ayrılmıştır
// (herkese açık şerit en çok 1 slot kullanır, cihaz şeridi 2'ye kadar). Bekleyen iş istemci giderse çıkarılır.
export const MAX_VERIFY = 2;
const gate = { pub: 0, dev: 0, waiting: [] };
const canRun = (lane) => gate.pub + gate.dev < MAX_VERIFY && (lane === 'dev' || gate.pub < MAX_VERIFY - 1);
function drain() {
  for (const lane of ['dev', 'pub']) {
    for (let i = 0; i < gate.waiting.length; ) {
      const w = gate.waiting[i];
      if (w.lane === lane && canRun(lane)) {
        gate.waiting.splice(i, 1);
        gate[lane] += 1;
        w.go();
      } else i += 1;
    }
  }
}
async function withSlot(lane, client, fn) {
  if (canRun(lane) && !gate.waiting.some((w) => w.lane === lane)) {
    gate[lane] += 1;
  } else {
    const got = await new Promise((resolve) => {
      const w = {
        lane,
        go: () => {
          unsub();
          resolve(true);
        },
      };
      const unsub = client.onGone(() => {
        const i = gate.waiting.indexOf(w);
        if (i >= 0) {
          gate.waiting.splice(i, 1);
          resolve(false);
        }
      });
      gate.waiting.push(w);
      drain();
    });
    if (!got) return DROPPED;
  }
  try {
    return await fn();
  } finally {
    gate[lane] -= 1;
    drain();
  }
}

const lockMs = (level) => Math.min(LOCK_BASE_MS * 2 ** (level - 1), LOCK_MAX_MS);
const defaultVerifier = { verify: (pw, hash) => verifyPassword(pw, hash), dummy: (pw) => verifyDummy(pw) };

function recordFailure(db, admin, key, now, ipHash, lane) {
  const lock = db.prepare('SELECT failed_count, lock_level FROM admin_login_locks WHERE admin_id = ? AND ip_key_hash = ?').get(admin.id, key);
  const failed = (lock?.failed_count ?? 0) + 1;
  let level = lock?.lock_level ?? 0;
  let lockedUntil = null;
  let count = failed;
  if (failed >= LOCK_THRESHOLD) {
    level += 1;
    lockedUntil = iso(now + lockMs(level));
    count = 0;
    audit(db, now, { actor: 'anon', action: 'lockout', target: admin.username, detail: { minutes: Math.round(lockMs(level) / 60000), lane }, ipHash });
  }
  db.prepare(
    `INSERT INTO admin_login_locks (admin_id, ip_key_hash, failed_count, lock_level, locked_until, updated_at) VALUES (?,?,?,?,?,?)
     ON CONFLICT(admin_id, ip_key_hash) DO UPDATE SET failed_count = excluded.failed_count, lock_level = excluded.lock_level,
       locked_until = excluded.locked_until, updated_at = excluded.updated_at`,
  ).run(admin.id, key, count, level, lockedUntil, iso(now));
}

const lockedNow = (row, now) => !!(row?.locked_until && Date.parse(row.locked_until) > now);

// → { ok:true, admin, deviceValue } | { ok:false, busy?, retryAfter?, dropped? }; lane: 'device' | 'public'.
// Kilit: herkese açık şeritte (hesap, IP özeti), cihaz şeridinde ayrıca (hesap, cihaz kimliği) çiftine aittir.
// Cihaz şeridi yalnızca çerez geçerli + çift kilitli değil + kuyrukta yer var ise kullanılır; aksi hâlde istek çerezsiz gibi işlenir.
export function attemptLogin(db, { username, password, ipHash, secret, now: nowFn, deviceCookie, verifier = defaultVerifier, client = NO_CLIENT }) {
  const name = String(username ?? '').toLowerCase().slice(0, 40);
  const enqueuedAt = nowFn();
  const known = db.prepare('SELECT id, username, password_hash FROM admins WHERE username = ?').get(name);
  let deviceId = known && deviceCookie ? verifyDeviceCookie(secret, known, deviceCookie) : null;
  if (deviceId) {
    const devLock = db.prepare('SELECT locked_until FROM admin_login_locks WHERE admin_id = ? AND ip_key_hash = ?').get(known.id, `dev:${deviceId}`);
    if (lockedNow(devLock, enqueuedAt) || !queueHasRoom(`d|${known.id}`, MAX_WAITING_DEVICE)) deviceId = null;
  }
  const lane = deviceId ? 'device' : 'public';
  const slot = deviceId ? 'dev' : 'pub';
  const queueKey = deviceId ? `d|${known.id}` : `p|${sha256(name)}`;
  const devKey = deviceId ? `dev:${deviceId}` : null;

  if (!deviceId) {
    // Genel tavan: kuyruk girdisi oluşturmadan, doğrulama yapmadan hemen 429
    if (publicInflight >= PUBLIC_MAX_INFLIGHT) return Promise.resolve(BUSY(lane));
    publicInflight += 1;
  }

  const stale = () => nowFn() - enqueuedAt > MAX_QUEUE_WAIT_MS;
  const skip = () => (client.gone() ? { ok: false, dropped: true, lane } : stale() ? BUSY(lane) : null);
  // Doğrulama kapıdan geçerek çalışır; kapıda beklerken istemci giderse ya da süre dolarsa doğrulanmaz.
  const gated = async (call) => {
    const v = await withSlot(slot, client, () => (client.gone() ? DROPPED : stale() ? STALE : call()));
    if (v === DROPPED) return { refused: { ok: false, dropped: true, lane } };
    if (v === STALE) return { refused: BUSY(lane) };
    return { value: v };
  };

  return serialize(queueKey, deviceId ? MAX_WAITING_DEVICE : MAX_WAITING, client, async () => {
    const early = skip();
    if (early) return early;
    const now = nowFn();
    const admin = db.prepare('SELECT id, username, password_hash FROM admins WHERE username = ?').get(name);
    const unknownTarget = hmac(secret, `login-user|${name}`).slice(0, 16);
    if (!admin) {
      const d = await gated(() => verifier.dummy(password, { lane }));
      if (d.refused) return d.refused;
      audit(db, now, { actor: 'anon', action: 'login_fail', target: unknownTarget, detail: { reason: 'unknown', lane }, ipHash });
      return { ok: false, lane };
    }
    const row = (key) => db.prepare('SELECT failed_count, lock_level, locked_until FROM admin_login_locks WHERE admin_id = ? AND ip_key_hash = ?').get(admin.id, key);
    // Cihaz şeridi yalnızca (hesap, cihaz) kilidine bakar; herkese açık şerit (hesap, IP) kilidine
    const gateRow = deviceId ? row(devKey) : row(ipHash);
    if (lockedNow(gateRow, now)) {
      const d = await gated(() => verifier.dummy(password, { lane }));
      if (d.refused) return d.refused;
      audit(db, now, { actor: 'anon', action: 'login_fail', target: admin.username, detail: { reason: 'locked', lane }, ipHash });
      return { ok: false, lane };
    }
    const g = await gated(() => verifier.verify(password, admin.password_hash, { lane }));
    if (g.refused) return g.refused;
    if (!g.value) {
      // Cihaz şeridinin hatası yalnızca cihaz çiftini sayar (IP şeridi etkilenmez); kilitlenince istek herkese açık şeride düşer
      recordFailure(db, admin, devKey ?? ipHash, now, ipHash, lane);
      audit(db, now, { actor: 'anon', action: 'login_fail', target: admin.username, detail: { reason: 'password', lane }, ipHash });
      return { ok: false, lane };
    }
    db.prepare('DELETE FROM admin_login_locks WHERE admin_id = ? AND ip_key_hash = ?').run(admin.id, devKey ?? ipHash);
    audit(db, now, { actor: admin.username, action: 'login_ok', target: admin.username, detail: { lane }, ipHash });
    return { ok: true, lane, admin: { id: admin.id, username: admin.username }, deviceValue: deviceCookieValue(secret, admin, deviceId ?? undefined) };
  })
    .then((r) => ({ lane, ...r }))
    .finally(() => {
      if (!deviceId) publicInflight -= 1;
    });
}

export function dashboard(db) {
  const count = (sql) => db.prepare(sql).get().n;
  return {
    newOrders: count("SELECT COUNT(*) AS n FROM orders WHERE status = 'yeni'"),
    newInquiries: count("SELECT COUNT(*) AS n FROM inquiries WHERE status = 'yeni'"),
    lowStock: db
      .prepare("SELECT id, name, sku, stock FROM products WHERE kind = 'part' AND active = 1 AND stock <= ? ORDER BY stock, id LIMIT 50")
      .all(LOW_STOCK),
  };
}

export function listAllProducts(db) {
  return db
    .prepare(
      `SELECT id, kind, slug, name, sku, price_minor, currency, stock, active, category, summary, description, specs_json, images_json
       FROM products ORDER BY kind, category, id`,
    )
    .all()
    .map(hydrate);
}

// rev: formun yüklendiği andaki sürüm. Arada stok/fiyat değiştiyse (sipariş, iptal, başka yönetici) güncelleme reddedilir.
export function updateProduct(db, { id, rev, priceMinor, stock, active, actor, ipHash, now }) {
  const before = db.prepare('SELECT id, price_minor, stock, active FROM products WHERE id = ?').get(id);
  if (!before) return { notFound: true };
  const res = db
    .prepare('UPDATE products SET price_minor = ?, stock = ?, active = ?, updated_at = ? WHERE id = ? AND rev = ?')
    .run(priceMinor, stock, active ? 1 : 0, iso(now), id, rev);
  if (res.changes !== 1) return { stale: true };
  invalidateNav(db);
  audit(db, now, {
    actor,
    action: 'product_update',
    target: id,
    detail: { price_minor: [before.price_minor, priceMinor], stock: [before.stock, stock], active: [before.active, active ? 1 : 0] },
    ipHash,
  });
  return { ok: true };
}

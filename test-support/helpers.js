import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { createApp, createHttpServer } from '../src/app.js';
import { loadCatalog, seedCatalog } from '../scripts/seed.js';
import { createAdmin } from '../scripts/create-admin.js';

export const FIXTURE_PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test', 'fixtures', 'public');
export const SECRET = 'test-secret-0123456789-abcdefghijklmnopqrstuvwxyz';
export const ADMIN_USER = 'mudur';
export const ADMIN_PASS = 'dogru-parola-2026-x';

// Uygulamayı bellek içi DB ile ve rastgele portta başlatır. Saat enjekte edilir (clock.t).
export async function startApp({ production = false, trustProxy = true, seed = true, admin = false, env = {}, overrides = {}, db: givenDb } = {}) {
  const logs = [];
  const clock = { t: Date.now() };
  const baseEnv = {
    NODE_ENV: production ? 'production' : 'development',
    SESSION_SECRET: SECRET,
    PORT: '0',
    TRUST_PROXY: trustProxy ? '1' : '0',
    ...(production ? { PUBLIC_ORIGIN: 'https://magaza.example' } : {}),
    ...env,
  };
  const config = loadConfig(baseEnv, {
    publicDir: FIXTURE_PUBLIC,
    now: () => clock.t,
    logger: (entry) => logs.push(entry),
    ...overrides,
  });
  const db = givenDb ?? openDb(':memory:');
  if (seed && !givenDb) seedCatalog(db, loadCatalog(), clock.t);
  if (admin && !givenDb) await createAdmin(db, { username: ADMIN_USER, password: ADMIN_PASS, now: clock.t });
  const app = createApp({ db, config });
  const server = createHttpServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  if (!production) {
    config.allowedHosts.add(`127.0.0.1:${port}`);
    config.allowedHosts.add(`localhost:${port}`);
  }
  const base = `http://127.0.0.1:${port}`;
  let n = 0;
  const ctx = {
    base,
    port,
    db,
    config,
    app,
    clock,
    logs,
    advance: (ms) => {
      clock.t += ms;
    },
    // Her istemci kendi çerez kavanozuna ve (TRUST_PROXY=1 iken) kendi IP'sine sahiptir.
    client: (opts = {}) => makeClient(base, { ip: opts.ip ?? `10.${(n >> 8) & 255}.${n & 255}.${(n++ % 200) + 1}`, ...opts }),
    raw: (opts) => rawRequest({ port, ...opts }),
    productId: (sku) => db.prepare('SELECT id FROM products WHERE sku = ?').get(sku).id,
    close: async ({ keepDb = false } = {}) => {
      app.close();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      if (!keepDb && !givenDb) db.close();
    },
  };
  return ctx;
}

export function makeClient(base, { ip, userAgent = 'test-agent/1.0', host } = {}) {
  const jar = new Map();
  async function request(method, p, { form, headers = {}, body, noCookies = false, signal } = {}) {
    const h = { 'user-agent': userAgent, ...(host ? { host } : {}), ...(ip ? { 'x-forwarded-for': ip } : {}), ...headers };
    if (!noCookies && jar.size) h.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    let payload = body;
    if (form) {
      payload = new URLSearchParams(form).toString();
      h['content-type'] = 'application/x-www-form-urlencoded';
    }
    const res = await fetch(base + p, { method, headers: h, body: payload, redirect: 'manual', signal });
    for (const sc of res.headers.getSetCookie()) {
      const [pair] = sc.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i);
      if (/Max-Age=0/i.test(sc)) jar.delete(name);
      else jar.set(name, pair.slice(i + 1));
    }
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, location: res.headers.get('location'), setCookies: res.headers.getSetCookie() };
  }
  return {
    jar,
    ip,
    get: (p, o) => request('GET', p, o),
    post: (p, form, o) => request('POST', p, { ...o, form }),
    request,
    cookie: (name) => jar.get(name),
    setCookie: (name, value) => jar.set(name, value),
  };
}

export const field = (text, name) => {
  const m = new RegExp(`name="${name}" value="([^"]*)"`).exec(text);
  return m ? m[1] : null;
};

// GET sayfa → { csrf, ts, orderKey }
export async function tokens(client, p = '/iletisim') {
  const r = await client.get(p);
  return { status: r.status, csrf: field(r.text, '_csrf'), ts: field(r.text, '_ts'), orderKey: field(r.text, 'order_key'), text: r.text };
}

export function rawRequest({ port, method = 'GET', path: p = '/', headers = {}, body, host = `127.0.0.1:${port}` }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: host, ...headers }, setHost: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

export const VALID_ORDER = {
  name: 'Ayşe Yılmaz',
  phone: '0533 123 45 67',
  delivery: 'magazadan',
  payment: 'magazada',
  consent: '1',
};

// Sepete ekle (CSRF'li) → yanıt
export async function addToCart(client, productId, qty = 1) {
  const t = await tokens(client, '/iletisim');
  return client.post('/sepet/ekle', { _csrf: t.csrf, product_id: productId, qty });
}

// Sepet → ödeme formu → gönderim. { res, t } döner. fields ile alanlar ezilir.
export async function checkout(ctx, client, fields = {}, { wait = 3000 } = {}) {
  const t = await tokens(client, '/siparis');
  ctx.advance(wait);
  const res = await client.post('/siparis', { ...VALID_ORDER, _csrf: t.csrf, _ts: t.ts, order_key: t.orderKey, ...fields });
  return { res, t };
}

export async function adminLogin(ctx, client, { username = ADMIN_USER, password = ADMIN_PASS } = {}) {
  // ziyaretçi belirteci her sayfada aynıdır; oturum açıkken giriş sayfası yönlendirdiği için iletişim sayfasından alınır
  const t = await tokens(client, '/iletisim');
  const res = await client.post('/yonetim/giris', { _csrf: t.csrf, username, password });
  return { res, t };
}

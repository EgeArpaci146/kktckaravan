import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startApp, tokens } from '../test-support/helpers.js';

let ctx;
before(async () => {
  ctx = await startApp();
});
after(async () => {
  await ctx.close();
});

// ── 6. Statik dosyalar ve dizin aşımı ──
test('statik: harita yalnızca izinli uzantılı, noktasız dosyaları sunar; Content-Type listeden gelir', async () => {
  const c = ctx.client();
  const css = await c.get('/site.css');
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /^text\/css/);
  assert.equal(css.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(css.headers.get('etag'));
  assert.ok(css.headers.get('content-security-policy'));
  const nested = await c.get('/assets/app.css');
  assert.equal(nested.status, 200);
  const svg = await c.get('/assets/pic.svg');
  assert.equal(svg.headers.get('content-type'), 'image/svg+xml');
  const again = await c.get('/site.css', { headers: { 'if-none-match': css.headers.get('etag') } });
  assert.equal(again.status, 304);
});

test('statik: prototip .html, noktalı dosya ve harita dışı her şey 404', async () => {
  const c = ctx.client();
  for (const p of ['/index.html', '/.secret.txt', '/assets', '/assets/', '/yok.css', '/design/index.html', '/canary.txt', '/fixtures/canary.txt']) {
    const r = await c.get(p);
    assert.equal(r.status, 404, p);
    assert.ok(!r.text.includes('FIXTURE-HIDDEN'));
  }
});

test('statik: dizin aşımı denemeleri 400/404 verir, dosya içeriği asla dönmez', async () => {
  const paths = [
    '/assets/../server.js',
    '/%2e%2e/package.json',
    '/assets/..%2f..%2f.env',
    '/assets/%00',
    '/.env',
    '/design/index.html',
    '/assets/%252e%252e/server.js',
    '/assets/..\\server.js',
    '/assets/%5c..%5cserver.js',
    '/assets/./../../package.json',
    '/%2e%2e%2f%2e%2e%2fserver.js',
    '//etc/passwd',
    '/assets/..%00/server.js',
  ];
  for (const p of paths) {
    const r = await ctx.raw({ path: p });
    assert.ok([400, 404].includes(r.status), `${p} → ${r.status}`);
    for (const marker of ['createApp', 'CANARY-OUTSIDE', '"name": "kktckaravan"', 'FIXTURE-HIDDEN', 'SESSION_SECRET']) {
      assert.ok(!r.text.includes(marker), `${p} sızdırdı: ${marker}`);
    }
  }
});

test('URL: 2048 karakterden uzun adres 400', async () => {
  const r = await ctx.raw({ path: `/parcalar?q=${'a'.repeat(2100)}` });
  assert.equal(r.status, 400);
});

// ── 8. Gövde sınırları ──
async function postRaw(contentType, body, extraHeaders = {}) {
  const c = ctx.client();
  await tokens(c, '/iletisim');
  return c.request('POST', '/iletisim', { headers: { 'content-type': contentType, ...extraHeaders }, body });
}

test('gövde: 16 KB üstü 413', async () => {
  const r = await postRaw('application/x-www-form-urlencoded', `message=${'x'.repeat(17 * 1024)}`);
  assert.equal(r.status, 413);
});

test('gövde: Content-Length bildirmeyen (chunked) aşırı gövde de 413 ve bağlantı kesilir', async () => {
  const result = await new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: ctx.port, method: 'POST', path: '/iletisim', headers: { 'content-type': 'application/x-www-form-urlencoded', 'transfer-encoding': 'chunked' } },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      },
    );
    req.on('error', (err) => reject(err));
    req.write('a='.padEnd(9000, 'x'));
    req.write('b'.repeat(9000));
    req.end();
  });
  assert.equal(result, 413);
});

test('gövde: JSON ve multipart 415', async () => {
  assert.equal((await postRaw('application/json', '{"a":1}')).status, 415);
  assert.equal((await postRaw('multipart/form-data; boundary=x', '--x--')).status, 415);
  assert.equal((await postRaw('text/plain', 'a=1')).status, 415);
});

test('gövde: 41 alan 400, 40 alan kabul', async () => {
  const many = (n) => Array.from({ length: n }, (_, i) => `f${i}=1`).join('&');
  assert.equal((await postRaw('application/x-www-form-urlencoded', many(41))).status, 400);
  assert.notEqual((await postRaw('application/x-www-form-urlencoded', many(40))).status, 400);
});

test('gövde: yinelenen anahtar 400, NUL baytı 400, denetim karakteri 400', async () => {
  const f = 'application/x-www-form-urlencoded';
  assert.equal((await postRaw(f, 'name=a&name=b')).status, 400);
  assert.equal((await postRaw(f, 'name=a%00b')).status, 400);
  assert.equal((await postRaw(f, 'name=a%1Fb')).status, 400);
  assert.equal((await postRaw(f, Buffer.from([0x6e, 0x3d, 0x00, 0x61]))).status, 400);
});

// ── 9. Hız sınırı ──
test('hız sınırı: sınır + 1. istek 429 + Retry-After; farklı IP etkilenmez', async () => {
  const a = ctx.client({ ip: '198.51.100.7' });
  for (let i = 0; i < 300; i++) {
    const r = await a.get('/healthz');
    assert.equal(r.status, 200, `istek ${i + 1}`);
  }
  const over = await a.get('/healthz');
  assert.equal(over.status, 429);
  assert.ok(Number(over.headers.get('retry-after')) >= 1);
  assert.ok(ctx.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'rate_limited'").get().n >= 1);
  const other = ctx.client({ ip: '198.51.100.8' });
  assert.equal((await other.get('/healthz')).status, 200);
  ctx.advance(61_000);
  assert.equal((await a.get('/healthz')).status, 200);
});

test('hız sınırı: TRUST_PROXY kapalıyken X-Forwarded-For yok sayılır', async () => {
  const off = await startApp({ trustProxy: false });
  try {
    let last;
    for (let i = 0; i < 301; i++) {
      last = await off.client({ ip: `203.0.113.${i % 250}` }).get('/healthz');
    }
    assert.equal(last.status, 429);
  } finally {
    await off.close();
  }
});

test('hız sınırı: kayıt ve iletişim formları 5/10 dk', async () => {
  const c = ctx.client();
  const statuses = [];
  for (let i = 0; i < 6; i++) {
    const t = await tokens(c, '/iletisim');
    ctx.advance(3000);
    const r = await c.post('/iletisim', { _csrf: t.csrf, _ts: t.ts, name: 'Hız Testi', phone: '05331234567', message: 'Merhaba, bilgi almak istiyorum.', consent: '1' });
    statuses.push(r.status);
  }
  assert.deepEqual(statuses, [303, 303, 303, 303, 303, 429]);
});

// ── 11. Başlıklar ──
function nonceOf(csp) {
  return /'nonce-([^']+)'/.exec(csp)[1];
}

test('başlıklar: her yanıtta CSP (nonce her yanıtta farklı), nosniff, frame-ancestors, COOP, Referrer-Policy', async () => {
  const c = ctx.client();
  const seen = new Set();
  for (const p of ['/', '/karavanlar', '/parcalar', '/healthz', '/robots.txt', '/yok-sayfa', '/site.css', '/yonetim/giris']) {
    const r = await c.get(p);
    const csp = r.headers.get('content-security-policy');
    assert.ok(csp, `${p}: CSP yok`);
    const script = /script-src ([^;]+)/.exec(csp)[1];
    assert.ok(!/unsafe-inline|unsafe-eval/.test(script), `${p}: script-src gevşek`);
    assert.ok(!/unsafe-eval/.test(csp));
    assert.ok(csp.includes("frame-ancestors 'none'") && csp.includes("default-src 'none'") && csp.includes("base-uri 'none'") && csp.includes("object-src 'none'"));
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', p);
    assert.equal(r.headers.get('cross-origin-opener-policy'), 'same-origin', p);
    assert.equal(r.headers.get('cross-origin-resource-policy'), 'same-origin', p);
    assert.equal(r.headers.get('x-frame-options'), 'DENY', p);
    assert.match(r.headers.get('permissions-policy'), /camera=\(\)/);
    assert.ok(r.headers.get('referrer-policy'), p);
    assert.ok(r.headers.get('x-request-id'), p);
    assert.ok(!seen.has(nonceOf(csp)), `${p}: nonce tekrarlandı`);
    seen.add(nonceOf(csp));
  }
});

test('başlıklar: HTML no-store; sipariş ve yönetim sayfalarında same-origin (başka sitelere referrer yok); yönetimde noindex', async () => {
  const c = ctx.client();
  assert.equal((await c.get('/')).headers.get('cache-control'), 'no-store');
  assert.equal((await c.get('/')).headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal((await c.get('/siparis')).headers.get('referrer-policy'), 'same-origin');
  const login = await c.get('/yonetim/giris');
  assert.equal(login.headers.get('referrer-policy'), 'same-origin');
  assert.equal(login.headers.get('x-robots-tag'), 'noindex');
  assert.equal(login.headers.get('cache-control'), 'no-store');
  assert.ok(!(await c.get('/')).headers.has('strict-transport-security'));
});

test('başlıklar: ziyaretçi çerezi HttpOnly + SameSite=Lax (geliştirmede Secure/__Host- yok)', async () => {
  const r = await ctx.client().get('/');
  const cookie = r.setCookies.find((s) => s.startsWith('kk_v='));
  assert.ok(cookie);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Path=\//);
  assert.doesNotMatch(cookie, /Secure/);
});

test('başlıklar: üretim kipinde Secure + __Host- + HSTS + upgrade-insecure-requests', async () => {
  const prod = await startApp({ production: true });
  try {
    const r = await prod.raw({ path: '/', host: 'magaza.example' });
    assert.equal(r.status, 200);
    assert.equal(r.headers['strict-transport-security'], 'max-age=31536000; includeSubDomains');
    assert.match(r.headers['content-security-policy'], /upgrade-insecure-requests/);
    const cookie = r.headers['set-cookie'].find((s) => s.startsWith('__Host-kk_v='));
    assert.ok(cookie, 'çerez __Host- önekli olmalı');
    assert.match(cookie, /; Secure/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.doesNotMatch(cookie, /Domain=/);
    const css = await prod.raw({ path: '/site.css', host: 'magaza.example' });
    assert.equal(css.headers['cache-control'], 'public, max-age=3600');
    // Dev hostları üretimde kabul edilmez
    assert.equal((await prod.raw({ path: '/', host: `127.0.0.1:${prod.port}` })).status, 400);
  } finally {
    await prod.close();
  }
});

// ── 12. Host ve yöntem ──
test('Host: yabancı ya da bozuk Host 400', async () => {
  for (const host of ['evil.example', `evil.example:${ctx.port}`, '127.0.0.1.evil.example', 'localhost:1', `127.0.0.1:${ctx.port}@evil.example`]) {
    const r = await ctx.raw({ path: '/', host });
    assert.equal(r.status, 400, host);
  }
  assert.equal((await ctx.raw({ path: '/', host: `localhost:${ctx.port}` })).status, 200);
});

test('yöntem: PUT/DELETE/TRACE/OPTIONS/PATCH 405 + Allow', async () => {
  for (const method of ['PUT', 'DELETE', 'TRACE', 'OPTIONS', 'PATCH']) {
    const r = await ctx.raw({ method, path: '/' });
    assert.equal(r.status, 405, method);
    assert.equal(r.headers.allow, 'GET, HEAD, POST');
  }
  const wrong = await ctx.raw({ method: 'POST', path: '/healthz', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: '' });
  assert.equal(wrong.status, 405);
  assert.match(wrong.headers.allow, /GET/);
  assert.equal((await ctx.raw({ method: 'GET', path: '/sepet/ekle' })).status, 405);
});

test('yöntem: HEAD gövdesiz döner, GET durum değiştirmez', async () => {
  const before = ctx.db.prepare('SELECT (SELECT COUNT(*) FROM carts) AS c, (SELECT COUNT(*) FROM orders) AS o, (SELECT COUNT(*) FROM inquiries) AS i').get();
  const h = await ctx.raw({ method: 'HEAD', path: '/' });
  assert.equal(h.status, 200);
  assert.equal(h.text, '');
  assert.ok(Number(h.headers['content-length']) > 0);
  await ctx.client().get('/sepet');
  await ctx.client().get('/siparis');
  const after2 = ctx.db.prepare('SELECT (SELECT COUNT(*) FROM carts) AS c, (SELECT COUNT(*) FROM orders) AS o, (SELECT COUNT(*) FROM inquiries) AS i').get();
  assert.deepEqual({ ...after2 }, { ...before });
});

// ── 13. Hata sayfaları ──
test('hata: işleyicide atılan hata 500 genel sayfa; yığın/yol/SQL sızmaz, ayrıntı günlüğe gider', async () => {
  const broken = await startApp();
  try {
    broken.db.exec('DROP TABLE order_items; DROP TABLE cart_items; DROP TABLE products;');
    const r = await broken.client().get('/parcalar');
    assert.equal(r.status, 500);
    assert.match(r.text, /Bir şeyler ters gitti/);
    for (const leak of ['no such table', 'products', 'SQLITE', 'node:sqlite', ' at ', 'src/', 'src\\', 'node_modules', 'Error:']) {
      assert.ok(!r.text.includes(leak), `sızıntı: ${leak}`);
    }
    assert.ok(r.headers.get('x-request-id'));
    assert.ok(r.headers.get('content-security-policy'));
    const logged = broken.logs.find((l) => l.level === 'error' && l.id === r.headers.get('x-request-id'));
    assert.ok(logged, 'ayrıntı günlükte olmalı');
    assert.match(logged.message, /no such table/);
  } finally {
    await broken.close();
  }
});

test('hata: bilinmeyen rota 404 genel sayfa, bozuk URL kodlaması 400', async () => {
  const r = await ctx.client().get('/yok-boyle-bir-sayfa');
  assert.equal(r.status, 404);
  assert.match(r.text, /Sayfa bulunamadı/);
  assert.equal((await ctx.raw({ path: '/parcalar/%E0%A4%A' })).status, 400);
  assert.equal((await ctx.client().get('/karavanlar/olmayan-karavan')).status, 404);
});

test('günlük: gövde, telefon ve sorgu metni günlüğe yazılmaz', async () => {
  const c = ctx.client();
  const t = await tokens(c, '/iletisim');
  ctx.advance(3000);
  await c.post('/iletisim', { _csrf: t.csrf, _ts: t.ts, name: 'Gizli Kisi', phone: '05339998877', message: 'cok gizli mesaj icerigi', consent: '1' });
  await c.get('/parcalar?q=arama-sorgusu-gizli');
  const dump = JSON.stringify(ctx.logs);
  for (const secret of ['Gizli Kisi', '05339998877', 'cok gizli mesaj', 'arama-sorgusu-gizli', t.csrf]) {
    assert.ok(!dump.includes(secret), `günlükte: ${secret}`);
  }
  assert.ok(ctx.logs.some((l) => l.method === 'POST' && l.path === '/iletisim' && l.status === 303));
});

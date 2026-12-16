import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { startApp, tokens, addToCart, checkout, adminLogin, field, ADMIN_USER, ADMIN_PASS } from '../test-support/helpers.js';
import { openDb } from '../src/db.js';
import { ROOT } from '../src/config.js';
import { seedCatalog, loadCatalog } from '../scripts/seed.js';
import { placeOrder } from '../src/services/orders.js';
import { createBodyCache } from '../src/security/static.js';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';

let ctx;
before(async () => {
  ctx = await startApp({ admin: true });
});
after(async () => {
  await ctx.close();
});

const count = (sql, ...a) => ctx.db.prepare(sql).get(...a).n;
const stockOf = (sku) => ctx.db.prepare('SELECT stock FROM products WHERE sku = ?').get(sku).stock;

function assertSecurityHeaders(h, where) {
  const get = (k) => (typeof h.get === 'function' ? h.get(k) : h[k.toLowerCase()]);
  const csp = get('content-security-policy');
  assert.ok(csp, `${where}: CSP`);
  assert.ok(!/unsafe-inline|unsafe-eval/.test(/script-src ([^;]+)/.exec(csp)[1]), `${where}: script-src`);
  assert.equal(get('x-content-type-options'), 'nosniff', where);
  assert.equal(get('cross-origin-opener-policy'), 'same-origin', where);
  assert.equal(get('x-frame-options'), 'DENY', where);
  assert.ok(csp.includes("frame-ancestors 'none'"), where);
  assert.ok(get('referrer-policy'), where);
  assert.ok(get('x-request-id'), where);
  assert.ok(get('cache-control'), `${where}: Cache-Control`);
}

// ── 3. 429 denetim kaydı ve saklama süresi ──
test('denetim: 429 aşımında pencere başına tek kayıt; 90 günden eski kayıtlar temizlenir', async () => {
  const c = ctx.client({ ip: '192.0.2.77' });
  const before = count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'rate_limited'");
  let over = 0;
  for (let i = 0; i < 330; i++) if ((await c.get('/healthz')).status === 429) over += 1;
  assert.ok(over >= 30);
  assert.equal(count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'rate_limited'") - before, 1);
  ctx.advance(61_000);
  for (let i = 0; i < 305; i++) await c.get('/healthz');
  assert.equal(count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'rate_limited'") - before, 2, 'yeni pencerede yeni kayıt');

  const old = new Date(ctx.clock.t - 91 * 24 * 3600 * 1000).toISOString();
  const recent = new Date(ctx.clock.t - 89 * 24 * 3600 * 1000).toISOString();
  ctx.db.prepare("INSERT INTO audit_log (at, actor, action) VALUES (?, 'x', 'eski_test'), (?, 'x', 'yeni_test')").run(old, recent);
  ctx.app.cleanup();
  assert.equal(count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'eski_test'"), 0);
  assert.equal(count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'yeni_test'"), 1);
});

// ── 5. Takip kodu: HEAD, ikinci sipariş, süre ──
async function orderWith(c, sku = 'KK-0010') {
  assert.equal((await addToCart(c, ctx.productId(sku), 1)).status, 303);
  const { res } = await checkout(ctx, c);
  assert.equal(res.status, 303);
}
const codeIn = (text) => />([A-Z0-9]{5}-[A-Z0-9]{5})</.exec(text)?.[1];

test('takip kodu: HEAD /siparis/tamam kodu yakmaz; GET sonrası her GET\'te 15 dk görünür; DB\'de düz metin süre sonunda silinir', async () => {
  const c = ctx.client();
  await orderWith(c);
  const head = await c.request('HEAD', '/siparis/tamam');
  assert.equal(head.status, 200);
  assert.equal(head.text, '');
  const first = await c.get('/siparis/tamam');
  const code = codeIn(first.text);
  assert.ok(code, 'HEAD sonrası kod hâlâ gösterilir');
  assert.equal(codeIn((await c.get('/siparis/tamam')).text), code);
  const plain = code.replace('-', '');
  assert.ok(JSON.stringify(ctx.db.prepare('SELECT flash_json FROM visitor_state').all()).includes(plain));
  ctx.advance(16 * 60_000);
  assert.equal(codeIn((await c.get('/siparis/tamam')).text), undefined);
  ctx.app.cleanup();
  assert.ok(!JSON.stringify(ctx.db.prepare('SELECT flash_json FROM visitor_state').all()).includes(plain), 'süresi dolan düz metin kod silindi');
  const row = ctx.db.prepare('SELECT code_hash FROM orders ORDER BY id DESC LIMIT 1').get();
  assert.match(row.code_hash, /^[0-9a-f]{64}$/);
});

test('takip kodu: görülmeden verilen ikinci sipariş birincinin kodunu silmez', async () => {
  const c = ctx.client();
  await orderWith(c, 'KK-0010');
  const firstNo = ctx.db.prepare('SELECT public_no FROM orders ORDER BY id DESC LIMIT 1').get().public_no;
  await orderWith(c, 'KK-0011');
  const secondNo = ctx.db.prepare('SELECT public_no FROM orders ORDER BY id DESC LIMIT 1').get().public_no;
  const page = await c.get('/siparis/tamam');
  assert.ok(page.text.includes(secondNo));
  assert.ok(page.text.includes(firstNo), 'ilk sipariş "diğer siparişler" altında');
  const codes = [...page.text.matchAll(/>([A-Z0-9]{5}-[A-Z0-9]{5})</g)].map((m) => m[1]);
  assert.equal(new Set(codes).size, 2, 'iki ayrı kod');
  // her kod kendi siparişini açar
  const q = ctx.client();
  for (const [no, code] of [[firstNo, codes[1]], [secondNo, codes[0]]]) {
    const t = await tokens(q, '/siparis-takip');
    const r = await q.post('/siparis-takip', { _csrf: t.csrf, order_no: no, code });
    assert.equal(r.status, 200, no);
  }
});

test('takip kodu: rastgeledir (iki sipariş, farklı kod) ve SESSION_SECRET\'tan türetilemez', async () => {
  const c = ctx.client();
  await orderWith(c);
  const a = codeIn((await c.get('/siparis/tamam')).text);
  await orderWith(c);
  const b = codeIn((await c.get('/siparis/tamam')).text);
  assert.notEqual(a, b);
  // eski türetme: HMAC(secret, "track|"+no) → alfabe; kod bununla EŞLEŞMEMELİ
  const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const oldDerive = (no) => {
    const bytes = crypto.createHmac('sha256', ctx.config.secret).update(`track|${no}`).digest();
    return Array.from({ length: 10 }, (_, i) => ALPHABET[bytes[i] % ALPHABET.length]).join('');
  };
  const nos = ctx.db.prepare('SELECT public_no FROM orders ORDER BY id DESC LIMIT 2').all().map((r) => r.public_no);
  for (const [no, code] of [[nos[0], b], [nos[1], a]]) assert.notEqual(code.replace('-', ''), oldDerive(no), 'kod sırdan türetilmiş olmamalı');
  const other = await startApp({ env: { SESSION_SECRET: 'baska-bir-sir-0123456789-abcdefghijklmnopqrstuv' } });
  try {
    assert.ok(other.config.secret !== ctx.config.secret);
    const oc = other.client();
    assert.equal((await addToCart(oc, other.productId('KK-0010'), 1)).status, 303);
    assert.equal((await checkout(other, oc)).res.status, 303);
    assert.match(codeIn((await oc.get('/siparis/tamam')).text), /^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/);
  } finally {
    await other.close();
  }
});

test('HEAD yan etki üretmez: flash tüketilmez, yönetici oturumu yenilenmez', async () => {
  const c = ctx.client();
  const t = await tokens(c, '/iletisim');
  ctx.advance(3000);
  assert.equal((await c.post('/iletisim', { _csrf: t.csrf, _ts: t.ts, name: 'Flash Testi', phone: '05331234567', message: 'Flash iletisi deneme mesajı.', consent: '1' })).status, 303);
  assert.equal((await c.request('HEAD', '/iletisim')).status, 200);
  assert.match((await c.get('/iletisim')).text, /Mesajınız alındı/, 'HEAD flash\'ı tüketmedi');
  assert.ok(!/Mesajınız alındı/.test((await c.get('/iletisim')).text));

  const a = ctx.client();
  assert.equal((await adminLogin(ctx, a)).res.status, 303);
  const seen = () => ctx.db.prepare('SELECT last_seen_at FROM admin_sessions ORDER BY created_at DESC, rowid DESC LIMIT 1').get().last_seen_at;
  const before = seen();
  ctx.advance(5 * 60_000);
  assert.equal((await a.request('HEAD', '/yonetim')).status, 200);
  assert.equal(seen(), before);
  assert.equal((await a.get('/yonetim')).status, 200);
  assert.notEqual(seen(), before);
});

// ── 6. Kod noktası uzunluğu, kısıt hatası → 422 ──
test('astral karakterler: kod noktası sayılır; 😀 tek karakterdir (422), 80 × 😀 geçerlidir, 81 değil; 500 yok', async () => {
  const c1 = ctx.client();
  const post1 = async (extra) => {
    const t = await tokens(c1, '/iletisim');
    ctx.advance(3000);
    return c1.post('/iletisim', { _csrf: t.csrf, _ts: t.ts, phone: '05331234567', message: 'Merhaba, bir mesaj bırakıyorum.', consent: '1', ...extra });
  };
  const one = await post1({ name: '😀' });
  assert.equal(one.status, 422);
  assert.ok(one.text.includes('id="e-name"'));
  assert.equal((await post1({ name: '😀'.repeat(80) })).status, 303);
  assert.equal((await post1({ name: '😀'.repeat(81) })).status, 422);
  const c2 = ctx.client();
  const t = await tokens(c2, '/iletisim');
  ctx.advance(3000);
  assert.equal((await c2.post('/iletisim', { _csrf: t.csrf, _ts: t.ts, name: 'Emoji Kişi', phone: '05331234567', message: '😀'.repeat(10), consent: '1' })).status, 303);
  // sipariş formu
  const s = ctx.client();
  assert.equal((await addToCart(s, ctx.productId('KK-0010'), 1)).status, 303);
  const bad = await checkout(ctx, s, { name: '😀' });
  assert.equal(bad.res.status, 422);
  assert.ok(bad.res.text.includes('id="e-name"'));
  const notes = await checkout(ctx, s, { name: 'Emoji Kişi', notes: '😀'.repeat(500) });
  assert.equal(notes.res.status, 303, '500 emoji not sınırı içinde');
  const s2 = ctx.client();
  assert.equal((await addToCart(s2, ctx.productId('KK-0010'), 1)).status, 303);
  assert.equal((await checkout(ctx, s2, { notes: '😀'.repeat(501) })).res.status, 422);
});

test('kısıt hatası: doğrulamadan geçen ama DB kısıtına takılan girdi 500 değil genel 422 verir', async () => {
  ctx.db.exec("CREATE TRIGGER t_fail_inq BEFORE INSERT ON inquiries BEGIN SELECT RAISE(ABORT, 'CHECK constraint failed: test'); END;");
  ctx.db.exec("CREATE TRIGGER t_fail_ord BEFORE INSERT ON orders BEGIN SELECT RAISE(ABORT, 'CHECK constraint failed: test'); END;");
  try {
    const c = ctx.client();
    const t = await tokens(c, '/iletisim');
    ctx.advance(3000);
    const r = await c.post('/iletisim', { _csrf: t.csrf, _ts: t.ts, name: 'Kısıt Testi', phone: '05331234567', message: 'Kısıt hatası denemesi mesajı.', consent: '1' });
    assert.equal(r.status, 422);
    assert.match(r.text, /kaydedilemedi/);
    assert.ok(!/constraint failed|CHECK constraint|RAISE|trigger/i.test(r.text));
    const car = ctx.client();
    const t2 = await tokens(car, '/iletisim');
    ctx.advance(3000);
    const k = await car.post('/karavanlar/4-yatakli-cekme-karavan/talep', { _csrf: t2.csrf, _ts: t2.ts, name: 'Kısıt Testi', phone: '05331234567', consent: '1' });
    assert.equal(k.status, 422);
    const s = ctx.client();
    assert.equal((await addToCart(s, ctx.productId('KK-0010'), 1)).status, 303);
    const stock = stockOf('KK-0010');
    const o = await checkout(ctx, s);
    assert.equal(o.res.status, 422);
    assert.match(o.res.text, /kaydedilemedi/);
    assert.equal(stockOf('KK-0010'), stock, 'işlem geri alındı');
  } finally {
    ctx.db.exec('DROP TRIGGER t_fail_inq; DROP TRIGGER t_fail_ord;');
  }
});

// ── §6.4 geri alma dalı ──
test('stok: kondisyonlu UPDATE ikinci satırda başarısız olursa tüm sipariş geri alınır', async () => {
  const id1 = ctx.productId('KK-0004');
  const id2 = ctx.productId('KK-0005');
  const c = ctx.client();
  assert.equal((await addToCart(c, id1, 1)).status, 303);
  assert.equal((await addToCart(c, id2, 1)).status, 303);
  const s1 = stockOf('KK-0004');
  const s2 = stockOf('KK-0005');
  const orders = count('SELECT COUNT(*) AS n FROM orders');
  const created = count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'order_created'");
  // Ön kontrolü geçen ama düşümü 0 satır etkileyen ikinci satır (RAISE(IGNORE) satırı atlar)
  ctx.db.exec(`CREATE TRIGGER t_skip2 BEFORE UPDATE OF stock ON products WHEN NEW.id = ${id2} BEGIN SELECT RAISE(IGNORE); END;`);
  try {
    const { res } = await checkout(ctx, c);
    assert.equal(res.status, 422);
    assert.match(res.text, /Stok yetersiz/);
  } finally {
    ctx.db.exec('DROP TRIGGER t_skip2;');
  }
  assert.equal(count('SELECT COUNT(*) AS n FROM orders'), orders, 'sipariş satırı yok');
  assert.equal(stockOf('KK-0004'), s1, 'ilk satırın düşümü geri alındı');
  assert.equal(stockOf('KK-0005'), s2);
  assert.equal(count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'order_created'"), created);
  assert.equal((await c.get('/sepet')).text.includes('Sepetiniz boş'), false, 'sepet korundu');
  // doğrudan servis çağrısı da aynı sonucu verir
  const direct = (visitorHash) => placeOrder(ctx.db, { now: ctx.clock.t, visitorHash, ipHash: 'x'.repeat(32), orderKey: `anahtar-${visitorHash}`, input: { name: 'Doğrudan Servis', phone: '05331234567', email: '', delivery: 'magazadan', address: '', town: '', payment: 'magazada', notes: '' }, site: ctx.config.site });
  assert.equal(direct('a'.repeat(64)).error, 'cart_empty');
});

// ── 7. create-admin boru ile ──
test('create-admin: stdin\'den boru ile parola alınır, yönetici oluşur ve giriş yapar; --update parolayı değiştirir', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-admin-'));
  const file = path.join(dir, 'test.db');
  const run = (args, input) =>
    spawnSync(process.execPath, ['scripts/create-admin.js', ...args], { cwd: ROOT, input, encoding: 'utf8', env: { ...process.env, DB_PATH: file, NODE_ENV: 'development', SESSION_SECRET: '' } });
  let db;
  let app;
  try {
    const created = run(['boru-yonetici'], 'boru-parolasi-12345\n');
    assert.equal(created.status, 0, created.stderr);
    assert.match(created.stdout, /oluşturuldu/);
    const short = run(['baska-yonetici'], 'kisa\n');
    assert.notEqual(short.status, 0);
    assert.match(short.stderr, /12 karakter/);
    assert.notEqual(run(['boru-yonetici'], 'baska-uzun-parola-1\n').status, 0, 'var olan kullanıcı --update ister');
    db = openDb(file);
    seedCatalog(db, loadCatalog());
    app = await startApp({ db });
    const c = app.client();
    assert.equal((await adminLogin(app, c, { username: 'boru-yonetici', password: 'boru-parolasi-12345' })).res.status, 303);
    assert.equal((await c.get('/yonetim')).status, 200);
    const upd = run(['boru-yonetici', '--update'], 'yeni-boru-parolasi-9\r\n');
    assert.equal(upd.status, 0, upd.stderr);
    assert.match(upd.stdout, /güncellendi/);
    const c2 = app.client();
    assert.equal((await adminLogin(app, c2, { username: 'boru-yonetici', password: 'boru-parolasi-12345' })).res.status, 401);
    assert.equal((await adminLogin(app, c2, { username: 'boru-yonetici', password: 'yeni-boru-parolasi-9' })).res.status, 303);
  } finally {
    if (app) await app.close({ keepDb: true });
    db?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── 9. SQLITE_BUSY → 503 ──
test('veritabanı kilitliyse 503 + Retry-After döner ve olay döngüsü uzun süre bloke olmaz', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-busy-'));
  const file = path.join(dir, 'busy.db');
  const db = openDb(file);
  seedCatalog(db, loadCatalog());
  const other = new DatabaseSync(file);
  let app;
  try {
    app = await startApp({ db });
    const c = app.client();
    const t = await tokens(c, '/iletisim');
    other.exec('BEGIN IMMEDIATE'); // başka süreç yazma kilidini tutuyor
    const started = Date.now();
    const r = await c.post('/sepet/ekle', { _csrf: t.csrf, product_id: app.productId('KK-0010'), qty: 1 });
    assert.equal(r.status, 503);
    assert.ok(Number(r.headers.get('retry-after')) >= 1);
    assert.ok(!/locked|SQLITE/i.test(r.text));
    assert.ok(Date.now() - started < 2000, 'busy_timeout kısa');
    assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 250);
    other.exec('ROLLBACK');
    assert.equal((await c.post('/sepet/ekle', { _csrf: t.csrf, product_id: app.productId('KK-0010'), qty: 1 })).status, 303);
  } finally {
    if (app) await app.close({ keepDb: true });
    other.close();
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── 11. Cache-Control ──
test('JSON ve düz metin yanıtlarında da Cache-Control: no-store (statik hariç)', async () => {
  const c = ctx.client();
  const t = await tokens(c, '/iletisim');
  const json = await c.post('/sepet/ekle', { _csrf: t.csrf, product_id: ctx.productId('KK-0010'), qty: 1 }, { headers: { accept: 'application/json' } });
  assert.equal(json.headers.get('content-type'), 'application/json; charset=utf-8');
  for (const r of [json, await c.get('/healthz'), await c.get('/robots.txt'), await c.get('/favicon.svg'), await c.get('/yok-sayfa'), await c.request('HEAD', '/')]) {
    assert.ok(['no-store', 'no-cache'].includes(r.headers.get('cache-control')) && r.headers.get('cache-control') !== undefined);
  }
  for (const r of [json, await c.get('/healthz'), await c.get('/robots.txt')]) assert.equal(r.headers.get('cache-control'), 'no-store');
});

// ── 12. Yarıda kesilen istek günlüğü ──
test('gövdesi yarıda kesilen istek de erişim günlüğüne yazılır', async () => {
  const sock = net.connect(ctx.port, '127.0.0.1');
  await new Promise((r) => sock.once('connect', r));
  sock.write(`POST /iletisim HTTP/1.1\r\nHost: 127.0.0.1:${ctx.port}\r\nContent-Type: application/x-www-form-urlencoded\r\nContent-Length: 500\r\nX-Forwarded-For: 192.0.2.99\r\n\r\nname=yarim`);
  await new Promise((r) => setTimeout(r, 100));
  sock.destroy();
  let entry;
  for (let i = 0; i < 40 && !entry; i++) {
    await new Promise((r) => setTimeout(r, 50));
    entry = ctx.logs.find((l) => l.method === 'POST' && l.path === '/iletisim' && l.status === 0 && l.aborted === true);
  }
  assert.ok(entry, 'kesilen istek günlükte');
});

// ── 13. slug kısıtı ──
test('slug: DB tetikleyicisi geçersiz slug\'ı reddeder; seed betiği de doğrular', () => {
  const now = new Date(ctx.clock.t).toISOString();
  const ins = (slug) => ctx.db.prepare("INSERT INTO products (kind, slug, name, price_minor, currency, stock, created_at, updated_at) VALUES ('part', ?, 'x', 1, 'TRY', 1, ?, ?)").run(slug, now, now);
  for (const bad of ['Büyük', 'a b', 'a/b', 'a"b', "a'b", 'a?b', 'javascript:x']) assert.throws(() => ins(bad), /CHECK/, bad);
  assert.doesNotThrow(() => ins('gecerli-slug-1'));
  assert.throws(() => ctx.db.prepare("UPDATE products SET slug = 'Kötü Slug' WHERE slug = 'gecerli-slug-1'").run(), /CHECK/);
  assert.throws(() => seedCatalog(ctx.db, { products: [{ kind: 'part', slug: 'Kötü/Slug', name: 'x', price_minor: 1, currency: 'TRY', stock: 1 }] }), /Geçersiz slug/);
});

// ── 16. Statik: stat tabanlı ETag, okumadan 304, bellek önbelleği ──
test('statik: 304 dosya okumadan döner, gövde önbellekten gelir, dosya değişince yenilenir', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-static-'));
  fs.writeFileSync(path.join(dir, 'a.css'), 'body{color:red}');
  const app = await startApp({ overrides: { publicDir: dir } });
  const orig = fs.promises.readFile;
  let reads = 0;
  fs.promises.readFile = (...args) => {
    reads += 1;
    return orig(...args);
  };
  try {
    const c = app.client();
    const r1 = await c.get('/a.css');
    assert.equal(r1.status, 200);
    assert.equal(r1.text, 'body{color:red}');
    assert.equal(reads, 1);
    const etag = r1.headers.get('etag');
    const r304 = await c.get('/a.css', { headers: { 'if-none-match': etag } });
    assert.equal(r304.status, 304);
    assertSecurityHeaders(r304.headers, 'statik 304');
    assert.equal(reads, 1, '304 dosya okumadı');
    const r2 = await c.get('/a.css');
    assert.equal(r2.text, 'body{color:red}');
    assert.equal(reads, 1, 'gövde önbellekten geldi');
    fs.writeFileSync(path.join(dir, 'a.css'), 'body{color:blue;margin:0}');
    const r3 = await c.get('/a.css', { headers: { 'if-none-match': etag } });
    assert.equal(r3.status, 200);
    assert.equal(r3.text, 'body{color:blue;margin:0}');
    assert.notEqual(r3.headers.get('etag'), etag);
    assert.equal(reads, 2);
  } finally {
    fs.promises.readFile = orig;
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── 17. clientError ──
test('Node\'un kendi 400 yanıtı da güvenlik başlıkları taşır', async () => {
  const sock = net.connect(ctx.port, '127.0.0.1');
  const chunks = [];
  sock.on('data', (d) => chunks.push(d));
  await new Promise((r) => sock.once('connect', r));
  sock.write('BU GECERLI BIR ISTEK DEGIL\r\n\r\n');
  await new Promise((r) => sock.once('close', r));
  const text = Buffer.concat(chunks).toString();
  assert.match(text, /^HTTP\/1\.1 400/);
  assert.match(text, /X-Content-Type-Options: nosniff/i);
  assert.match(text, /Cache-Control: no-store/i);
  assert.match(text, /Connection: close/i);
});

// ── §6.11 başlıklar: 303, 405, 413, 429, statik 304, üretim yönetici çerezi ──
test('başlıklar: 303, 405, 413, 429 ve statik 304 yanıtlarında da güvenlik başlıkları var', async () => {
  const c = ctx.client();
  assertSecurityHeaders((await c.get('/yonetim')).headers, '303');
  assertSecurityHeaders((await ctx.raw({ method: 'PUT', path: '/' })).headers, '405');
  const big = await c.request('POST', '/iletisim', { headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `m=${'x'.repeat(17000)}` });
  assert.equal(big.status, 413);
  assertSecurityHeaders(big.headers, '413');
  assert.equal(big.headers.get('connection'), 'close');
  const css = await c.get('/site.css');
  const nm = await c.get('/site.css', { headers: { 'if-none-match': css.headers.get('etag') } });
  assert.equal(nm.status, 304);
  assertSecurityHeaders(nm.headers, '304');
  const limited = ctx.client({ ip: '192.0.2.150' });
  let r429;
  for (let i = 0; i < 310 && !r429; i++) {
    const r = await limited.get('/healthz');
    if (r.status === 429) r429 = r;
  }
  assert.ok(r429);
  assertSecurityHeaders(r429.headers, '429');
  assert.ok(r429.headers.get('retry-after'));
});

test('üretim: yönetici çerezi __Host- + Secure + HttpOnly + SameSite=Strict, Domain yok', async () => {
  const prod = await startApp({ production: true, admin: true });
  const host = 'magaza.example';
  try {
    const page = await prod.raw({ path: '/iletisim', host });
    assert.equal(page.status, 200);
    const visitor = page.headers['set-cookie'].find((c) => c.startsWith('__Host-kk_v=')).split(';')[0];
    const csrf = field(page.text, '_csrf');
    const body = new URLSearchParams({ _csrf: csrf, username: ADMIN_USER, password: ADMIN_PASS }).toString();
    const res = await prod.raw({ method: 'POST', path: '/yonetim/giris', host, headers: { cookie: visitor, 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'prod-test' }, body });
    assert.equal(res.status, 303);
    const cookie = res.headers['set-cookie'].find((c) => c.startsWith('__Host-kk_a='));
    assert.ok(cookie, res.headers['set-cookie'].join(' | '));
    assert.match(cookie, /; Secure/);
    assert.match(cookie, /; HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.match(cookie, /Path=\//);
    assert.doesNotMatch(cookie, /Domain=/);
    const dev = res.headers['set-cookie'].find((c) => c.startsWith('__Host-kk_dev='));
    assert.ok(dev, 'cihaz çerezi __Host- önekli');
    assert.match(dev, /; Secure/);
    assert.match(dev, /; HttpOnly/);
    assert.match(dev, /SameSite=Strict/);
    assert.match(dev, /Path=\//);
    assert.match(dev, /Max-Age=15552000/);
    assert.doesNotMatch(dev, /Domain=/);
    assertSecurityHeaders(res.headers, 'üretim 303');
    assert.equal(res.headers['strict-transport-security'], 'max-age=31536000; includeSubDomains');
  } finally {
    await prod.close();
  }
});

// ── Y3: süresi dolan düz metin kodların temizliği ──
test('bakım: süresi dolan düz metin kodlar purgeCodes ve 5 dk\'lık zamanlayıcıyla silinir; secure_delete açık', async () => {
  assert.equal(ctx.db.prepare('PRAGMA secure_delete').get().secure_delete, 1);
  const c = ctx.client();
  await orderWith(c);
  const code = codeIn((await c.get('/siparis/tamam')).text).replace('-', '');
  const holds = () => JSON.stringify(ctx.db.prepare('SELECT flash_json FROM visitor_state').all()).includes(code);
  assert.ok(holds());
  ctx.advance(14 * 60_000);
  ctx.app.purgeCodes();
  assert.ok(holds(), 'süre dolmadan silinmez');
  ctx.advance(2 * 60_000);
  ctx.app.purgeCodes();
  assert.ok(!holds(), 'dolunca silinir');

  const c2 = ctx.client();
  await orderWith(c2);
  const code2 = codeIn((await c2.get('/siparis/tamam')).text).replace('-', '');
  ctx.advance(16 * 60_000);
  assert.ok(JSON.stringify(ctx.db.prepare('SELECT flash_json FROM visitor_state').all()).includes(code2));
  const stop = ctx.app.startMaintenance({ codesMs: 20, cleanupMs: 3_600_000 });
  try {
    await new Promise((r) => setTimeout(r, 200));
  } finally {
    stop();
  }
  assert.ok(!JSON.stringify(ctx.db.prepare('SELECT flash_json FROM visitor_state').all()).includes(code2), 'zamanlayıcı sildi');
});

// ── Y4: statik önbellek toplam sınırı (LRU) ──
test('statik: önbellek toplam bayt sınırını aşmaz, en az kullanılan çıkarılır, sınırdan büyük dosya önbelleğe girmez', async () => {
  const cache = createBodyCache(1000);
  cache.set('a', 'e1', Buffer.alloc(400));
  cache.set('b', 'e1', Buffer.alloc(400));
  assert.ok(cache.get('a', 'e1'));
  cache.set('c', 'e1', Buffer.alloc(400)); // b çıkarılır (a yeni kullanıldı)
  assert.equal(cache.get('b', 'e1'), null);
  assert.ok(cache.get('a', 'e1') && cache.get('c', 'e1'));
  assert.ok(cache.stats().bytes <= 1000);
  cache.set('dev', 'e1', Buffer.alloc(5000));
  assert.equal(cache.get('dev', 'e1'), null);
  assert.equal(cache.get('a', 'baska-etag'), null);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-lru-'));
  for (const n of ['a', 'b', 'c']) fs.writeFileSync(path.join(dir, `${n}.css`), `/*${n}*/${'x'.repeat(390)}`);
  const app = await startApp({ overrides: { publicDir: dir, staticCacheBytes: 1000 } });
  const orig = fs.promises.readFile;
  let reads = 0;
  fs.promises.readFile = (...args) => {
    reads += 1;
    return orig(...args);
  };
  try {
    const c = app.client();
    await c.get('/a.css');
    await c.get('/b.css');
    assert.equal(reads, 2);
    await c.get('/a.css'); // önbellekten; a yeni kullanıldı
    assert.equal(reads, 2);
    await c.get('/c.css'); // toplam 1200 > 1000: b çıkarılır
    assert.equal(reads, 3);
    await c.get('/a.css');
    assert.equal(reads, 3, 'a hâlâ önbellekte');
    await c.get('/b.css');
    assert.equal(reads, 4, 'b çıkarıldığı için diskten okundu');
  } finally {
    fs.promises.readFile = orig;
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── Y5: istemci gittikten sonra bile iç hata günlüğe yazılır ──
test('iç hata, istemci bağlantıyı koparmış olsa da error düzeyinde günlüğe yazılır', async () => {
  const logs = [];
  const config = loadConfig({ NODE_ENV: 'development', SESSION_SECRET: 'y5-secret-0123456789-abcdefghijklmnopqrstuvwxyz', PORT: '0' }, { now: () => Date.now(), logger: (e) => logs.push(e) });
  const db = openDb(':memory:');
  db.exec('DROP TABLE order_items; DROP TABLE cart_items; DROP TABLE products;');
  const app = createApp({ db, config });
  const server = http.createServer((req, res) => {
    res.destroy(); // istemci gitti: yanıt yazılamaz
    app(req, res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  config.allowedHosts.add(`127.0.0.1:${port}`);
  try {
    await new Promise((resolve) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/parcalar', headers: { Host: `127.0.0.1:${port}` } }, (res) => res.resume());
      req.on('error', resolve);
      req.on('close', resolve);
      req.end();
    });
    let entry;
    for (let i = 0; i < 40 && !entry; i++) {
      await new Promise((r) => setTimeout(r, 50));
      entry = logs.find((l) => l.level === 'error' && /no such table/.test(l.message));
    }
    assert.ok(entry, 'iç hata günlüğe yazıldı');
    assert.equal(entry.path, '/parcalar');
    assert.ok(logs.some((l) => l.status === 0 && l.aborted === true), 'erişim günlüğü status 0');
  } finally {
    app.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    db.close();
  }
});

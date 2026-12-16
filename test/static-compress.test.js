import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { startApp } from '../test-support/helpers.js';
import { pickEncoding } from '../src/security/static.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-compress-'));
const BIG_CSS = `${'.kutu { color: #123456; margin: 0 auto; padding: 1rem 2rem; }\n'.repeat(200)}/* büyük */\n`;
fs.writeFileSync(path.join(dir, 'big.css'), BIG_CSS);
fs.writeFileSync(path.join(dir, 'small.css'), 'a{b:c}\n');
fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ liste: Array.from({ length: 300 }, (_, i) => `öğe ${i}`) }));
fs.writeFileSync(path.join(dir, 'pic.webp'), Buffer.alloc(4000, 7));
fs.writeFileSync(path.join(dir, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg">${'<path d="M0 0h10v10z"/>'.repeat(100)}</svg>`);

// Statik harita açılışta kurulur: sınanacak dosyalar sunucudan önce bulunmalı
fs.writeFileSync(path.join(dir, 'live.css'), '.a { x: 1 }\n'.repeat(300));
fs.writeFileSync(path.join(dir, 'broken.css'), '.z { w: 3 }\n'.repeat(300));

let ctx;
before(async () => {
  ctx = await startApp({ overrides: { publicDir: dir } });
});
after(async () => {
  await ctx.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

// Ham baytları koruyan istemci (fetch gövdeyi kendisi açar)
function get(p, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: ctx.port, method, path: p, headers: { host: `127.0.0.1:${ctx.port}`, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}
const decode = (r) => (r.headers['content-encoding'] === 'br' ? zlib.brotliDecompressSync(r.body) : r.headers['content-encoding'] === 'gzip' ? zlib.gunzipSync(r.body) : r.body);

test('br ve gzip istendiğinde sunulur, dosyanın birebir baytlarına açılır; Content-Length kodlanmış uzunluktur', async () => {
  const raw = fs.readFileSync(path.join(dir, 'big.css'));
  for (const [ask, enc] of [['br', 'br'], ['gzip', 'gzip'], ['gzip, br', 'br'], ['br;q=0.5, gzip;q=1', 'gzip'], ['*', 'br']]) {
    const r = await get('/big.css', { headers: { 'accept-encoding': ask } });
    assert.equal(r.status, 200, ask);
    assert.equal(r.headers['content-encoding'], enc, ask);
    assert.deepEqual(decode(r), raw, ask);
    assert.equal(Number(r.headers['content-length']), r.body.length);
    assert.ok(r.body.length < raw.length / 5);
    assert.match(r.headers['content-type'], /^text\/css/);
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.equal(r.headers['cache-control'], 'no-cache');
    assert.equal(r.headers.vary, 'Accept-Encoding');
  }
  for (const p of ['/data.json', '/icon.svg']) {
    const r = await get(p, { headers: { 'accept-encoding': 'br' } });
    assert.equal(r.headers['content-encoding'], 'br', p);
    assert.deepEqual(decode(r), fs.readFileSync(path.join(dir, p.slice(1))));
  }
});

test('kimlik: başlık yok, q=0, bozuk başlık ve hiçbirini kabul etmeyen başlık; Vary yine de var', async () => {
  const raw = fs.readFileSync(path.join(dir, 'big.css'));
  for (const h of [undefined, 'br;q=0, gzip;q=0', 'identity', 'deflate', 'br;q=abc', ';;;', 'br;q=2', 'gz ip', 'x'.repeat(600)]) {
    const r = await get('/big.css', { headers: h === undefined ? {} : { 'accept-encoding': h } });
    assert.equal(r.status, 200, String(h).slice(0, 20));
    assert.equal(r.headers['content-encoding'], undefined, String(h).slice(0, 20));
    assert.equal(r.headers.vary, 'Accept-Encoding');
    assert.deepEqual(r.body, raw);
  }
  assert.equal(pickEncoding('gzip;q=0, br'), 'br');
  assert.equal(pickEncoding('BR;Q=1'), 'br');
  assert.equal(pickEncoding('br;q=0'), null);
  assert.equal(pickEncoding(undefined), null);
});

test('ETag kodlamaya göre farklıdır; her biri kendi değeriyle 304 verir, başka varyantın değeriyle vermez', async () => {
  const id = await get('/big.css');
  const gz = await get('/big.css', { headers: { 'accept-encoding': 'gzip' } });
  const br = await get('/big.css', { headers: { 'accept-encoding': 'br' } });
  const tags = [id.headers.etag, gz.headers.etag, br.headers.etag];
  assert.equal(new Set(tags).size, 3);
  assert.match(gz.headers.etag, /-gz"$/);
  assert.match(br.headers.etag, /-br"$/);
  assert.ok(tags.every((t) => t.startsWith('W/"')));
  for (const [ask, tag] of [[undefined, tags[0]], ['gzip', tags[1]], ['br', tags[2]]]) {
    const r = await get('/big.css', { headers: { 'if-none-match': tag, ...(ask ? { 'accept-encoding': ask } : {}) } });
    assert.equal(r.status, 304, String(ask));
    assert.equal(r.body.length, 0);
    assert.equal(r.headers.vary, 'Accept-Encoding');
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
  }
  const wrong = await get('/big.css', { headers: { 'if-none-match': tags[1], 'accept-encoding': 'br' } });
  assert.equal(wrong.status, 200);
  assert.equal(wrong.headers['content-encoding'], 'br');
});

test('If-None-Match: * mevcut dosyada 304 verir (her varyant), olmayan dosyada 404 kalır', async () => {
  for (const ask of [undefined, 'gzip', 'br']) {
    for (const method of ['GET', 'HEAD']) {
      const r = await get('/big.css', { method, headers: { 'if-none-match': ' * ', ...(ask ? { 'accept-encoding': ask } : {}) } });
      assert.equal(r.status, 304, `${method} ${ask}`);
      assert.equal(r.body.length, 0);
      assert.equal(r.headers.vary, 'Accept-Encoding');
      assert.ok(r.headers.etag.startsWith('W/"'));
      if (ask) assert.match(r.headers.etag, ask === 'br' ? /-br"$/ : /-gz"$/);
    }
  }
  const missing = await get('/yok.css', { headers: { 'if-none-match': '*' } });
  assert.equal(missing.status, 404);
});

test('görseller ve 1 KiB altı dosyalar sıkıştırılmaz; küçük metin dosyasında da Vary var, görselde yok', async () => {
  const img = await get('/pic.webp', { headers: { 'accept-encoding': 'br, gzip' } });
  assert.equal(img.status, 200);
  assert.equal(img.headers['content-encoding'], undefined);
  assert.equal(img.headers.vary, undefined);
  assert.equal(img.body.length, 4000);
  const small = await get('/small.css', { headers: { 'accept-encoding': 'br, gzip' } });
  assert.equal(small.headers['content-encoding'], undefined);
  assert.equal(small.headers.vary, 'Accept-Encoding');
  assert.equal(small.body.toString(), 'a{b:c}\n');
});

test('sunucuda üretilen sayfalar asla sıkıştırılmaz (BREACH)', async () => {
  for (const p of ['/', '/sepet', '/iletisim', '/karavanlar', '/healthz']) {
    const r = await get(p, { headers: { 'accept-encoding': 'br, gzip' } });
    assert.equal(r.status, 200, p);
    assert.equal(r.headers['content-encoding'], undefined, p);
    assert.equal(r.headers.vary, undefined, p);
  }
  const miss = await get('/yok-sayfa', { headers: { 'accept-encoding': 'br, gzip' } });
  assert.equal(miss.status, 404);
  assert.equal(miss.headers['content-encoding'], undefined);
});

test('HEAD başlıkları verir, gövde boştur; Range isteği kimlik kodlamayla yanıtlanır', async () => {
  const head = await get('/big.css', { method: 'HEAD', headers: { 'accept-encoding': 'br' } });
  assert.equal(head.status, 200);
  assert.equal(head.headers['content-encoding'], 'br');
  assert.equal(head.headers.vary, 'Accept-Encoding');
  assert.ok(Number(head.headers['content-length']) > 0);
  assert.equal(head.body.length, 0);
  const ranged = await get('/big.css', { headers: { 'accept-encoding': 'br', range: 'bytes=0-99' } });
  assert.equal(ranged.headers['content-encoding'], undefined);
  assert.equal(ranged.headers.vary, 'Accept-Encoding');
  assert.deepEqual(ranged.body, fs.readFileSync(path.join(dir, 'big.css')));
});

test('dizin aşımı ve bilinmeyen yollar Accept-Encoding ile de eskisi gibi davranır', async () => {
  for (const [p, expected] of [['/%2e%2e/package.json', 400], ['/assets/../server.js', 400], ['/.env', 404], ['/yok.css', 404], ['/big.css/', 404]]) {
    const r = await get(p, { headers: { 'accept-encoding': 'br, gzip' } });
    assert.equal(r.status, expected, p);
    assert.equal(r.headers['content-encoding'], undefined, p);
    assert.ok(!r.body.toString().includes('createApp'));
  }
});

test('dosya değişince yeniden başlatmadan yeni içerik ve yeni ETag; eşzamanlı ilk istekler aynı sonucu verir', async () => {
  const file = path.join(dir, 'live.css');
  const first = await Promise.all(Array.from({ length: 12 }, () => get('/live.css', { headers: { 'accept-encoding': 'br' } })));
  assert.ok(first.every((r) => r.status === 200 && r.headers['content-encoding'] === 'br' && r.headers.etag === first[0].headers.etag));
  assert.ok(first.every((r) => decode(r).toString().startsWith('.a { x: 1 }')));
  assert.ok(first.every((r) => r.body.equals(first[0].body)));
  fs.writeFileSync(file, `${'.b { y: 2 }\n'.repeat(310)}`);
  const second = await get('/live.css', { headers: { 'accept-encoding': 'br', 'if-none-match': first[0].headers.etag } });
  assert.equal(second.status, 200);
  assert.notEqual(second.headers.etag, first[0].headers.etag);
  assert.ok(decode(second).toString().startsWith('.b { y: 2 }'));
});

test('sıkıştırma hatasında kimlik sunulur, bir kez günlüğe yazılır, 500 olmaz', async () => {
  const file = path.join(dir, 'broken.css');
  const original = zlib.gzip;
  zlib.gzip = (_body, _opts, cb) => cb(new Error('yapay sıkıştırma hatası'));
  try {
    const before = ctx.logs.filter((l) => /sıkıştırma başarısız/.test(l.message ?? '')).length;
    for (let i = 0; i < 3; i++) {
      const r = await get('/broken.css', { headers: { 'accept-encoding': 'gzip' } });
      assert.equal(r.status, 200);
      assert.equal(r.headers['content-encoding'], undefined);
      assert.equal(r.headers.vary, 'Accept-Encoding');
      assert.equal(r.body.toString(), fs.readFileSync(file, 'utf8'));
      assert.doesNotMatch(r.headers.etag, /-gz"$/);
    }
    const logged = ctx.logs.filter((l) => /sıkıştırma başarısız/.test(l.message ?? ''));
    assert.equal(logged.length - before, 1);
    assert.equal(logged.at(-1).level, 'warn');
  } finally {
    zlib.gzip = original;
  }
});

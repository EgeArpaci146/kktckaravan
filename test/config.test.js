import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, loadSite, ROOT } from '../src/config.js';
import { createHttpServer } from '../src/app.js';
import { SECRET } from '../test-support/helpers.js';

const PROD = { NODE_ENV: 'production', SESSION_SECRET: SECRET, PUBLIC_ORIGIN: 'https://magaza.example' };

test('ayar: üretimde SESSION_SECRET yoksa loadConfig hata atar', () => {
  assert.throws(() => loadConfig({ ...PROD, SESSION_SECRET: undefined }), /SESSION_SECRET/);
  assert.throws(() => loadConfig({ ...PROD, SESSION_SECRET: '' }), /SESSION_SECRET/);
});

test('ayar: üretimde kısa ya da zayıf SESSION_SECRET reddedilir', () => {
  assert.throws(() => loadConfig({ ...PROD, SESSION_SECRET: 'kisa-sir' }), /32 bayt/);
  assert.throws(() => loadConfig({ ...PROD, SESSION_SECRET: 'a'.repeat(64) }), /zayıf/);
});

test('ayar: üretimde PUBLIC_ORIGIN zorunlu ve https olmalı', () => {
  assert.throws(() => loadConfig({ ...PROD, PUBLIC_ORIGIN: undefined }), /PUBLIC_ORIGIN/);
  assert.throws(() => loadConfig({ ...PROD, PUBLIC_ORIGIN: 'http://magaza.example' }), /https/);
  assert.throws(() => loadConfig({ ...PROD, PUBLIC_ORIGIN: 'https://magaza.example/yol' }), /PUBLIC_ORIGIN/);
});

test('ayar: geçerli üretim ayarı __Host- çerez adlarını ve yalnızca site host\'unu verir', () => {
  const c = loadConfig(PROD);
  assert.equal(c.production, true);
  assert.equal(c.cookies.visitor, '__Host-kk_v');
  assert.equal(c.cookies.admin, '__Host-kk_a');
  assert.deepEqual([...c.allowedHosts], ['magaza.example']);
  assert.equal(c.secret, SECRET);
});

test('ayar: geliştirmede sır yoksa uyarıyla geçici rastgele sır üretilir; koda gömülü sır yok', () => {
  const a = loadConfig({ NODE_ENV: 'development', PORT: '4173' });
  const b = loadConfig({ NODE_ENV: 'development', PORT: '4173' });
  assert.ok(a.secret.length >= 32);
  assert.notEqual(a.secret, b.secret);
  assert.equal(a.warnings.length, 1);
  assert.ok(a.allowedHosts.has('localhost:4173') && a.allowedHosts.has('127.0.0.1:4173'));
  assert.equal(a.trustProxy, false);
});

test('ayar: geliştirmede verilmiş ama zayıf sır yine reddedilir', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'development', SESSION_SECRET: 'zayif' }), /32 bayt/);
});

test('ayar: TRUST_PROXY yalnızca "1" iken açılır; PORT doğrulanır', () => {
  assert.equal(loadConfig({ ...PROD, TRUST_PROXY: '1' }).trustProxy, true);
  assert.equal(loadConfig({ ...PROD, TRUST_PROXY: 'true' }).trustProxy, false);
  assert.throws(() => loadConfig({ ...PROD, PORT: '99999' }), /PORT/);
});

test('sunucu zaman aşımları PLAN 3.1.5 ile aynı (Slowloris); bağlantı denetimi 1 sn\'de bir', () => {
  const server = createHttpServer(() => {});
  assert.equal(server.connectionsCheckingInterval, 1000);
  assert.equal(server.headersTimeout, 10_000);
  assert.equal(server.requestTimeout, 30_000);
  assert.equal(server.keepAliveTimeout, 5_000);
  assert.equal(server.maxRequestsPerSocket, 100);
  server.close();
});

test('ayar: PORT boşsa varsayılana düşer (0 değil); DB_PATH boşsa varsayılan', () => {
  const c = loadConfig({ NODE_ENV: 'development', PORT: '', DB_PATH: '' });
  assert.equal(c.port, 4173);
  assert.match(c.dbPath, /kktckaravan\.db$/);
});

test('ayar: teslimat ücretleri ve pickup_minor açılışta doğrulanır, bozuksa hata atar', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-site-'));
  const good = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'site.json'), 'utf8'));
  const write = (site) => {
    const f = path.join(dir, 'site.json');
    fs.writeFileSync(f, JSON.stringify(site));
    return f;
  };
  try {
    assert.doesNotThrow(() => loadSite(write(good)));
    assert.throws(() => loadSite(write({ ...good, delivery: { ...good.delivery, pickup_minor: -1 } })), /pickup_minor/);
    assert.throws(() => loadSite(write({ ...good, delivery: { ...good.delivery, pickup_minor: '0' } })), /pickup_minor/);
    const noPickup = { ...good, delivery: { ...good.delivery } };
    delete noPickup.delivery.pickup_minor;
    assert.throws(() => loadSite(write(noPickup)), /pickup_minor/);
    assert.throws(() => loadSite(write({ ...good, delivery: { ...good.delivery, fees_minor: { Girne: -5 } } })), /ücreti geçersiz/);
    assert.throws(() => loadSite(write({ ...good, delivery: { ...good.delivery, fees_minor: { Girne: 1.5 } } })), /ücreti geçersiz/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

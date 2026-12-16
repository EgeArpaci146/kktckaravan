import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/helpers.js';
import { PART_CATEGORIES, PAGE_SIZE } from '../src/services/catalog.js';

let ctx;
before(async () => {
  ctx = await startApp();
});
after(async () => {
  await ctx.close();
});

const slugsOf = (text) => [...new Set(text.split('class="plgroup"').slice(1).flatMap((chunk) => [...chunk.split('</ul>')[0].matchAll(/href="\/parcalar\/([a-z0-9-]+)"/g)].map((m) => m[1])))];

test('sayfa boyutu 24: mevcut 18 parça tek sayfaya sığar, sayfalayıcı yoktur', async () => {
  assert.equal(PAGE_SIZE, 24);
  const r = await ctx.client().get('/parcalar');
  assert.equal(slugsOf(r.text).length, 18);
  assert.ok(!/rel="next"/.test(r.text) && !/class="pager"/.test(r.text));
});

test('grup içinde stokta olanlar önce, sonra ad, sonra id; stoksuz parça grubu açmaz', async () => {
  // gaz grubunda adı alfabetik olarak en başta olan bir parçayı stoksuz yap
  ctx.db.prepare("UPDATE products SET stock = 0 WHERE slug = 'gaz-hortumu-1-5-m'").run();
  const r = await ctx.client().get('/parcalar');
  const gaz = r.text.split('class="plgroup"').find((chunk) => chunk.startsWith('><h2>Gaz'));
  const order = [...gaz.matchAll(/href="\/parcalar\/([a-z0-9-]+)"/g)].map((m) => m[1]);
  const unique = [...new Set(order)];
  const stock = Object.fromEntries(ctx.db.prepare("SELECT slug, stock FROM products WHERE category = 'gaz'").all().map((x) => [x.slug, x.stock]));
  const flags = unique.map((s) => stock[s] > 0);
  assert.deepEqual(flags, [...flags].sort((a, b) => Number(b) - Number(a)), 'stokta olanlar önce');
  assert.equal(unique.at(-1), 'gaz-hortumu-1-5-m', 'stoksuz parça sonda');
  ctx.db.prepare("UPDATE products SET stock = 30 WHERE slug = 'gaz-hortumu-1-5-m'").run();
});

test('30 parçalı katalogda 2. sayfa vardır; sıra kararlı, parça atlanmaz ya da tekrarlanmaz', async () => {
  const now = new Date(ctx.clock.t).toISOString();
  for (let i = 0; i < 12; i++) {
    const cat = PART_CATEGORIES[i % PART_CATEGORIES.length].slug;
    ctx.db
      .prepare("INSERT INTO products (kind, slug, name, category, sku, price_minor, currency, stock, active, created_at, updated_at) VALUES ('part', ?, ?, ?, ?, 100, 'TRY', ?, 1, ?, ?)")
      .run(`ek-parca-${i}`, `Ek parça ${i}`, cat, `KK-E${i}`, i % 3 === 0 ? 0 : 4, now, now);
  }
  const total = ctx.db.prepare("SELECT COUNT(*) AS n FROM products WHERE kind = 'part' AND active = 1").get().n;
  assert.equal(total, 30);
  const c = ctx.client();
  const p1 = await c.get('/parcalar');
  const p2 = await c.get('/parcalar?sayfa=2');
  assert.match(p1.text, /rel="next"/);
  assert.match(p2.text, /rel="prev"/);
  const a = slugsOf(p1.text);
  const b = slugsOf(p2.text);
  assert.equal(a.length, 24);
  assert.equal(b.length, 6);
  assert.equal(new Set([...a, ...b]).size, 30, 'tekrar yok');
  const expected = ctx.db.prepare("SELECT slug FROM products WHERE kind = 'part' AND active = 1").all().map((r) => r.slug).sort();
  assert.deepEqual([...a, ...b].sort(), expected, 'atlanan yok');
  // kategori sırası sayfalar boyunca PART_CATEGORIES sırasını izler
  const catIndex = Object.fromEntries(ctx.db.prepare("SELECT slug, category FROM products WHERE kind = 'part'").all().map((r) => [r.slug, PART_CATEGORIES.findIndex((x) => x.slug === r.category)]));
  const seq = [...a, ...b].map((s) => catIndex[s]);
  assert.deepEqual(seq, [...seq].sort((x, y) => x - y));
  // tekrarlı istek aynı sıra
  assert.deepEqual(slugsOf((await c.get('/parcalar')).text), a);
});

test('404 sayfasının üst şeridi normal iç sayfalarla aynı ilçe sayısını gösterir (ayardan, veritabanı olmadan)', async () => {
  const strip = (text) => /<div class="topbar">[\s\S]*?<a href="\/siparis-takip">/.exec(text)?.[0];
  const home = await ctx.client().get('/karavanlar'); // ana sayfada üst şerit yok; normal iç sayfa ile karşılaştırılır
  const missing = await ctx.client().get('/olmayan-sayfa');
  assert.equal(missing.status, 404);
  const towns = Object.keys(ctx.config.site.delivery.fees_minor).length;
  assert.ok(strip(home.text).includes(`${towns} ilçeye teslimat`));
  assert.equal(strip(missing.text), strip(home.text));
});

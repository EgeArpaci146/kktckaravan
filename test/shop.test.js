import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, tokens, addToCart, VALID_ORDER } from '../test-support/helpers.js';

let ctx;
before(async () => {
  ctx = await startApp();
});
after(async () => {
  await ctx.close();
});

const PAYLOADS = ['<script>alert(1)</script>', '"onmouseover="alert(1)', 'javascript:alert(1)', '<img src=x onerror=alert(1)>'];
// javascript: düz metin olarak zararsızdır; tehlike yalnızca URL özniteliğine girmesidir.
const RAW_FORBIDDEN = [PAYLOADS[0], PAYLOADS[1], PAYLOADS[3]];
const orders = () => ctx.db.prepare('SELECT COUNT(*) AS n FROM orders').get().n;
const stockOf = (sku) => ctx.db.prepare('SELECT stock FROM products WHERE sku = ?').get(sku).stock;

function assertNoRaw(text, where) {
  for (const p of RAW_FORBIDDEN) assert.ok(!text.includes(p), `${where}: ham yük çıktıda: ${p}`);
  assert.ok(!text.includes('"onmouseover="'), `${where}: öznitelik kırılması`);
  assert.ok(!/(href|src|action|formaction)="javascript:/i.test(text), `${where}: javascript: bağlantısı`);
  assert.ok(!/<script>alert/i.test(text), `${where}: script`);
}

async function shopper(sku = 'KK-0001', qty = 1, page = '/siparis') {
  const c = ctx.client();
  const add = await addToCart(c, ctx.productId(sku), qty);
  assert.equal(add.status, 303, 'sepete ekleme');
  const t = await tokens(c, page);
  ctx.advance(3000);
  return { c, t };
}
const body = (t, extra = {}) => ({ ...VALID_ORDER, _csrf: t.csrf, _ts: t.ts, order_key: t.orderKey, ...extra });

// ── 1. XSS (herkese açık sayfalar) ──
test('xss: ürün adı, arama sorgusu ve sipariş girdileri herkese açık sayfalarda kaçışlı', async () => {
  const now = new Date(ctx.clock.t).toISOString();
  PAYLOADS.forEach((p, i) => {
    ctx.db
      .prepare(
        `INSERT INTO products (kind, slug, name, summary, description, category, sku, price_minor, currency, stock, active, specs_json, created_at, updated_at)
         VALUES ('part', ?, ?, ?, ?, 'gaz', ?, 1000, 'TRY', 5, 1, ?, ?, ?)`,
      )
      .run(`xss-${i}`, p, p, p, `KK-X${i}`, JSON.stringify({ [p]: p }), now, now);
  });
  const c = ctx.client();
  for (const url of ['/parcalar?kategori=gaz', '/parcalar?q=alert', '/parcalar/xss-0', '/parcalar/xss-1', '/parcalar/xss-2', '/parcalar/xss-3']) {
    const r = await c.get(url);
    assert.equal(r.status, 200, url);
    assertNoRaw(r.text, url);
  }
  assert.match((await c.get('/parcalar/xss-0')).text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);

  for (const p of PAYLOADS) {
    const r = await c.get(`/parcalar?q=${encodeURIComponent(p)}&kategori=${encodeURIComponent(p)}&sayfa=${encodeURIComponent(p)}`);
    assert.equal(r.status, 200);
    assertNoRaw(r.text, `q=${p}`);
    const cars = await c.get(`/karavanlar?yatak=${encodeURIComponent(p)}&siralama=${encodeURIComponent(p)}`);
    assert.equal(cars.status, 200);
    assertNoRaw(cars.text, 'karavanlar');
  }

  // sepet + sipariş formu + sipariş sonrası sayfalar
  const sh = ctx.client();
  assert.equal((await addToCart(sh, ctx.productId('KK-X0'), 1)).status, 303);
  assertNoRaw((await sh.get('/sepet')).text, '/sepet');
  const t = await tokens(sh, '/siparis');
  assertNoRaw(t.text, '/siparis');
  ctx.advance(3000);
  const bad = await sh.post('/siparis', body(t, { name: PAYLOADS[0], phone: 'abc', notes: PAYLOADS[1], address: PAYLOADS[2], email: PAYLOADS[3] }));
  assert.equal(bad.status, 422);
  assertNoRaw(bad.text, '422 yeniden çizim');
  assert.match(bad.text, /&lt;script&gt;/);
  const ok = await sh.post('/siparis', body(t, { name: PAYLOADS[0], notes: PAYLOADS[1] }));
  assert.equal(ok.status, 303);
  const done = await sh.get('/siparis/tamam');
  assertNoRaw(done.text, '/siparis/tamam');
  assert.match(done.text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;|KK-/);

  const form = await tokens(c, '/iletisim');
  ctx.advance(3000);
  const inquiry = await c.post('/iletisim', { _csrf: form.csrf, _ts: form.ts, name: PAYLOADS[0], phone: 'x', message: PAYLOADS[1], consent: '1' });
  assert.equal(inquiry.status, 422);
  assertNoRaw(inquiry.text, '/iletisim 422');
});

test('katalog: karavan sayfaları ve filtreler çalışır, kartta fotoğraf çizilir', async () => {
  const c = ctx.client();
  const list = await c.get('/karavanlar');
  assert.equal(list.status, 200);
  assert.match(list.text, /2 yataklı çekme karavan/);
  assert.match(list.text, /<img src="\/assets\/img\/kk-karavan-2-960\.webp"/);
  const four = await c.get('/karavanlar?yatak=4');
  assert.match(four.text, /4 yataklı çekme karavan/);
  assert.ok(!/2 yataklı çekme karavan/.test(four.text));
  const sorted = await c.get('/karavanlar?siralama=fiyat-azalan');
  assert.ok(sorted.text.indexOf('6 yataklı') < sorted.text.indexOf('2 yataklı'));
  const detail = await c.get('/karavanlar/4-yatakli-cekme-karavan');
  assert.equal(detail.status, 200);
  assert.match(detail.text, /Teknik özellikler/);
  assert.match(detail.text, /£/);
  assert.match(detail.text, /name="_ts"/);
  assert.equal((await c.get('/karavanlar/4-yatakli-cekme-karavan', { headers: {} })).status, 200);
});

test('katalog: parça listesi kategori, arama ve sayfalama', async () => {
  const c = ctx.client();
  const gaz = await c.get('/parcalar?kategori=gaz');
  assert.match(gaz.text, /Gaz regülatörü/);
  assert.ok(!/12 V karavan su pompası/.test(gaz.text));
  const found = await c.get('/parcalar?q=pompas');
  assert.match(found.text, /su pompası/);
  const nowIso = new Date(ctx.clock.t).toISOString();
  for (let i = 0; i < 10; i++) {
    ctx.db.prepare("INSERT INTO products (kind, slug, name, category, sku, price_minor, currency, stock, active, created_at, updated_at) VALUES ('part', ?, ?, 'gaz', ?, 100, 'TRY', 5, 1, ?, ?)").run(`sayfalama-${i}`, `Sayfalama ${i}`, `KK-S${i}`, nowIso, nowIso);
  }
  const p2 = await c.get('/parcalar?sayfa=2');
  assert.equal(p2.status, 200);
  assert.match(p2.text, /Sayfa 2/);
  assert.equal((await c.get('/parcalar?sayfa=9999')).status, 200);
  const none = await c.get('/parcalar?q=yokboyleurun');
  assert.match(none.text, /bulunamadı/);
  const oos = await c.get('/parcalar/ceki-kancasi-kilidi');
  assert.match(oos.text, /stokta yok/i);
  assert.ok(!/action="\/sepet\/ekle"/.test(oos.text), 'stoksuz üründe sepete ekle formu yok');
});

// ── 3. Fiyat oynama ve geçersiz adet ──
test('fiyat: formdaki price/total/currency alanları yok sayılır, toplam DB fiyatından', async () => {
  const c = ctx.client();
  const id = ctx.productId('KK-0004'); // 725,00 TL
  const csrf = (await tokens(c, '/iletisim')).csrf;
  const res = await c.post('/sepet/ekle', { _csrf: csrf, product_id: id, qty: 2, price: 1, total: 1, unit_price_minor: 1, price_minor: 1, currency: 'GBP', name: 'Bedava' });
  assert.equal(res.status, 303);
  const cart = await c.get('/sepet');
  assert.match(cart.text, /1\.450/); // 2 × 725 = 1.450 TL
  assert.ok(!/Bedava/.test(cart.text));
  const t = await tokens(c, '/siparis');
  ctx.advance(3000);
  const ok = await c.post('/siparis', body(t, { price: '1', total: '1', total_minor: '1', subtotal_minor: '1', delivery_minor: '0', unit_price_minor: '1' }));
  assert.equal(ok.status, 303);
  const order = ctx.db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 1').get();
  assert.equal(order.subtotal_minor, 145000);
  assert.equal(order.total_minor, 145000);
  const item = ctx.db.prepare('SELECT * FROM order_items WHERE order_id = ?').get(order.id);
  assert.equal(item.unit_price_minor, 72500);
  assert.equal(item.qty, 2);
  assert.equal(item.line_total_minor, 145000);
});

test('fiyat: geçersiz adetler reddedilir (0, -1, 1.5, 1e9, abc, boş, 21), sepet boş kalır', async () => {
  const c = ctx.client();
  const t = await tokens(c, '/iletisim');
  const id = ctx.productId('KK-0005');
  for (const qty of ['0', '-1', '1.5', '1e9', 'abc', '', '21', '99999999999', ' ', '0x1', '%00']) {
    const r = await c.post('/sepet/ekle', { _csrf: t.csrf, product_id: id, qty });
    assert.equal(r.status, 422, `qty=${JSON.stringify(qty)}`);
  }
  for (const pid of ['abc', '', '-1', '1.5', '0', '99999999999999']) {
    const r = await c.post('/sepet/ekle', { _csrf: t.csrf, product_id: pid, qty: 1 });
    assert.equal(r.status, 422, `product_id=${pid}`);
  }
  assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM cart_items').get().n, 0);
  const json = await c.post('/sepet/ekle', { _csrf: t.csrf, product_id: id, qty: '-1' }, { headers: { accept: 'application/json' } });
  assert.equal(json.status, 422);
  assert.equal(JSON.parse(json.text).ok, false);
});

test('fiyat: karavan, pasif ürün ve stoksuz ürün sepete eklenemez; stoktan fazla eklenemez', async () => {
  const c = ctx.client();
  const t = await tokens(c, '/iletisim');
  const caravan = ctx.db.prepare("SELECT id FROM products WHERE kind = 'caravan' LIMIT 1").get().id;
  assert.equal((await c.post('/sepet/ekle', { _csrf: t.csrf, product_id: caravan, qty: 1 })).status, 422);
  const inactive = ctx.productId('KK-0009');
  ctx.db.prepare('UPDATE products SET active = 0 WHERE id = ?').run(inactive);
  assert.equal((await c.post('/sepet/ekle', { _csrf: t.csrf, product_id: inactive, qty: 1 })).status, 422);
  assert.equal((await c.get('/parcalar/12-v-led-tavan-lambasi')).status, 404);
  assert.equal((await c.post('/sepet/ekle', { _csrf: t.csrf, product_id: ctx.productId('KK-0013'), qty: 1 })).status, 422); // stok 0
  assert.equal((await c.post('/sepet/ekle', { _csrf: t.csrf, product_id: ctx.productId('KK-0006'), qty: 3 })).status, 422); // stok 2
  assert.equal((await c.post('/sepet/ekle', { _csrf: t.csrf, product_id: 987654, qty: 1 })).status, 422);
  assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM cart_items').get().n, 0);
  ctx.db.prepare('UPDATE products SET active = 1 WHERE id = ?').run(inactive);
});

test('sepet: ekle/güncelle/sil, JSON kipi, toplam adet ve en çok 20 adet / 30 kalem', async () => {
  const c = ctx.client();
  const t = await tokens(c, '/iletisim');
  const id = ctx.productId('KK-0010'); // stok 50
  const json = await c.post('/sepet/ekle', { _csrf: t.csrf, product_id: id, qty: 3 }, { headers: { accept: 'application/json' } });
  assert.equal(json.status, 200);
  assert.deepEqual({ ok: JSON.parse(json.text).ok, cartCount: JSON.parse(json.text).cartCount }, { ok: true, cartCount: 3 });
  assert.match(JSON.parse(json.text).message, /sepete eklendi/);
  assert.equal((await c.post('/sepet/ekle', { _csrf: t.csrf, product_id: id, qty: 18 })).status, 422); // 21 > 20
  assert.equal((await c.post('/sepet/guncelle', { _csrf: t.csrf, product_id: id, qty: 5 })).status, 303);
  assert.match((await c.get('/sepet')).text, /value="5"/);
  assert.equal((await c.post('/sepet/guncelle', { _csrf: t.csrf, product_id: id, qty: 21 })).status, 422);
  assert.equal((await c.post('/sepet/guncelle', { _csrf: t.csrf, product_id: ctx.productId('KK-0011'), qty: 1 })).status, 422); // sepette yok
  assert.equal((await c.post('/sepet/guncelle', { _csrf: t.csrf, product_id: id, qty: 0 })).status, 303);
  assert.match((await c.get('/sepet')).text, /Sepetiniz boş/);
  assert.equal((await addToCart(c, id, 1)).status, 303);
  assert.equal((await c.post('/sepet/sil', { _csrf: t.csrf, product_id: id })).status, 303);
  assert.match((await c.get('/sepet')).text, /Sepetiniz boş/);

  const now = new Date(ctx.clock.t).toISOString();
  const ids = [];
  for (let i = 0; i < 31; i++) {
    ids.push(
      Number(
        ctx.db
          .prepare(`INSERT INTO products (kind, slug, name, category, sku, price_minor, currency, stock, active, created_at, updated_at) VALUES ('part', ?, ?, 'gaz', ?, 100, 'TRY', 9, 1, ?, ?)`)
          .run(`toplu-${i}`, `Toplu ${i}`, `KK-T${i}`, now, now).lastInsertRowid,
      ),
    );
  }
  const many = ctx.client();
  const mt = await tokens(many, '/iletisim');
  for (let i = 0; i < 30; i++) assert.equal((await many.post('/sepet/ekle', { _csrf: mt.csrf, product_id: ids[i], qty: 1 })).status, 303);
  assert.equal((await many.post('/sepet/ekle', { _csrf: mt.csrf, product_id: ids[30], qty: 1 })).status, 422);
});

// ── 4. Stok yarışı ──
test('stok: son ürün için iki eşzamanlı sipariş → biri başarılı, diğeri "stok yetersiz"; stok ≥ 0', async () => {
  ctx.db.prepare("UPDATE products SET stock = 1 WHERE sku = 'KK-0006'").run();
  const a = await shopper('KK-0006', 1);
  const b = await shopper('KK-0006', 1);
  const before = orders();
  const [ra, rb] = await Promise.all([a.c.post('/siparis', body(a.t)), b.c.post('/siparis', body(b.t))]);
  const statuses = [ra.status, rb.status].sort();
  assert.deepEqual(statuses, [303, 422]);
  const loser = ra.status === 422 ? ra : rb;
  assert.match(loser.text, /Stokta yok|Stokta en fazla/);
  assert.equal(stockOf('KK-0006'), 0);
  assert.equal(orders(), before + 1);
  assert.ok(ctx.db.prepare('SELECT MIN(stock) AS m FROM products').get().m >= 0);
  assert.equal(ctx.db.prepare("SELECT COUNT(*) AS n FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE p.sku = 'KK-0006'").get().n, 1);
});

test('stok: sipariş adedi stoktan büyükse reddedilir ve stok değişmez', async () => {
  const s = await shopper('KK-0008', 3); // stok 8
  ctx.db.prepare("UPDATE products SET stock = 2 WHERE sku = 'KK-0008'").run();
  const r = await s.c.post('/siparis', body(s.t));
  assert.equal(r.status, 422);
  assert.match(r.text, /en fazla 2 adet/);
  assert.equal(stockOf('KK-0008'), 2);
});

// ── 5. Yineleme güvenliği ──
test('yineleme: aynı order_key iki kez → tek sipariş, stok bir kez düşer', async () => {
  const s = await shopper('KK-0002', 2); // stok 25
  const before = orders();
  const first = await s.c.post('/siparis', body(s.t));
  const second = await s.c.post('/siparis', body(s.t));
  assert.equal(first.status, 303);
  assert.equal(second.status, 303);
  assert.equal(first.location, '/siparis/tamam');
  assert.equal(second.location, '/siparis/tamam');
  assert.equal(orders(), before + 1);
  assert.equal(stockOf('KK-0002'), 23);
  const done = await s.c.get('/siparis/tamam');
  assert.match(done.text, /KK-[A-Z0-9]{8}/);
});

test('yineleme: başka ziyaretçinin order_key\'i geçersiz; boş sepet siparişi sepete yönlendirir', async () => {
  const a = await shopper('KK-0002', 1);
  const b = await shopper('KK-0002', 1);
  const before = orders();
  const r = await b.c.post('/siparis', body(b.t, { order_key: a.t.orderKey }));
  assert.equal(r.status, 422);
  assert.equal(orders(), before);
  const empty = ctx.client();
  assert.equal((await empty.get('/siparis')).location, '/sepet');
  const fresh = await a.c.get('/siparis'); // a'nın sepeti dolu
  assert.equal(fresh.status, 200);
});

// ── 7. SQL enjeksiyonu ──
test('sql: arama ve slug\'da enjeksiyon dizeleri hata sızdırmaz, tablolar sağlam, sonuç doğru', async () => {
  const now = new Date(ctx.clock.t).toISOString();
  for (const [slug, name, sku] of [['yuzde-urun', 'Yüzde%Ürün', 'KK-9001'], ['alt-cizgi-urun', 'Alt_Çizgi Ürün', 'KK-9002']]) {
    ctx.db.prepare(`INSERT INTO products (kind, slug, name, category, sku, price_minor, currency, stock, active, created_at, updated_at) VALUES ('part', ?, ?, 'gaz', ?, 100, 'TRY', 3, 1, ?, ?)`).run(slug, name, sku, now, now);
  }
  const total = ctx.db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  const c = ctx.client();
  const attacks = ["' OR 1=1 --", '" OR ""="', "'; DROP TABLE products; --", '"; DROP TABLE products; --', '%', '_', '\\', "%' ESCAPE '\\", 'a%', '1; SELECT * FROM admins'];
  for (const q of attacks) {
    const r = await c.get(`/parcalar?q=${encodeURIComponent(q)}`);
    assert.equal(r.status, 200, q);
    for (const leak of ['SQLITE', 'syntax error', 'no such', 'near "']) assert.ok(!r.text.includes(leak), `${q}: ${leak}`);
    const n = Number(/<p>(\d+) parça<\/p>/.exec(r.text)?.[1]);
    assert.ok(n < total, `${q}: tüm ürünler döndü`);
  }
  const pct = await c.get(`/parcalar?q=${encodeURIComponent('%')}`);
  assert.match(pct.text, /Yüzde%Ürün/);
  assert.ok(!/Alt_Çizgi/.test(pct.text));
  assert.match(pct.text, /<p>1 parça<\/p>/);
  const us = await c.get(`/parcalar?q=${encodeURIComponent('_')}`);
  assert.match(us.text, /Alt_Çizgi Ürün/);
  assert.match(us.text, /<p>1 parça<\/p>/);
  assert.match((await c.get(`/parcalar?q=${encodeURIComponent("' OR 1=1 --")}`)).text, /<p>0 parça<\/p>/);

  for (const slug of ["' OR 1=1 --", "x' UNION SELECT 1--", '%', 'a;b']) {
    const r = await c.get(`/parcalar/${encodeURIComponent(slug)}`);
    assert.equal(r.status, 404, slug);
    assert.ok(!r.text.includes('SQLITE'));
  }
  for (const v of ["' OR 1=1 --", '__proto__', 'constructor', 'price_minor; DROP TABLE products', 'fiyat-artan,(SELECT 1)']) {
    assert.equal((await c.get(`/karavanlar?siralama=${encodeURIComponent(v)}&yatak=${encodeURIComponent(v)}`)).status, 200, v);
    assert.equal((await c.get(`/parcalar?kategori=${encodeURIComponent(v)}`)).status, 200, v);
  }
  assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM products').get().n, total);
  assert.equal(ctx.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'products'").all().length, 1);
});

// ── 16. Sipariş formu doğrulaması ──
test('doğrulama: sipariş alanı hataları 422 ile kendi alanının altında, yazılanlar korunur', async () => {
  const cases = [
    ['e-name', { name: 'A' }],
    ['e-phone', { phone: '12345' }],
    ['e-phone', { phone: 'abcdefghijk' }],
    ['e-email', { email: 'bozuk-eposta' }],
    ['e-notes', { notes: 'n'.repeat(501) }],
    ['e-consent', { consent: '' }],
    ['e-delivery', { delivery: 'kargo' }],
    ['e-payment', { payment: 'kart' }],
    ['e-address', { delivery: 'adrese', payment: 'havale', town: 'Girne', address: '' }],
    ['e-address', { delivery: 'adrese', payment: 'havale', town: 'Girne', address: 'x'.repeat(201) }],
    ['e-town', { delivery: 'adrese', payment: 'havale', address: 'Atatürk Cad. 12', town: 'Ankara' }],
    ['e-town', { delivery: 'adrese', payment: 'havale', address: 'Atatürk Cad. 12', town: '' }],
    ['e-payment', { delivery: 'magazadan', payment: 'kapida' }],
    ['e-payment', { delivery: 'adrese', payment: 'magazada', address: 'Atatürk Cad. 12', town: 'Girne' }],
  ];
  const before = orders();
  const stock = stockOf('KK-0001');
  for (const [errId, extra] of cases) {
    const s = await shopper('KK-0001', 1);
    const r = await s.c.post('/siparis', body(s.t, { name: 'Zeynep Kaya', ...extra }));
    assert.equal(r.status, 422, JSON.stringify(extra));
    assert.ok(r.text.includes(`id="${errId}"`), `${errId} beklenirdi: ${JSON.stringify(extra)}`);
    if (!('name' in extra)) assert.match(r.text, /value="Zeynep Kaya"/);
  }
  assert.equal(orders(), before);
  assert.equal(stockOf('KK-0001'), stock);
});

test('doğrulama: telefon biçimleri kabul ve normalize; adrese teslim ücreti ilçeden, havale/kapıda/mağazada eşlemesi', async () => {
  const good = [
    [{ phone: '+90 533 123 45 67' }, '+905331234567'],
    [{ phone: '0533 123 45 67' }, '05331234567'],
    [{ phone: '0392 123 45 67', delivery: 'adrese', payment: 'kapida', town: 'Girne', address: 'Atatürk Cad. 12, Daire 3' }, '03921234567'],
    [{ delivery: 'adrese', payment: 'havale', town: 'Lefkoşa', address: 'İnönü Bulvarı 5' }, '05331234567'],
    [{ delivery: 'magazadan', payment: 'havale', email: 'zeynep@ornek.com' }, '05331234567'],
  ];
  for (const [extra, expectedPhone] of good) {
    const s = await shopper('KK-0009', 1);
    const sub = ctx.db.prepare("SELECT price_minor FROM products WHERE sku = 'KK-0009'").get().price_minor;
    const r = await s.c.post('/siparis', body(s.t, extra));
    assert.equal(r.status, 303, JSON.stringify(extra));
    const o = ctx.db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 1').get();
    assert.equal(o.phone, expectedPhone);
    assert.equal(o.status, 'yeni');
    assert.equal(o.subtotal_minor, sub);
    const fees = { Lefkoşa: 15000, Girne: 20000 };
    const expectedFee = extra.delivery === 'adrese' ? fees[extra.town] : 0;
    assert.equal(o.delivery_minor, expectedFee);
    assert.equal(o.total_minor, sub + expectedFee);
    assert.equal(o.address_line, extra.delivery === 'adrese' ? extra.address : null);
    assert.equal(o.currency, 'TRY');
    assert.notEqual(o.code_hash.length, 0);
  }
});

test('doğrulama: sipariş sonrası yönergeler seçime göre değişir; banka bilgisi yoksa uydurulmaz', async () => {
  const s = await shopper('KK-0009', 1);
  const r = await s.c.post('/siparis', body(s.t, { payment: 'havale', delivery: 'magazadan' }));
  assert.equal(r.status, 303);
  const done = await s.c.get('/siparis/tamam');
  assert.match(done.text, /Hesap bilgileri sipariş onayında iletilir/);
  assert.ok(!/IBAN/.test(done.text));
  const k = await shopper('KK-0009', 1);
  await k.c.post('/siparis', body(k.t, { payment: 'kapida', delivery: 'adrese', town: 'Girne', address: 'Atatürk Cad. 12' }));
  assert.match((await k.c.get('/siparis/tamam')).text, /teslim edilirken/);
});

// ── 15. Sipariş sorgulama ──
test('takip: yanlış numara ve yanlış kod aynı yanıtı verir; doğru çift durumu gösterir; kod 15 dk görünür', async () => {
  const s = await shopper('KK-0009', 1);
  assert.equal((await s.c.post('/siparis', body(s.t))).status, 303);
  const done = await s.c.get('/siparis/tamam');
  const no = /KK-[A-Z0-9]{8}/.exec(done.text)[0];
  const code = />([A-Z0-9]{5}-[A-Z0-9]{5})</.exec(done.text)?.[1];
  assert.ok(code, 'takip kodu ilk görüntülemede gösterilir');
  assert.ok(!done.location);

  const again = await s.c.get('/siparis/tamam');
  assert.equal(again.status, 200);
  assert.ok(again.text.includes(code), 'kod 15 dk içinde her GET\'te görünür');
  assert.ok(again.text.includes(no));
  ctx.advance(16 * 60_000);
  const expired = await s.c.get('/siparis/tamam');
  assert.ok(!expired.text.includes(code), 'süre dolunca kod gösterilmez');
  assert.ok(expired.text.includes(no));

  const q = ctx.client();
  const post = async (order_no, c) => {
    const t = await tokens(q, '/siparis-takip');
    return q.post('/siparis-takip', { _csrf: t.csrf, order_no, code: c });
  };
  const wrongNo = await post('KK-ZZZZZZZZ', code);
  const wrongCode = await post(no, 'AAAAA-BBBBB');
  const garbage = await post('', '');
  for (const r of [wrongNo, wrongCode, garbage]) {
    assert.equal(r.status, 422);
    assert.match(r.text, /Sipariş numarası ya da takip kodu hatalı/);
    assert.ok(!r.text.includes('Hazırlanıyor') && !r.text.includes('Yeni</strong>'));
    assert.ok(!r.text.includes(code));
  }
  const errorOf = (r) => /data-form-error>([^<]*)</.exec(r.text)[1];
  assert.equal(errorOf(wrongNo), errorOf(wrongCode));
  assert.equal(errorOf(wrongNo), errorOf(garbage));

  const right = await post(no, code);
  assert.equal(right.status, 200);
  assert.match(right.text, new RegExp(no));
  assert.match(right.text, /Yeni/);
  const lower = await post(no.toLowerCase(), code.toLowerCase().replace('-', ' '));
  assert.equal(lower.status, 200);
  assert.ok(!right.location);
});

test('takip: sorgulama 10/10 dk ile sınırlı; kod DB\'de özet olarak durur', async () => {
  const q = ctx.client();
  const t = await tokens(q, '/siparis-takip');
  const statuses = [];
  for (let i = 0; i < 11; i++) statuses.push((await q.post('/siparis-takip', { _csrf: t.csrf, order_no: 'KK-AAAAAAAA', code: 'BBBBBBBBBB' })).status);
  assert.equal(statuses.filter((s) => s === 429).length, 1);
  assert.equal(statuses[10], 429);
  const row = ctx.db.prepare('SELECT code_hash, public_no FROM orders LIMIT 1').get();
  assert.match(row.code_hash, /^[0-9a-f]{64}$/);
  assert.ok(!row.code_hash.includes(row.public_no));
});

test('sipariş sonrası sayfa gizli bilgiyi URL\'de taşımaz; siparişsiz ziyaretçi yönlendirilir', async () => {
  const fresh = ctx.client();
  const r = await fresh.get('/siparis/tamam');
  assert.equal(r.status, 303);
  const s = await shopper('KK-0009', 1);
  const post = await s.c.post('/siparis', body(s.t));
  assert.equal(post.location, '/siparis/tamam');
  assert.ok(!post.location.includes('?') && !post.location.includes('KK-'));
});

test('talep ve iletişim: kayıtlar durum yeni, IP yalnızca özet olarak saklanır', async () => {
  const c = ctx.client({ ip: '203.0.113.77' });
  const t = await tokens(c, '/iletisim');
  ctx.advance(3000);
  const r = await c.post('/iletisim', { _csrf: t.csrf, _ts: t.ts, name: 'Selin Aksoy', phone: '0392 123 45 67', email: 'selin@ornek.com', message: 'Parça stoğu hakkında bilgi almak istiyorum.', consent: '1' });
  assert.equal(r.status, 303);
  const row = ctx.db.prepare('SELECT * FROM inquiries ORDER BY id DESC LIMIT 1').get();
  assert.equal(row.kind, 'iletisim');
  assert.equal(row.phone, '03921234567');
  assert.equal(row.status, 'yeni');
  assert.match(row.ip_hash, /^[A-Za-z0-9_-]{32}$/);
  assert.ok(!JSON.stringify({ ...row }).includes('203.0.113.77'));
  const flash = await c.get('/iletisim');
  assert.match(flash.text, /Mesajınız alındı/);
  const again = await c.get('/iletisim');
  assert.ok(!/Mesajınız alındı/.test(again.text), 'flash bir kez gösterilir');
  const short = await tokens(c, '/iletisim');
  ctx.advance(3000);
  const bad = await c.post('/iletisim', { _csrf: short.csrf, _ts: short.ts, name: 'Selin', phone: '0392 123 45 67', message: 'kısa', consent: '1' });
  assert.equal(bad.status, 422);
  assert.ok(bad.text.includes('id="e-message"'));
});

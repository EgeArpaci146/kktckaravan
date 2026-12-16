// Gerçek Chromium'un form gönderiminde yolladığı başlıklarla (Sec-Fetch-*, Origin: http://… ya da Origin: null) uçtan uca denemeler.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, tokens, addToCart, field, ADMIN_USER, ADMIN_PASS } from '../test-support/helpers.js';
import { originOk } from '../src/security/origin.js';

let ctx;
before(async () => {
  ctx = await startApp({ admin: true });
});
after(async () => {
  await ctx.close();
});

// variant: 'origin' → Origin: http://host; 'null' → Origin: null (no-referrer'lı belgeden gezinme POST'u)
const browserHeaders = (variant, extra = {}) => ({
  'sec-fetch-site': 'same-origin',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-dest': 'document',
  'sec-fetch-user': '?1',
  origin: variant === 'null' ? 'null' : ctx.base,
  referer: variant === 'null' ? undefined : `${ctx.base}/`,
  ...extra,
});
const send = (c, path, form, variant, extra) => {
  const headers = Object.fromEntries(Object.entries(browserHeaders(variant, extra)).filter(([, v]) => v !== undefined));
  return c.post(path, form, { headers });
};
const VARIANTS = ['origin', 'null'];

async function shopper() {
  const c = ctx.client();
  assert.equal((await addToCart(c, ctx.productId('KK-0010'), 1)).status, 303);
  return c;
}

// ── a. Tüm formlar iki Origin biçimiyle de çalışır, asla 403 vermez ──
for (const variant of VARIANTS) {
  test(`tarayıcı biçimli POST (Origin: ${variant === 'null' ? 'null' : 'http://…'}): sipariş, sepet, takip, iletişim, talep`, async () => {
    // sipariş
    const c = await shopper();
    const t = await tokens(c, '/siparis');
    ctx.advance(3000);
    const order = await send(c, '/siparis', { _csrf: t.csrf, _ts: t.ts, order_key: t.orderKey, name: 'Tarayıcı Testi', phone: '0533 123 45 67', delivery: 'magazadan', payment: 'magazada', consent: '1' }, variant);
    assert.equal(order.status, 303);
    assert.equal(order.location, '/siparis/tamam');

    // sepet güncelle / sil
    const cart = await shopper();
    const page = await cart.get('/sepet');
    const csrf = field(page.text, '_csrf');
    const id = ctx.productId('KK-0010');
    assert.equal((await send(cart, '/sepet/guncelle', { _csrf: csrf, product_id: id, qty: 2 }, variant)).status, 303);
    assert.equal((await send(cart, '/sepet/sil', { _csrf: csrf, product_id: id }, variant)).status, 303);

    // takip (yanlış çift → 422 genel hata, 403 değil)
    const q = ctx.client();
    const tt = await tokens(q, '/siparis-takip');
    assert.equal((await send(q, '/siparis-takip', { _csrf: tt.csrf, order_no: 'KK-AAAAAAAA', code: 'BBBBBBBBBB' }, variant)).status, 422);

    // iletişim ve karavan talebi
    const k = ctx.client();
    const ct = await tokens(k, '/iletisim');
    ctx.advance(3000);
    assert.equal((await send(k, '/iletisim', { _csrf: ct.csrf, _ts: ct.ts, name: 'Tarayıcı Testi', phone: '05331234567', message: 'Tarayıcı biçimli mesaj denemesi.', consent: '1' }, variant)).status, 303);
    const e = ctx.client();
    const et = await tokens(e, '/karavanlar/4-yatakli-cekme-karavan');
    ctx.advance(3000);
    assert.equal((await send(e, '/karavanlar/4-yatakli-cekme-karavan/talep', { _csrf: et.csrf, _ts: et.ts, name: 'Tarayıcı Testi', phone: '05331234567', consent: '1' }, variant)).status, 303);
  });

  test(`tarayıcı biçimli POST (Origin: ${variant === 'null' ? 'null' : 'http://…'}): yönetici girişi, ürün güncelleme, çıkış`, async () => {
    const c = ctx.client();
    const t = await tokens(c, '/yonetim/giris');
    const login = await send(c, '/yonetim/giris', { _csrf: t.csrf, username: ADMIN_USER, password: ADMIN_PASS }, variant);
    assert.equal(login.status, 303);
    assert.equal(login.location, '/yonetim');
    const id = ctx.productId(variant === 'null' ? 'KK-0012' : 'KK-0011');
    const form = await c.get(`/yonetim/urunler/${id}`);
    assert.equal(form.status, 200);
    const stock = ctx.db.prepare('SELECT stock FROM products WHERE id = ?').get(id).stock;
    const upd = await send(c, `/yonetim/urunler/${id}`, { _csrf: field(form.text, '_csrf'), rev: field(form.text, 'rev'), price: '100', stock: String(stock), active: '1' }, variant);
    assert.equal(upd.status, 303);
    const out = await send(c, '/yonetim/cikis', { _csrf: field((await c.get('/yonetim')).text, '_csrf') }, variant);
    assert.equal(out.status, 303);
    assert.equal(out.location, '/yonetim/giris');
  });
}

// ── b. Reddedilmesi gerekenler ──
test('Origin: null yalnızca Sec-Fetch-Site: same-origin ile kabul edilir; diğer her durum ve yabancı Origin 403', async () => {
  const c = ctx.client();
  const t = await tokens(c, '/iletisim');
  const body = (n) => ({ _csrf: t.csrf, _ts: t.ts, name: `Ret Testi ${n}`, phone: '05331234567', message: 'Reddedilmesi gereken deneme mesajı.', consent: '1' });
  ctx.advance(3000);
  const rows = ctx.db.prepare('SELECT COUNT(*) AS n FROM inquiries').get().n;
  const cases = [
    ['null + cross-site', { origin: 'null', 'sec-fetch-site': 'cross-site' }],
    ['null + same-site', { origin: 'null', 'sec-fetch-site': 'same-site' }],
    ['null + none', { origin: 'null', 'sec-fetch-site': 'none' }],
    ['null + başlık yok', { origin: 'null' }],
    ['NULL + same-origin', { origin: 'NULL', 'sec-fetch-site': 'same-origin' }],
    ['Null + same-origin', { origin: 'Null', 'sec-fetch-site': 'same-origin' }],
    ['null + bozuk değer', { origin: 'null', 'sec-fetch-site': 'same-origin, cross-site' }],
    ['yabancı origin + same-origin', { origin: 'https://evil.example', 'sec-fetch-site': 'same-origin' }],
    ['yabancı origin', { origin: 'https://evil.example' }],
    ['gerçek origin + cross-site', { origin: ctx.base, 'sec-fetch-site': 'cross-site' }],
  ];
  for (const [name, headers] of cases) assert.equal((await c.post('/iletisim', body(name), { headers })).status, 403, name);
  assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM inquiries').get().n, rows);
  // kabul edilen biçimler
  assert.equal((await c.post('/iletisim', body('ok-null'), { headers: { origin: 'null', 'sec-fetch-site': 'same-origin' } })).status, 303);
  assert.equal((await c.post('/iletisim', body('ok-yok'), { headers: {} })).status, 303, 'Origin yok: eskisi gibi kabul');
});

test('originOk kuralları (birim)', () => {
  const cfg = { production: false, publicOrigin: null, allowedHosts: new Set(['127.0.0.1:1']) };
  const ok = (h) => originOk(cfg, h);
  assert.equal(ok({}), true);
  assert.equal(ok({ origin: 'http://127.0.0.1:1' }), true);
  assert.equal(ok({ origin: 'http://127.0.0.1:1', 'sec-fetch-site': 'same-origin' }), true);
  assert.equal(ok({ 'sec-fetch-site': 'none' }), true);
  assert.equal(ok({ origin: 'null', 'sec-fetch-site': 'same-origin' }), true);
  assert.equal(ok({ origin: 'NULL', 'sec-fetch-site': 'same-origin' }), false, 'yalnızca tam "null"; büyük harf reddedilir');
  assert.equal(ok({ origin: 'Null', 'sec-fetch-site': 'same-origin' }), false);
  assert.equal(ok({ origin: 'HTTP://127.0.0.1:1', 'sec-fetch-site': 'same-origin' }), true, 'gerçek köken büyük/küçük harfe duyarsız');
  for (const h of [{ origin: 'null' }, { origin: 'null', 'sec-fetch-site': 'cross-site' }, { origin: 'null', 'sec-fetch-site': 'same-site' }, { origin: 'null', 'sec-fetch-site': 'none' }, { origin: 'https://x.example' }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { origin: '' }]) {
    assert.equal(ok(h), false, JSON.stringify(h));
  }
});

// ── c. Referrer-Policy: form içeren hiçbir sayfa no-referrer olmamalı ──
test('form içeren hiçbir HTML sayfa Referrer-Policy: no-referrer ile gelmez; hassas sayfalar same-origin gönderir', async () => {
  const c = await shopper();
  const admin = ctx.client();
  assert.equal((await send(admin, '/yonetim/giris', { _csrf: (await tokens(admin, '/iletisim')).csrf, username: ADMIN_USER, password: ADMIN_PASS }, 'null')).status, 303);
  const pubPages = ['/', '/karavanlar', '/karavanlar/4-yatakli-cekme-karavan', '/parcalar', '/parcalar/12-v-su-pompasi', '/iletisim', '/ziyaret', '/gizlilik', '/kosullar', '/sepet', '/siparis', '/siparis-takip', '/yonetim/giris'];
  const adminPages = ['/yonetim', '/yonetim/siparisler', '/yonetim/talepler', '/yonetim/urunler', `/yonetim/urunler/${ctx.productId('KK-0013')}`];
  const sensitive = (p) => /^\/(siparis|sepet|yonetim)/.test(p);
  const seen = [];
  for (const [client, pages] of [[c, pubPages], [admin, adminPages]]) {
    for (const p of pages) {
      const r = await client.get(p);
      const policy = r.headers.get('referrer-policy');
      seen.push(p);
      if (r.status === 303) continue; // oturumlu yönlendirme (giriş sayfası yönetici için)
      assert.equal(r.status, 200, p);
      if (/<form[^>]*method="post"/i.test(r.text)) assert.notEqual(policy, 'no-referrer', `${p}: form var ama no-referrer`);
      assert.notEqual(policy, 'no-referrer', p);
      assert.equal(policy, sensitive(p) ? 'same-origin' : 'strict-origin-when-cross-origin', p);
    }
  }
  assert.ok(seen.length >= 17);
  const gone = await ctx.client().get('/yok-sayfa-boyle');
  assert.equal(gone.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
});

// ── çift gönderim ──
test('aynı sipariş formunun eşzamanlı iki POST\'u: tek sipariş, ikisi de aynı tamam sayfasına yönlenir', async () => {
  const c = await shopper();
  const t = await tokens(c, '/siparis');
  ctx.advance(3000);
  const stock = ctx.db.prepare("SELECT stock FROM products WHERE sku = 'KK-0010'").get().stock;
  const before = ctx.db.prepare('SELECT COUNT(*) AS n FROM orders').get().n;
  const form = { _csrf: t.csrf, _ts: t.ts, order_key: t.orderKey, name: 'Çift Tıklama', phone: '05331234567', delivery: 'magazadan', payment: 'magazada', consent: '1' };
  const [a, b] = await Promise.all([send(c, '/siparis', form, 'null'), send(c, '/siparis', form, 'null')]);
  assert.equal(a.status, 303);
  assert.equal(b.status, 303);
  assert.equal(a.location, '/siparis/tamam');
  assert.equal(b.location, '/siparis/tamam');
  assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM orders').get().n, before + 1);
  assert.equal(ctx.db.prepare("SELECT stock FROM products WHERE sku = 'KK-0010'").get().stock, stock - 1);
  assert.match((await c.get('/siparis/tamam')).text, /KK-[A-Z0-9]{8}/);
});

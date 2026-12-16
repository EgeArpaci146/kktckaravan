import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../src/config.js';
import { buildCsp } from '../src/security/headers.js';
import { PAGE_SIZE } from '../src/services/catalog.js';
import { nb, specRows } from '../src/views/components.js';
import { startApp, tokens, addToCart, adminLogin, checkout } from '../test-support/helpers.js';

// Gerçek public/ klasörüyle: bağlanan her kit dosyası uygulamadan 200 ile gelmeli.
let ctx;
let admin;
const pages = new Map(); // yol -> { r, view }

const PUBLIC_PATHS = ['/', '/karavanlar', '/karavanlar/4-yatakli-cekme-karavan', '/parcalar', '/parcalar/12-v-su-pompasi', '/sepet', '/iletisim', '/gizlilik', '/kosullar', '/foto-kaynaklari', '/siparis-takip', '/ziyaret', '/yok-sayfa'];

before(async () => {
  ctx = await startApp({ admin: true, overrides: { publicDir: path.join(ROOT, 'public') } });
  const c = ctx.client();
  for (const p of PUBLIC_PATHS) pages.set(p, { r: await c.get(p), view: p === '/' ? 'home' : 'shop' });

  // filtre, arama, sonuçsuz arama, kategori, ikinci sayfa, stokta olmayan parça, karavan talebi 422
  ctx.db.prepare("UPDATE products SET stock = 0 WHERE sku = 'KK-0012'").run();
  const oosSlug = ctx.db.prepare("SELECT slug FROM products WHERE sku = 'KK-0012'").get().slug;
  for (const p of ['/karavanlar?yatak=4', '/karavanlar?yatak=2&siralama=fiyat-azalan', '/karavanlar?yatak=6&siralama=bozuk', '/parcalar?kategori=gaz', '/parcalar?q=pompa', '/parcalar?q=zzzyok', '/parcalar?sayfa=2', `/parcalar/${oosSlug}`]) {
    pages.set(p, { r: await c.get(p), view: 'shop' });
  }
  const cv = await tokens(c, '/karavanlar/4-yatakli-cekme-karavan');
  ctx.advance(3000);
  pages.set('/karavanlar/4-yatakli-cekme-karavan (422)', { r: await c.post('/karavanlar/4-yatakli-cekme-karavan/talep', { _csrf: cv.csrf, _ts: cv.ts, name: '', phone: '1', email: 'x', message: '' }), view: 'shop' });
  const pq = await tokens(c, '/parcalar/12-v-su-pompasi');
  pages.set('/parcalar/12-v-su-pompasi (422)', { r: await c.post('/sepet/ekle', { _csrf: pq.csrf, product_id: ctx.productId('KK-0001'), qty: 'abc' }), view: 'shop' });

  // sepet dolu, ödeme formu, 422, sipariş sonrası ve takip sonucu
  const s = ctx.client();
  await addToCart(s, ctx.productId('KK-0010'), 2);
  pages.set('/sepet (dolu)', { r: await s.get('/sepet'), view: 'shop' });
  pages.set('/siparis', { r: await s.get('/siparis'), view: 'shop' });
  const bad = await checkout(ctx, s, { name: '', phone: '1' });
  assert.equal(bad.res.status, 422);
  pages.set('/siparis (422)', { r: bad.res, view: 'shop' });
  const ok = await checkout(ctx, s);
  assert.equal(ok.res.status, 303);
  const done = await s.get('/siparis/tamam');
  pages.set('/siparis/tamam', { r: done, view: 'shop' });
  const no = /KK-[A-Z0-9]{8}/.exec(done.text)[0];
  const code = />([A-Z0-9]{5}-[A-Z0-9]{5})</.exec(done.text)[1];
  const t = await tokens(s, '/siparis-takip');
  const track = await s.post('/siparis-takip', { _csrf: t.csrf, order_no: no, code });
  assert.equal(track.status, 200);
  pages.set('/siparis-takip (sonuç)', { r: track, view: 'shop' });
  const t2 = await tokens(s, '/siparis-takip');
  pages.set('/siparis-takip (hata)', { r: await s.post('/siparis-takip', { _csrf: t2.csrf, order_no: 'KK-AAAAAAAA', code: 'AAAAA-AAAAA' }), view: 'shop' });
  const t3 = await tokens(s, '/iletisim');
  ctx.advance(3000);
  pages.set('/iletisim (422)', { r: await s.post('/iletisim', { _csrf: t3.csrf, _ts: t3.ts, name: '', phone: '', message: '' }), view: 'shop' });
  const t4 = await tokens(s, '/iletisim');
  ctx.advance(3000);
  await s.post('/iletisim', { _csrf: t4.csrf, _ts: t4.ts, name: 'Deneme Kişi', phone: '0533 123 45 67', message: 'Merhaba, bilgi almak istiyorum.', consent: '1' });

  // yönetim
  admin = ctx.client();
  assert.equal((await adminLogin(ctx, admin)).res.status, 303);
  const orderId = ctx.db.prepare('SELECT id FROM orders ORDER BY id DESC LIMIT 1').get().id;
  const productId = ctx.productId('KK-0010');
  for (const p of ['/yonetim', '/yonetim/siparisler', `/yonetim/siparisler/${orderId}`, '/yonetim/talepler', '/yonetim/urunler', `/yonetim/urunler/${productId}`]) {
    pages.set(p, { r: await admin.get(p), view: 'admin' });
  }
  pages.set('/yonetim/giris', { r: await ctx.client().get('/yonetim/giris'), view: 'admin' });
});

after(async () => {
  await ctx.close();
});

const eachPage = (fn) => {
  for (const [p, page] of pages) fn(p, page);
};

test('tasarım: her sayfa 200/404/422 döner, tek h1 ve html lang="tr" taşır', () => {
  eachPage((p, { r }) => {
    assert.ok([200, 404, 422].includes(r.status), `${p}: ${r.status}`);
    assert.match(r.text, /<html lang="tr" /, p);
    assert.equal((r.text.match(/<h1\b/g) ?? []).length, 1, `${p}: h1 sayısı`);
  });
});

test('tasarım: html özniteliği data-view ve kit değerlerini taşır', () => {
  eachPage((p, { r, view }) => {
    assert.ok(r.text.includes(`data-radius="sharp" data-buttons="arrow" data-motion data-view="${view}"`), `${p}: data-view=${view}`);
  });
  const home = pages.get('/').r.text;
  assert.match(home, /<meta name="site-kind" content="other"><meta name="page-type" content="place"><meta name="page-kind" content="place">/);
  assert.ok(!pages.get('/karavanlar').r.text.includes('name="page-kind"'));
});

test('tasarım: kit stilleri ve /site.css bağlı, bağlı her dosya uygulamadan 200 ile gelir', async () => {
  const kitShop = ['/assets/system.css', '/assets/ui/cards.css', '/assets/motion/motion.css', '/assets/layout/layout.css'];
  const kitHome = ['/assets/system.css', '/assets/ui/cards.css', '/assets/motion/motion.css', '/assets/backgrounds/backgrounds.css', '/assets/layout/layout.css', '/assets/icons/icon.css'];
  const c = ctx.client();
  const seen = new Set();
  for (const [p, { r, view }] of pages) {
    const sheets = [...r.text.matchAll(/<link rel="stylesheet" href="(\/[^"]+)">/g)].map((m) => m[1]);
    const kit = view === 'home' ? kitHome : kitShop;
    assert.deepEqual(sheets.slice(0, kit.length), kit, `${p}: kit sırası`);
    assert.equal(sheets.at(-1), '/site.css', `${p}: site.css son`);
    const assets = [...r.text.matchAll(/<(?:link|script)\b[^>]*\b(?:href|src)="(\/[^"]+)"/g)].map((m) => m[1]);
    for (const a of assets) seen.add(a);
  }
  assert.ok(seen.has('/site.js') && seen.has('/assets/system.js') && seen.has('/assets/motion/motion.js') && seen.has('/assets/layout/layout.js'));
  for (const a of seen) {
    if (a === '/favicon.svg' || a.startsWith('/assets') || a === '/site.css' || a === '/site.js') {
      const res = await c.get(a);
      assert.equal(res.status, 200, a);
    }
  }
});

test('tasarım: satır içi betikler nonce taşır; style= ve on*= yok; iki ana sayfa parçası yalnız ana sayfada, bir kez', () => {
  eachPage((p, { r }) => {
    const nonce = /script-src 'self' 'nonce-([^']+)'/.exec(r.headers.get('content-security-policy'))[1];
    for (const m of r.text.matchAll(/<script\b([^>]*)>/gi)) assert.ok(/\bsrc=/.test(m[1]) || m[1].includes(`nonce="${nonce}"`), `${p}: nonce'suz satır içi betik`);
    for (const m of r.text.matchAll(/<style\b([^>]*)>/gi)) assert.ok(m[1].includes(`nonce="${nonce}"`), `${p}: nonce'suz stil`);
    assert.ok(!/\sstyle\s*=/i.test(r.text), `${p}: style özniteliği`);
    assert.ok(!/\son[a-z]+\s*=/i.test(r.text), `${p}: olay işleyicisi`);
    const enter = (r.text.match(/classList\.add\('m-enter'\)/g) ?? []).length;
    const mo = (r.text.match(/classList\.add\('mo-js'\)/g) ?? []).length;
    assert.equal(enter, p === '/' ? 1 : 0, `${p}: m-enter`);
    assert.equal(mo, p === '/' ? 1 : 0, `${p}: mo-js`);
  });
  const home = pages.get('/').r;
  const nonce = /'nonce-([^']+)'/.exec(home.headers.get('content-security-policy'))[1];
  assert.equal(home.text.split(`<script nonce="${nonce}">`).length - 1, 2);
});

test('tasarım: her img alt, width ve height taşır', () => {
  eachPage((p, { r }) => {
    for (const m of r.text.matchAll(/<img\b([^>]*)>/g)) {
      assert.ok(/\balt="/.test(m[1]), `${p}: alt yok: ${m[0].slice(0, 80)}`);
      assert.ok(/\bwidth="\d+"/.test(m[1]) && /\bheight="\d+"/.test(m[1]), `${p}: boyut yok: ${m[0].slice(0, 80)}`);
    }
  });
  assert.ok((pages.get('/').r.text.match(/<img\b/g) ?? []).length >= 8);
  assert.match(pages.get('/').r.text, /fetchpriority="high"/);
});

test('tasarım: üst menüde beş sayfa bağlantısı var, /# bağlantısı yok; atlama bağlantısı ilk odaklanılan öğedir', () => {
  eachPage((p, { r, view }) => {
    if (view === 'admin') return;
    const header = /<header\b[\s\S]*?<\/header>/.exec(r.text)[0];
    for (const href of ['/karavanlar', '/parcalar', '/ziyaret', '/iletisim', '/sepet']) assert.ok(header.includes(`href="${href}"`), `${p}: ${href}`);
    assert.ok(!/href="\/#/.test(header + (/<footer\b[\s\S]*?<\/footer>/.exec(r.text)?.[0] ?? '')), `${p}: çapa bağlantısı`);
    assert.match(r.text, /<body>\n<header\b[^>]*>\n<a class="skip-link" href="#top"/, `${p}: atlama bağlantısı ilk`);
    assert.ok(r.text.includes('data-cart-count'), `${p}: sepet sayacı`);
    assert.ok(r.text.includes('role="status" aria-live="polite" data-flash'), `${p}: bildirim bölgesi`);
    assert.match(r.text, /Fotoğraflar: Pexels/);
    assert.match(r.text, /href="\/foto-kaynaklari"/);
  });
  assert.match(pages.get('/karavanlar').r.text, /<a class="nav__link" href="\/karavanlar" aria-current="page">/);
  assert.match(pages.get('/sepet').r.text, /class="nav__link nav__cart" href="\/sepet" aria-current="page"/);
});

test('tasarım: yazma formları _csrf taşır; herkese açık formlar _ts ve görünmez bal küpü taşır; POST dışında form yok', () => {
  eachPage((p, { r }) => {
    for (const m of r.text.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)) {
      const attrs = m[1];
      const isGet = /method="get"/i.test(attrs);
      if (isGet) {
        assert.ok(/action="\/(karavanlar|parcalar|yonetim\/siparisler|yonetim\/talepler)"/.test(attrs), `${p}: GET formu`);
        continue;
      }
      assert.ok(/method="post"/.test(attrs), `${p}: form yöntemi`);
      assert.ok(/name="_csrf" value="[A-Za-z0-9_-]{20,}"/.test(m[2]) || (p.startsWith('/yonetim/giris') && /name="_csrf"/.test(m[2])), `${p}: _csrf (${attrs})`);
      if (/action="\/(iletisim|siparis|karavanlar\/[^"]+\/talep)"/.test(attrs)) {
        assert.ok(/name="_ts" value="[^"]+"/.test(m[2]), `${p}: _ts`);
        assert.match(m[2], /<div class="hp" hidden aria-hidden="true"><label>[^<]*<input type="text" name="website" value="" tabindex="-1" autocomplete="off"><\/label><\/div>/, `${p}: bal küpü`);
      }
    }
  });
  const checkoutPage = pages.get('/siparis').r.text;
  assert.match(checkoutPage, /name="order_key" value="[^"]+"/);
  assert.match(checkoutPage, /<form class="formbox" method="post" action="\/siparis" data-checkout data-lock novalidate>|<form class="formbox mt-6" method="post" action="\/siparis" data-checkout data-lock novalidate>/);
  assert.match(checkoutPage, /data-delivery-fields/);
  assert.match(pages.get('/yonetim/giris').r.text, /type="password"[^>]*autocomplete="current-password"/);
  assert.match(pages.get('/yonetim/urunler/' + ctx.productId('KK-0010')).r.text, /name="rev" value="\d+"/);
  assert.match(pages.get('/sepet (dolu)').r.text, /name="product_id" value="\d+"/);
  assert.match(pages.get('/sepet (dolu)').r.text, /class="stepper"><input[^>]*data-min="0" data-max="20"/);
});

test('tasarım: yönetim sayfaları çıkışı POST formu olarak sunar; yönetim menüsü bağlantıları var', () => {
  for (const [p, { r, view }] of pages) {
    if (view !== 'admin' || p === '/yonetim/giris') continue;
    assert.match(r.text, /<form method="post" action="\/yonetim\/cikis"><input type="hidden" name="_csrf" value="[^"]+"><button/, p);
    assert.ok(!/<a [^>]*cikis/.test(r.text), `${p}: çıkış bağlantı olmamalı`);
    for (const href of ['/yonetim', '/yonetim/siparisler', '/yonetim/talepler', '/yonetim/urunler']) assert.ok(r.text.includes(`href="${href}"`), `${p}: ${href}`);
    assert.match(r.text, /<meta name="robots" content="noindex, nofollow">/);
  }
  assert.match(pages.get('/yonetim/giris').r.text, /<meta name="robots" content="noindex, nofollow">/);
});

test('tasarım: takip kodu yalnız sipariş sonrası sayfada metin olarak; URL, bağlantı ya da meta içinde yok', () => {
  const done = pages.get('/siparis/tamam').r.text;
  const code = />([A-Z0-9]{5}-[A-Z0-9]{5})</.exec(done)[1];
  assert.match(done, new RegExp(`<strong>${code}</strong>`));
  assert.ok(!done.includes(`href="/siparis-takip?`));
  assert.ok(!/http-equiv="refresh"/i.test(done));
  for (const [p, { r }] of pages) {
    if (p === '/siparis/tamam') continue;
    assert.ok(!r.text.includes(code), `${p}: kod yok`);
  }
  for (const [, { r }] of pages) assert.ok(!new RegExp(`(href|action|src)="[^"]*${code}`).test(r.text));
});

test('tasarım: noindex bilgisi sepet, sipariş ve takip sayfalarında sürer; ana sayfa dolu ve boş değer sızdırmaz', () => {
  for (const p of ['/sepet', '/siparis', '/siparis/tamam', '/siparis-takip', '/siparis-takip (sonuç)', '/yok-sayfa']) {
    assert.match(pages.get(p).r.text, /<meta name="robots" content="noindex">/, p);
  }
  assert.ok(!/<meta name="robots"/.test(pages.get('/karavanlar').r.text));
  const home = pages.get('/').r.text;
  assert.ok(!/tel:|wa\.me|IBAN|\bnull\b|undefined|NaN/.test(home));
  assert.match(home, /data-assumed="true"/);
});

test('tasarım: CSP başlığı değişmedi (yönerge listesi)', () => {
  const nonce = 'TESTNONCE';
  assert.deepEqual(buildCsp(nonce, false).split('; '), [
    "default-src 'none'",
    `script-src 'self' 'nonce-${nonce}'`,
    `style-src 'self' 'nonce-${nonce}' https://fonts.googleapis.com`,
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:",
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "manifest-src 'self'",
  ]);
  const live = pages.get('/').r.headers.get('content-security-policy').replace(/nonce-[^']+/g, 'nonce-X');
  assert.equal(live, buildCsp('X', false));
});

test('tasarım: yönetim ve mağaza sayfalarında dış bağlantılar rel="noopener noreferrer" taşır', () => {
  eachPage((p, { r }) => {
    for (const m of r.text.matchAll(/<a\b([^>]*\bhref="https?:[^"]+"[^>]*)>/g)) assert.ok(/rel="noopener noreferrer"/.test(m[1]), `${p}: ${m[1]}`);
  });
});

test('tasarım: karavan ve parça liste/ayrıntı sayfaları band, yan menü ve sayaçları gerçek veriyle kurar', () => {
  const list = pages.get('/karavanlar').r.text;
  assert.match(list, /<span class="chip chip--count">3 karavan<\/span>/);
  assert.match(list, /href="\/karavanlar\?yatak=4"/);
  assert.match(list, /<div class="layout"><div class="layout__main">/);
  assert.match(list, /<nav class="sidecard" aria-label="Yatak sayısı">/);
  assert.match(list, /href="\/ziyaret">Ziyaret bilgileri/);
  assert.match(pages.get('/karavanlar?yatak=4').r.text, /<a class="chip" href="\/karavanlar\?yatak=4" aria-current="page">/);
  assert.match(pages.get('/karavanlar?yatak=4').r.text, /<p>1 karavan, 4 yataklı<\/p>/);
  const parts = pages.get('/parcalar').r.text;
  assert.match(parts, /<p>18 parça<\/p>/);
  assert.match(parts, /<a href="\/parcalar" aria-current="page">Tümü<span>18<\/span><\/a>/);
  if (PAGE_SIZE < 18) {
    assert.match(parts, /<nav class="pager" aria-label="Sayfalar, Sayfa 1 \/ 2">/);
    assert.match(pages.get('/parcalar?sayfa=2').r.text, /Sayfa 2/);
  }
  const gaz = pages.get('/parcalar?kategori=gaz').r.text;
  assert.match(gaz, /<a href="\/parcalar\?kategori=gaz" aria-current="page">Gaz<span>3<\/span><\/a>/);
  assert.match(gaz, /<p>3 parça<\/p>/);
  assert.equal((gaz.match(/<form method="post" action="\/sepet\/ekle" data-add>/g) ?? []).length, 3);
  const none = pages.get('/parcalar?q=zzzyok').r.text;
  assert.match(none, /data-variant="empty-result"/);
  assert.match(none, /<p>0 parça<\/p>/);
  assert.ok(!/data-add/.test(none));
  const detail = pages.get('/parcalar/12-v-su-pompasi').r.text;
  assert.match(detail, /<a href="\/parcalar\?kategori=su-ve-tesisat" aria-current="true">Su ve tesisat<span>3<\/span><\/a>/);
  assert.match(detail, /data-add/);
  assert.match(detail, /class="stepper"><input id="f-qty"[^>]*data-min="1" data-max="\d+"/);
  const car = pages.get('/karavanlar/4-yatakli-cekme-karavan').r.text;
  assert.match(car, /<a href="\/karavanlar\/4-yatakli-cekme-karavan" aria-current="page">4 yataklı<span>/);
  assert.match(car, /name="_ts" value="[^"]+"/);
  assert.match(car, /<h2 id="ozellik-h" class="h-card">Teknik özellikler<\/h2>/);
});

test('tasarım: stokta olmayan parçada sepete ekleme formu yok, stok durumu görünür', () => {
  const oos = pages.get([...pages.keys()].find((k) => k.startsWith('/parcalar/') && !k.includes('pompasi') && !k.includes('422'))).r.text;
  assert.match(oos, /class="stock stock--out">Stokta yok</);
  assert.ok(!/action="\/sepet\/ekle"/.test(oos));
  const listAll = pages.get('/parcalar').r.text + pages.get('/parcalar?sayfa=2').r.text;
  assert.match(listAll, /class="stock stock--out">Stokta yok</);
  assert.match(listAll, /class="stock stock--low">Son \d adet</);
});

test('tasarım: ziyaret sayfası veri şeklini korur: dört details, varsayım işareti, yan menü sayaçları', () => {
  const v = pages.get('/ziyaret').r.text;
  assert.equal((v.match(/<details>/g) ?? []).length, 4);
  assert.match(v, /<dl class="hours" data-assumed="true">/);
  assert.match(v, /<dl class="fees fees--wide" data-assumed="true">/);
  assert.match(v, /<span>3<\/span><\/a><\/li><li><a href="\/parcalar">Parçalar<span>18<\/span>/);
});

test('tasarım: ana sayfa parça blokları ilk iki gerçek kategoriyi (en az 3 yayında parça) gösterir', async () => {
  const home = pages.get('/').r.text;
  assert.match(home, /<h3 class="rows__title">Su ve tesisat parçaları<\/h3>/);
  assert.match(home, /<h3 class="rows__title">Gaz parçaları<\/h3>/);
  assert.ok(!/Öne çıkan parçalar|Diğer parçalar/.test(home));
  assert.match(home, /href="\/parcalar\?kategori=su-ve-tesisat">Tüm su ve tesisat parçaları</);
  assert.match(home, /href="\/parcalar\?kategori=gaz">Tüm gaz parçaları</);
  const rows = (home.match(/class="rows__name" href="\/parcalar\/[a-z0-9-]+"/g) ?? []).length;
  assert.equal(rows, 6);
  // 3'ten az parçası olan kategori atlanır: su-ve-tesisat'ta yalnız 2 parça bırak
  const keep = ctx.db.prepare("SELECT id FROM products WHERE category = 'su-ve-tesisat' AND kind = 'part' ORDER BY id").all();
  ctx.db.prepare('UPDATE products SET active = 0 WHERE id = ?').run(keep[0].id);
  const { invalidateNav, homePartGroups } = await import('../src/services/catalog.js');
  invalidateNav(ctx.db);
  const groups = homePartGroups(ctx.db);
  assert.deepEqual(groups.map((g) => g.slug), ['gaz', 'elektrik']);
  assert.ok(groups.every((g) => g.items.length >= 3 && g.items.length <= 4 && g.items.every((p) => p.category === g.slug && p.active === 1)));
  const live = await ctx.client().get('/');
  assert.match(live.text, /<h3 class="rows__title">Elektrik parçaları<\/h3>/);
  assert.ok(!/<h3 class="rows__title">Su ve tesisat parçaları<\/h3>/.test(live.text));
  ctx.db.prepare('UPDATE products SET active = 1 WHERE id = ?').run(keep[0].id);
  invalidateNav(ctx.db);
});

test('tasarım: 422 hata özeti her alan hatasını bir kez özette, bir kez alanın altında listeler', () => {
  for (const p of ['/iletisim (422)', '/karavanlar/4-yatakli-cekme-karavan (422)', '/siparis (422)', '/parcalar/12-v-su-pompasi (422)']) {
    const { r } = pages.get(p);
    assert.equal(r.status, 422, p);
    const summary = /<div class="notice notice--error" id="hata-ozeti" role="alert" tabindex="-1">([\s\S]*?)<\/div>/.exec(r.text);
    assert.ok(summary, `${p}: özet`);
    assert.equal((r.text.match(/id="hata-ozeti"/g) ?? []).length, 1);
    const items = [...summary[1].matchAll(/<li><a href="#f-([a-z_]+)">([^<]+)<\/a><\/li>/g)];
    assert.ok(items.length >= 1, p);
    for (const [, name, text] of items) {
      assert.equal((r.text.match(new RegExp(`<p class="field__error" id="e-${name}" data-field-error>${text}</p>`, 'g')) ?? []).length, 1, `${p}: ${name} alan altı`);
      assert.equal((r.text.split(`>${text}<`).length - 1), 2, `${p}: ${name} metni iki kez`);
      assert.ok(r.text.includes(`id="f-${name}"`), `${p}: #f-${name} hedefi`);
      assert.ok(new RegExp(`id="f-${name}"[^>]*aria-invalid="true"|aria-invalid="true"[^>]*id="f-${name}"|id="f-${name}">`).test(r.text), `${p}: aria-invalid ${name}`);
    }
    // alan altı her hata özette de var
    const under = [...r.text.matchAll(/<p class="field__error" id="e-([a-z_]+)" data-field-error>/g)].map((m) => m[1]);
    assert.deepEqual(under.sort(), items.map((m) => m[1]).sort(), `${p}: kümeler eşit`);
  }
  // hatasız sayfada özet yok; giriş sayfasında yalnız tekdüze ileti
  assert.ok(!/hata-ozeti/.test(pages.get('/iletisim').r.text));
  assert.ok(!/hata-ozeti/.test(pages.get('/yonetim/giris').r.text));
});

test('tasarım: form[data-add] düğmeleri yalnız düz metin taşır ("Sepete ekle"); ürün adı aria-label\'da', () => {
  for (const p of ['/parcalar', '/parcalar?kategori=gaz', '/parcalar/12-v-su-pompasi']) {
    const text = pages.get(p).r.text;
    const forms = [...text.matchAll(/<form\b[^>]*\bdata-add\b[^>]*>([\s\S]*?)<\/form>/g)];
    assert.ok(forms.length >= 1, p);
    for (const [, inner] of forms) {
      const btn = /<button\b([^>]*type="submit"[^>]*)>([\s\S]*?)<\/button>/.exec(inner);
      assert.ok(btn, p);
      assert.equal(btn[2], 'Sepete ekle', `${p}: düğme içeriği düz metin`);
      assert.ok(!/</.test(btn[2]));
      if (p === '/parcalar') {
        const label = /aria-label="(Sepete ekle: [^"]+)"/.exec(btn[1]);
        assert.ok(label, 'aria-label');
        const name = /name="product_id" value="(\d+)"/.exec(inner)[1];
        const prod = ctx.db.prepare('SELECT name FROM products WHERE id = ?').get(Number(name)).name;
        assert.ok(label[1].replace(/\u00A0/g, ' ').includes(prod.replace(/&/g, '&amp;')), `${label[1]} ~ ${prod}`);
      }
    }
  }
});

test('raw() kuralı: src/views altında her raw( çağrısının argümanı düz tek tırnaklı dizge sabitidir', () => {
  // Kural: raw( ardından yalnız boşluk ve tek tırnaklı, ${ ve + içermeyen bir dizge, sonra (varsa sondaki virgülle) ) gelir; değişken/birleştirme/şablon yasak.
  // İstisna gerekirse dosya + satır içeriğiyle aşağıdaki listeye yazılır (şu an boş).
  const ALLOW = [];
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name));
      else if (e.name.endsWith('.js')) files.push(path.join(d, e.name));
    }
  };
  walk(path.join(ROOT, 'src', 'views'));
  assert.ok(files.length >= 20);
  const bad = [];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/\braw\(/g)) {
      const rest = src.slice(m.index);
      if (/^raw\(\s*'(?:[^'\\\n$+]|\\.)*'\s*,?\s*\)/.test(rest)) continue;
      const line = src.slice(0, m.index).split('\n').length;
      const text = src.split('\n')[line - 1].trim();
      if (ALLOW.some((a) => f.endsWith(a.file) && text.includes(a.text))) continue;
      bad.push(`${path.relative(ROOT, f)}:${line}: ${text.slice(0, 80)}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('tasarım: ayrıntı sayfaları .layout--detail sırası: detail-top (varsa), buybox yan sütunu, detail-rest içinde side-below', () => {
  const pick = (html, cls) => {
    // üst düzey çocukları sırayla: <div class="detail-top">, <aside class="side-col">, <div class="detail-rest">
    const body = /<div class="layout layout--detail">([\s\S]*)<\/div>\s*<\/div><\/section>/.exec(html)?.[1];
    assert.ok(body, 'layout--detail');
    return [...body.matchAll(/<(div class="detail-top"|aside class="side-col"|div class="detail-rest")/g)].map((m) => m[1]);
  };
  const car = pages.get('/karavanlar/4-yatakli-cekme-karavan').r.text;
  assert.deepEqual(pick(car), ['div class="detail-top"', 'aside class="side-col"', 'div class="detail-rest"']);
  const part = pages.get('/parcalar/12-v-su-pompasi').r.text;
  assert.deepEqual(pick(part), ['aside class="side-col"', 'div class="detail-rest"']);
  assert.ok(!part.includes('detail-top'));
  for (const html of [car, part]) {
    assert.ok(!/class="main-col/.test(html.split('<main')[1].split('</main>')[0]));
    const aside = /<aside class="side-col"[^>]*>([\s\S]*?)<\/aside>/.exec(html)[1];
    assert.ok(!/sidecard|side-below/.test(aside), 'yan sütunda yalnız buybox');
    assert.match(aside, /^\s*<div class="buybox">/);
    const rest = /<div class="detail-rest">([\s\S]*)$/.exec(html)[1];
    const below = /<div class="side-below">([\s\S]*?)<\/div><\/div>\s*<\/div>/.exec(rest);
    assert.ok(below, 'side-below detail-rest içinde');
    assert.match(below[1], /<nav class="sidecard" aria-label="(Karavanlar|Kategoriler)">/);
    assert.match(below[1], /class="sidecard sidecard--help"/);
    assert.ok(html.indexOf('class="buybox"') < html.indexOf('class="specs"'), 'buybox özelliklerden önce');
  }
  // galeri: ilk kare eager + fetchpriority; tek görselde yan kare yok, çok görselde var
  assert.match(car, /<figure class="gallery__main"><img [^>]*sizes="\(max-width: 1023px\) 100vw, 690px"[^>]*loading="eager" fetchpriority="high"/);
  const one = pages.get('/karavanlar/4-yatakli-cekme-karavan').r.text;
  const sides = (one.match(/class="gallery__side"/g) ?? []).length;
  assert.equal((one.match(/class="gallery__main"/g) ?? []).length, 1);
  const imgCount = (one.match(/<figure class="gallery__(?:main|side)"/g) ?? []).length;
  assert.equal(imgCount, 1 + sides);
});

test('tasarım: karavan galerisi tek görselde yalnız gallery__main, birden çoksa gallery__side da çizer', async () => {
  const id = ctx.db.prepare("SELECT id, images_json FROM products WHERE slug = '2-yatakli-cekme-karavan'").get();
  const imgs = JSON.parse(id.images_json);
  const c = ctx.client();
  const many = (await c.get('/karavanlar/2-yatakli-cekme-karavan')).text;
  assert.equal((many.match(/class="gallery__side"/g) ?? []).length, imgs.length - 1);
  ctx.db.prepare('UPDATE products SET images_json = ? WHERE id = ?').run(JSON.stringify(imgs.slice(0, 1)), id.id);
  const single = (await c.get('/karavanlar/2-yatakli-cekme-karavan')).text;
  assert.ok(single.includes('class="gallery__main"') && !single.includes('gallery__side'));
  ctx.db.prepare('UPDATE products SET images_json = ? WHERE id = ?').run('[]', id.id);
  const none = (await c.get('/karavanlar/2-yatakli-cekme-karavan')).text;
  assert.ok(!none.includes('detail-top'));
  ctx.db.prepare('UPDATE products SET images_json = ? WHERE id = ?').run(id.images_json, id.id);
});

test('tasarım: telefon eylem çubuğu: iki eylem, kendine bağlanmaz, sipariş sayfalarında yok', () => {
  const bar = (p) => /<nav class="actionbar"[^>]*>([\s\S]*?)<\/nav>/.exec(pages.get(p).r.text)?.[1];
  for (const p of ['/parcalar', '/karavanlar/4-yatakli-cekme-karavan', '/parcalar/12-v-su-pompasi', '/iletisim']) {
    assert.match(bar(p), /<a class="btn btn--primary" href="\/karavanlar">Karavanları gör<\/a>/, p);
    assert.match(bar(p), /<a class="btn btn--secondary" href="\/sepet">Sepet<span class="cart-count" data-cart-count[^>]*>/, p);
  }
  assert.match(bar('/karavanlar'), /<a class="btn btn--primary" href="\/parcalar">Parçaları gör<\/a>/);
  assert.ok(!/href="\/karavanlar"/.test(bar('/karavanlar')));
  assert.ok(!/href="\/sepet"/.test(bar('/sepet')) && /href="\/karavanlar"/.test(bar('/sepet')));
  assert.equal(bar('/siparis'), undefined);
  assert.equal(bar('/siparis/tamam'), undefined);
  assert.equal((bar('/').match(/<a /g) ?? []).length, 1);
});

test('tasarım: ana sayfa bölüm bağlantıları "Tüm …" sözcüğünü kullanır (düğmelerden ayrı)', () => {
  const home = pages.get('/').r.text;
  assert.match(home, /<a class="link" href="\/karavanlar">Tüm karavanlar<\/a>/);
  assert.match(home, /<a class="link" href="\/parcalar">Tüm parçalar<\/a>/);
});

test('tasarım: atlama bağlantısı header içindeki ilk öğedir (mağaza, yönetim, giriş)', () => {
  for (const p of ['/', '/karavanlar', '/yonetim', '/yonetim/giris']) {
    assert.match(pages.get(p).r.text, /<header class="nav[^"]*">\n<a class="skip-link" href="#top" data-skip>Ana içeriğe geç<\/a>\n<div class="wrap nav__bar">/, p);
    assert.equal((pages.get(p).r.text.match(/class="skip-link"/g) ?? []).length, 1);
    assert.ok(pages.get(p).r.text.includes('<main id="top">'));
  }
});

test('tasarım: paylaşım etiketleri yalnız herkese açık sayfalarda', () => {
  for (const p of ['/', '/karavanlar', '/iletisim']) {
    const t = pages.get(p).r.text;
    assert.match(t, /<meta property="og:image" content="\/share\.jpg">/, p);
    assert.match(t, /<meta property="og:image:width" content="1440"><meta property="og:image:height" content="900">/);
    assert.match(t, /<meta name="twitter:card" content="summary_large_image">/);
  }
  for (const p of ['/sepet', '/siparis', '/siparis/tamam', '/siparis-takip', '/yonetim/giris', '/yonetim']) {
    assert.ok(!/og:image|twitter:card|og:title/.test(pages.get(p).r.text), p);
  }
  assert.ok(!/content="https?:\/\/[^"]*share/.test(pages.get('/').r.text));
});

test('nb(): sayı ile birim ve "40 × 40" ölçüsü U+00A0 ile bağlanır; ASCII boşluk kalmaz', () => {
  const N = '\u00A0';
  const cases = [
    ['Gaz hortumu 1,5 m', `Gaz hortumu 1,5${N}m`],
    ['12 V karavan su pompası', `12${N}V karavan su pompası`],
    ['Gaz regülatörü 30 mbar', `Gaz regülatörü 30${N}mbar`],
    ['Temiz su bidonu 20 L', `Temiz su bidonu 20${N}L`],
    ['2,5 kg ve 750 g', `2,5${N}kg ve 750${N}g`],
    ['13 pin soket, 4 adet', `13${N}pin soket, 4${N}adet`],
    ['Ölçü 40 × 40 mm', `Ölçü 40${N}×${N}40${N}mm`],
    ['40×40', `40${N}×${N}40`],
    ['16 A ve 100 W', `16${N}A ve 100${N}W`],
    ['5 metre', '5 metre'],
    ['3 mm2 kablo', '3 mm2 kablo'],
    ['Yatak 2 Model', 'Yatak 2 Model'],
    ['&<>"', '&<>"'],
  ];
  for (const [i, o] of cases) assert.equal(nb(i), o, i);
  assert.equal(nb(undefined), undefined);
  assert.ok(!nb('1,5 m').includes('&nbsp;'));
});

test('tasarım: ana sayfada sayı ile birim arasında ASCII boşluk kalmaz; gerçek verinin adı bağlanmış', () => {
  const home = pages.get('/').r.text;
  const names = ctx.db.prepare("SELECT name FROM products WHERE kind = 'part' AND name LIKE '% m' OR name LIKE '% V %' LIMIT 1").get();
  assert.ok(names);
  const list = pages.get('/parcalar').r.text;
  assert.match(list, /1,5\u00A0m/);
  assert.match(list, /12\u00A0V/);
  assert.ok(!/1,5 m\b/.test(list));
  assert.match(home, /\d,\d\u00A0m<\/dd>/);
});

test('tasarım: ana sayfa grup etiketleri h3 başlık, #ada bölümünde ziyaret bağlantısı, ziyaret başlığı "Mağaza ziyareti"', () => {
  const home = pages.get('/').r.text;
  assert.equal((home.match(/<h3 class="rows__title">/g) ?? []).length, 2);
  assert.ok(!/class="t-label">(Su ve tesisat|Gaz)/.test(home));
  const ada = /<section class="section" id="ada"[\s\S]*?<\/section>/.exec(home)[0];
  assert.match(ada, /<a class="link" href="\/ziyaret">Ziyaret bilgileri<\/a>/);
  assert.match(home, /<h2 id="visit-h">Mağaza ziyareti<\/h2>/);
  const levels = [...home.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i] - levels[i - 1] <= 1, 'başlık sırası');
});

const text = (p) => pages.get(p).r.text;

test('5. geçiş A/D: ana sayfa grup başlıkları ürün adı taşır; /iletisim, /ziyaret, /sepet metinleri', () => {
  assert.match(text('/'), /<h3 class="rows__title">Su ve tesisat parçaları<\/h3>/);
  assert.match(text('/'), /<h3 class="rows__title">Gaz parçaları<\/h3>/);
  const contact = text('/iletisim');
  assert.match(contact, /mağaza sizi telefonla arar/);
  assert.ok(!/chip chip--count">\d+ ilçeye teslimat/.test(contact));
  assert.match(contact, />Mesajı gönder<\/button>/);
  const visit = text('/ziyaret');
  assert.ok(!/Kuzey Kıbrıs\./.test(visit.split('band__lead">')[1].split('</p>')[0]));
  for (const label of ['Havale\u00A0/\u00A0EFT', 'Kapıda ödeme', 'Mağazada ödeme']) assert.ok(visit.includes(`<span class="chip chip--count">${label}</span>`), label);
  assert.ok(!/Havale\/EFT|Havale \/ EFT/.test(visit));
  assert.match(text('/sepet (dolu)'), /<h2 id="ozet-h">Sepet özeti<\/h2>/);
  assert.match(text('/siparis'), /<h2 id="ozet-h">Sipariş özeti<\/h2>/);
  const checkout = text('/siparis');
  assert.equal((checkout.match(/[Kk]art bilgisi/g) ?? []).length, 1);
  assert.ok(!/sipariş sonrası ve onayda/.test(checkout + text('/kosullar')));
  assert.match(text('/siparis'), /sipariş onayında iletilir/);
  assert.equal((text('/').match(/Sepetiniz boş/g) ?? []).length, 0);
  assert.equal((text('/sepet').match(/boş/g) ?? []).length, 1);
});

test('5. geçiş: sayılar ve sayfa başlıkları', () => {
  assert.deepEqual(specRows({ specs: { bos_agirlik_kg: 1380, yil: 2019, uzunluk_m: 4.2 } }).map((r) => r.value), ['1.380', '2019', '4,2']);
  assert.match(text('/parcalar?q=pompa'), /<title>Parçalar: “pompa” araması · /);
  assert.match(text('/parcalar'), /<title>Parçalar · /);
  assert.match(text('/parcalar?kategori=gaz'), /<title>Gaz · /);
});

test('5. geçiş B1/B4/B5: karavan sayfalarında karavan kartı, bant sınıfı, yatak kenar menüsü', () => {
  for (const p of ['/karavanlar', '/karavanlar/4-yatakli-cekme-karavan']) {
    const t = text(p);
    assert.match(t, /<div class="sidecard sidecard--help"><h2>Karavan talebi<\/h2><p>Talep bırakın, mağaza sizi telefonla arar; karavanı yerinde görürsünüz\. Karavan fiyatları sterlin \(£\) olarak verilir\.<\/p><a class="link" href="\/ziyaret">Ziyaret bilgileri<\/a><\/div>/);
    const side = t.split('<main')[1];
    assert.ok(!/ilçeye teslimat:|Ödeme:/.test(side), p);
  }
  assert.match(text('/parcalar'), /sidecard--help"><h2>Teslim ve ödeme<\/h2>/);
  assert.match(text('/karavanlar'), /<section class="page-band ground-brand band--list"/);
  assert.match(text('/parcalar'), /<section class="page-band ground-brand band--list"/);
  assert.ok(!/band--list/.test(text('/')) && !/band--list/.test(text('/sepet')));
  assert.equal((text('/parcalar').match(/<a class="chip" href="\/parcalar\?kategori=/g) ?? []).length, 6);
  const bed = text('/karavanlar');
  assert.match(bed, /<nav class="sidecard" aria-label="Yatak sayısı"><h2>Yatak sayısı<\/h2><ul class="sidelist"><li><a href="\/karavanlar" aria-current="true">Tümü<span>3<\/span><\/a><\/li><li><a href="\/karavanlar\?yatak=2">2 yataklı<span>1<\/span><\/a><\/li>/);
  assert.match(text('/karavanlar?yatak=4'), /<a href="\/karavanlar\?yatak=4" aria-current="true">4 yataklı<span>1<\/span>/);
  assert.ok(!/aria-label="Karavanlar"><h2>Karavanlar/.test(bed));
});

test('5. geçiş B2: ödeme özeti teslimat ve toplamı sunucu kaynağıyla gösterir, site.js kancalarıyla', async () => {
  const first = text('/siparis');
  assert.match(first, /<div class="summary" data-sum data-subtotal-minor="\d+">/);
  assert.match(first, /<dd data-sum-delivery><span data-assumed="true">Ücretsiz<\/span><\/dd>/);
  assert.match(first, /<dd data-sum-total><span data-price[^>]*>₺[\d.]+<\/span><\/dd>/);
  assert.match(first, /<input type="radio" id="f-delivery-1" name="delivery" value="magazadan" data-fee-minor="0" checked>/);
  assert.match(first, /<option value="Girne" data-fee-minor="20000">Girne \(₺200\)<\/option>/);
  const c = ctx.client();
  await addToCart(c, ctx.productId('KK-0010'), 1);
  const sub = ctx.db.prepare('SELECT price_minor FROM products WHERE sku = ?').get('KK-0010').price_minor;
  const bad = await checkout(ctx, c, { name: '', delivery: 'adrese', town: 'Girne', payment: 'kapida', address: 'Sokak 1' });
  assert.equal(bad.res.status, 422);
  assert.match(bad.res.text, /<dd data-sum-delivery><span data-price[^>]*>₺200<\/span><\/dd>/);
  const total = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: (sub + 20000) % 100 === 0 ? 0 : 2 }).format((sub + 20000) / 100);
  assert.ok(bad.res.text.includes(`<dd data-sum-total><span data-price data-assumed="true">${total}</span></dd>`) || bad.res.text.includes(total));
  const noTown = await checkout(ctx, c, { name: '', delivery: 'adrese', town: '', payment: 'kapida' });
  assert.match(noTown.res.text, /<dd data-sum-delivery>İlçeye göre<\/dd>/);
  assert.match(noTown.res.text, /<dd data-sum-total><span[^>]*>₺[\d.,]+<\/span> \+ teslimat<\/dd>/);
  // delivery/payment hata bağlantıları ilk radyoya gider
  const bogus = await checkout(ctx, c, { delivery: 'x', payment: 'y' });
  assert.equal(bogus.res.status, 422);
  assert.match(bogus.res.text, /<a href="#f-delivery-1">/);
  assert.ok(bogus.res.text.includes('id="f-delivery-1"') && bogus.res.text.includes('id="f-payment-1"') && bogus.res.text.includes('<fieldset id="f-delivery">'));
});

test('5. geçiş B3/C6/C7/C13/D14: başlık, kırıntı, altbilgi', () => {
  const cart = text('/sepet (dolu)');
  assert.match(cart, /<\/div>\n<button class="nav__toggle"[^>]*>[\s\S]*?<\/button>\n<div class="sr-only" role="status" aria-live="polite" data-live><\/div>/);
  assert.match(cart, /<\/nav>\n<div class="nav__actions">[\s\S]*?<\/div>\n<button class="nav__toggle"/);
  assert.match(cart, /class="nav__link nav__cart" href="\/sepet" aria-label="Sepet: \d+ ürün" aria-current="page">Sepet/);
  assert.match(text('/karavanlar'), /<nav aria-label="Sayfa yolu"><ol class="crumbs">/);
  assert.match(text('/yonetim/urunler/' + ctx.productId('KK-0010')), /<nav aria-label="Sayfa yolu"><ol class="crumbs">/);
  for (const [p, { r, view }] of pages) {
    if (view === 'admin') continue;
    const footer = /<footer\b[\s\S]*?<\/footer>/.exec(r.text)[0];
    assert.equal(footer.includes('<h2 class="sr-only">Site bağlantıları</h2>'), p !== '/', p);
    assert.ok(!/<h2>/.test(footer), p);
    assert.match(footer, /<h3>Sipariş<\/h3><ul><li><a href="\/siparis-takip">Sipariş takibi<\/a><\/li><li><a href="\/sepet">Sepet<\/a><\/li><\/ul>/);
    assert.match(footer, /<a href="\/kosullar">Teslimat ve ödeme koşulları<\/a>/);
    assert.ok(!/<h3>Alışveriş<\/h3><ul>[^]*?Sepet/.test(footer.split('<h3>Sipariş</h3>')[0]));
  }
});

test('5. geçiş C10/C11/C12: onay kutusu, ortak adlı düğmeler, yönetim tabloları', async () => {
  assert.match(text('/iletisim'), /<input type="checkbox" id="f-consent" name="consent" value="1" required aria-required="true"/);
  const cart = text('/sepet (dolu)');
  assert.match(cart, /type="submit" aria-label="Güncelle: [^"]+">Güncelle<\/button>/);
  assert.match(cart, /type="submit" aria-label="Kaldır: [^"]+">Kaldır<\/button>/);
  assert.match(cart, /aria-label="Adet: [^"]+"/);
  const dash = text('/yonetim');
  assert.match(dash, /<caption class="sr-only">Düşük stoklu ürünler<\/caption>/);
  assert.match(dash, /<th scope="row" data-label="Ürün">/);
  for (const p of ['/yonetim/siparisler', '/yonetim/urunler']) {
    assert.match(text(p), /<caption class="sr-only">/);
    assert.match(text(p), /<th scope="row" data-label="(Sipariş|Ürün)">/);
  }
  // talepler tablosu: düğmeler öğe adını taşır
  const inq = (await admin.get('/yonetim/talepler')).text;
  assert.match(inq, /<th scope="row" data-label="Tür">/);
  assert.match(inq, /aria-label="Arandı olarak işaretle: [^"]+">Arandı olarak işaretle<\/button>/);
});

test('5. geçiş D15/D16/D17/D18: koşullar, varsayım işareti, stokta olmayan parça, tekrarlanan metin', () => {
  const terms = text('/kosullar');
  assert.ok(!/Lefkoşa:|Girne:/.test(terms));
  assert.match(terms, /Mağazadan teslimde teslimat ücreti: <span data-assumed="true">ücretsiz<\/span>\. Adrese teslimat ücretleri ve ödeme yöntemleri için <a href="\/ziyaret">Ziyaret bilgileri<\/a>/);
  assert.match(text('/'), /Mağazadan teslim: <span data-assumed="true">ücretsiz<\/span>; adrese/);
  assert.match(text('/ziyaret'), /Mağazadan teslim: <span data-assumed="true">ücretsiz<\/span>\./);
  assert.match(text('/siparis'), /Mağazadan teslim alırım \(<span data-assumed="true">ücretsiz<\/span>\)|\(<span data-assumed="true">ücretsiz<\/span>\)/);
  assert.ok(!/₺\d+,00/.test(text('/ziyaret')));
  const oos = text([...pages.keys()].find((k) => k.startsWith('/parcalar/') && !k.includes('pompasi') && !k.includes('422')));
  assert.match(oos, /<h2 id="buy-h" class="h-card">Stokta yok<\/h2>/);
  assert.match(oos, /<a class="btn btn--secondary" href="\/iletisim">Stok durumunu sor<\/a>/);
  assert.ok(!/Sepete ekle<\/h2>/.test(oos));
  const part = text('/parcalar/12-v-su-pompasi');
  assert.equal((part.match(/Teslim ve ödeme/g) ?? []).length, 1);
});

test('5. geçiş D20: tek hedef, tek etiket; eski etiketler yok', () => {
  const bad = /Parçalara bak|Bütün parçalar|Alışverişe dön|Alışverişe devam edin|Hepsini göster|Karavanlara göz atın|Karavanlara bak/;
  eachPage((p, { r }) => assert.ok(!bad.test(r.text), p));
  assert.match(text('/sepet'), /href="\/parcalar">Parçaları gör/);
  assert.match(text('/sepet (dolu)'), /<a class="link" href="\/parcalar">Tüm parçalar<\/a>/);
  assert.match(text('/parcalar?q=zzzyok'), /<a class="btn btn--secondary" href="\/parcalar">Filtreyi kaldır<\/a>/);
  assert.match(text('/siparis/tamam'), /href="\/parcalar">Parçaları gör/);
});

test('6. geçiş: sabit fotoğrafların yeni alt metinleri ve bant görselleri', () => {
  const home = text('/');
  for (const alt of ['Karavan içinde pencere önünde masa ve karşılıklı oturma köşesi', 'Orman kenarındaki kamp alanında yan tentesi kurulu gri karavan', 'Deniz kıyısında, çam ağacının yanında duran beyaz çekme karavan', 'Römork arkasında destek ayağı, basamak ve stop lambası yakından', 'Çimde yan yana park etmiş çekme karavanlar']) {
    assert.ok(home.includes(`alt="${alt}"`), alt);
  }
  assert.ok(text('/ziyaret').includes('alt="Çimde yan yana park etmiş çekme karavanlar"'));
  assert.ok(!/Zeytin ağaçları|ahşap mutfak|Gün batımında|camda gökyüzü|tentesi altında/.test([...pages].filter(([k]) => k !== '/foto-kaynaklari').map(([, p]) => p.r.text).join('')));
  const parts = text('/parcalar');
  assert.match(parts, /<img data-slot="parca-pencere" src="\/assets\/img\/kk-parca-pencere-960\.webp" srcset="[^"]*kk-parca-pencere-1440\.webp 1440w" sizes="[^"]+" width="960" height="640" alt="Römork arkasında/);
  assert.ok(!/ada-mutfak/.test(parts));
  const cars = text('/karavanlar');
  assert.match(cars, /<img data-slot="karavan-saha" src="\/assets\/img\/kk-karavan-saha-4x3-960\.webp" srcset="[^"]*-1920\.webp 1920w" sizes="\(max-width: 1023px\) 420px, 384px" width="960" height="720" alt="Deniz kıyısındaki çimde kapısı açık beyaz çekme karavan"/);
});

test('7. geçiş: başlık sırası hiçbir seviyeyi atlamaz; altbilgi sütunları h3, iç sayfalarda gizli h2', async () => {
  const c = ctx.client();
  const notFound = await c.get('/yok-sayfa');
  const list = [['/', text('/')], ['/iletisim', text('/iletisim')], ['/siparis-takip', text('/siparis-takip')], ['/foto-kaynaklari', text('/foto-kaynaklari')], ['/yok-sayfa', notFound.text]];
  for (const [p, html] of list) {
    const levels = [...html.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
    assert.equal(levels[0], 1, p);
    for (let i = 1; i < levels.length; i++) assert.ok(levels[i] - levels[i - 1] <= 1, `${p}: h${levels[i - 1]} -> h${levels[i]}`);
    const footer = /<footer\b[\s\S]*?<\/footer>/.exec(html)[0];
    assert.equal((footer.match(/<h3>/g) ?? []).length, 4, p);
    assert.equal((footer.match(/<h2/g) ?? []).length, 1, p);
  }
  const home = text('/');
  assert.ok(!home.includes('Site bağlantıları'));
  assert.match(home, /<h2 id="close-h">/);
  assert.match(text('/iletisim'), /<div class="closing__links">\n<h2 class="sr-only">Site bağlantıları<\/h2>\n<div class="grid">/);
});

test('8. geçiş: ana sayfa karavan küçük resimleri telefonda 124 px olarak bildirilir', () => {
  const home = text('/');
  const tiles = [...home.matchAll(/<a class="tile__media[^>]*>(<img [^>]*>)/g)].map((m) => m[1]);
  assert.equal(tiles.length, 3);
  for (const img of tiles) assert.match(img, /sizes="\(max-width: 639px\) 124px, \(max-width: 1023px\) 33vw, 384px"/);
});

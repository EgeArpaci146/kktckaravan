import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../src/config.js';
import { startApp } from '../test-support/helpers.js';
import { loadCatalog, seedCatalog } from '../scripts/seed.js';
import { createAdmin } from '../scripts/create-admin.js';
import { PART_CATEGORIES, getNav } from '../src/services/catalog.js';

let ctx;
before(async () => {
  ctx = await startApp();
});
after(async () => {
  await ctx.close();
});

test('seed: 3 karavan (GBP) ve 18 parça (TRY), altı kategori, marka adı yok, ikinci çalıştırma yeni kayıt eklemez', () => {
  const rows = ctx.db.prepare('SELECT * FROM products').all();
  const caravans = rows.filter((r) => r.kind === 'caravan');
  const parts = rows.filter((r) => r.kind === 'part');
  assert.equal(caravans.length, 3);
  assert.ok(caravans.every((r) => r.currency === 'GBP' && JSON.parse(r.images_json).length >= 1));
  assert.ok(parts.every((r) => JSON.parse(r.images_json).length === 0), 'parçalarda görsel yok');
  assert.deepEqual(caravans.map((r) => JSON.parse(r.specs_json).yatak).sort(), [2, 4, 6]);
  assert.equal(parts.length, 18);
  assert.ok(parts.every((r) => r.currency === 'TRY'));
  assert.deepEqual([...new Set(parts.map((r) => r.category))].sort(), PART_CATEGORIES.map((c) => c.slug).sort());
  for (const slug of PART_CATEGORIES.map((c) => c.slug)) assert.equal(parts.filter((p) => p.category === slug).length, 3);
  assert.deepEqual(parts.map((p) => p.sku), Array.from({ length: 18 }, (_, i) => `KK-${String(i + 1).padStart(4, '0')}`));
  assert.ok(rows.every((r) => r.price_minor > 0));
  const catalog = loadCatalog();
  assert.ok(catalog.products.every((p) => p.demo === true));
  const second = seedCatalog(ctx.db, catalog, ctx.clock.t);
  assert.deepEqual(second, { inserted: 0, skipped: 21, imagesUpdated: 0 });
});

test('seed: stok ve fiyat tutarlılığı DB kısıtlarıyla zorlanır', () => {
  const now = new Date(ctx.clock.t).toISOString();
  const insert = (stock, price, currency, extra = 'part') =>
    ctx.db
      .prepare(`INSERT INTO products (kind, slug, name, price_minor, currency, stock, created_at, updated_at) VALUES (?, ?, 'x', ?, ?, ?, ?, ?)`)
      .run(extra, `kisit-${Math.random().toString(36).slice(2)}`, price, currency, stock, now, now);
  assert.throws(() => insert(-1, 100, 'TRY'), /CHECK/);
  assert.throws(() => insert(1, -5, 'TRY'), /CHECK/);
  assert.throws(() => insert(1, 5, 'USD'), /CHECK/);
  assert.throws(() => insert(1, 5, 'TRY', 'baska'), /CHECK/);
  assert.throws(() => ctx.db.prepare("UPDATE products SET stock = stock - 1000 WHERE sku = 'KK-0001'").run(), /CHECK/);
  assert.throws(() => ctx.db.prepare("INSERT INTO cart_items (cart_id, product_id, qty) VALUES ('x', 1, 99)").run(), /CHECK|FOREIGN/);
});

test('görseller: seed manifest görsellerini yazar; srcset genişliklerden türetilir; boş görselde img yok', async () => {
  const c = ctx.client();
  const detail = await c.get('/karavanlar/2-yatakli-cekme-karavan');
  assert.equal(detail.status, 200);
  assert.match(detail.text, /<img src="\/assets\/img\/kk-karavan-2-960\.webp" srcset="\/assets\/img\/kk-karavan-2-480\.webp 480w, \/assets\/img\/kk-karavan-2-960\.webp 960w, \/assets\/img\/kk-karavan-2-1440\.webp 1440w, \/assets\/img\/kk-karavan-2-1920\.webp 1920w" sizes="[^"]+" alt="[^"]+" width="960" height="640" loading="eager" fetchpriority="high" decoding="async" data-source="stand-in" data-subject="2-yatakli-cekme-karavan">/);
  assert.match(detail.text, /kk-ic-yatak-960\.webp/);
  assert.match(detail.text, /width="960" height="1440"/);
  const six = await c.get('/karavanlar/6-yatakli-cekme-karavan');
  assert.match(six.text, /kk-karavan-6-960\.webp/);
  assert.match(six.text, /kk-ada-mutfak-1440\.webp 1440w/);
  const four = await c.get('/karavanlar/4-yatakli-cekme-karavan');
  assert.match(four.text, /width="960" height="688"/);
  const part = await c.get('/parcalar/12-v-su-pompasi');
  assert.ok(!/<img/.test(part.text), 'parçalarda görsel çizilmez');
  const home = await c.get('/');
  assert.match(home.text, /kk-karavan-2-960\.webp/);
});

test('görseller: geçersiz src ya da izin dışı genişlik içeren kayıtlar elenir, çizilmez', async () => {
  const id = ctx.db.prepare("SELECT id FROM products WHERE slug = '4-yatakli-cekme-karavan'").get().id;
  const good = { src: '/assets/img/kk-karavan-4-960.webp', alt: 'iyi', width: 960, height: 688, widths: [480, 960] };
  const bad = [
    { ...good, src: 'javascript:alert(1)' },
    { ...good, src: '/assets/img/../../etc/passwd' },
    { ...good, src: '/assets/img/kk-x-960.jpg' },
    { ...good, src: '/img/karavan-1.jpg' },
    { ...good, src: '/assets/img/kk-"onerror="x-960.webp' },
    { ...good, widths: [480, 999] },
    { ...good, widths: [480, '960'] },
    { ...good, widths: 'x' },
    { ...good, width: 'a' },
    { ...good, height: -3 },
  ];
  ctx.db.prepare('UPDATE products SET images_json = ? WHERE id = ?').run(JSON.stringify([...bad, good]), id);
  const r = await ctx.client().get('/karavanlar/4-yatakli-cekme-karavan');
  assert.equal((r.text.match(/<img/g) ?? []).length, 1);
  assert.ok(!/javascript:|etc\/passwd|onerror|\.jpg|999w/.test(r.text.replace(/<meta property="og:image" content="\/share\.jpg">/, "")));
  assert.match(r.text, /srcset="\/assets\/img\/kk-karavan-4-480\.webp 480w, \/assets\/img\/kk-karavan-4-960\.webp 960w"/);
  ctx.db.prepare('UPDATE products SET images_json = ? WHERE id = ?').run(JSON.stringify(bad), id);
  assert.ok(!/<img/.test((await ctx.client().get('/karavanlar/4-yatakli-cekme-karavan')).text));
  seedCatalog(ctx.db, loadCatalog());
});

test('seed: yeniden çalıştırma yalnızca görselleri günceller; stok, fiyat ve yayın durumu korunur', () => {
  const id = ctx.db.prepare("SELECT id FROM products WHERE slug = '6-yatakli-cekme-karavan'").get().id;
  ctx.db.prepare("UPDATE products SET images_json = '[]', stock = 7, price_minor = 1234500, active = 0 WHERE id = ?").run(id);
  const part = ctx.db.prepare("SELECT stock, price_minor FROM products WHERE sku = 'KK-0001'").get();
  const r = seedCatalog(ctx.db, loadCatalog());
  assert.equal(r.inserted, 0);
  assert.equal(r.imagesUpdated, 1);
  const row = ctx.db.prepare('SELECT stock, price_minor, active, images_json FROM products WHERE id = ?').get(id);
  assert.equal(row.stock, 7);
  assert.equal(row.price_minor, 1234500);
  assert.equal(row.active, 0);
  assert.equal(JSON.parse(row.images_json).length, 2);
  assert.deepEqual({ ...ctx.db.prepare("SELECT stock, price_minor FROM products WHERE sku = 'KK-0001'").get() }, { ...part });
  assert.equal(seedCatalog(ctx.db, loadCatalog()).imagesUpdated, 0);
  ctx.db.prepare('UPDATE products SET stock = 1, price_minor = 1450000, active = 1 WHERE id = ?').run(id);
});

test('foto kaynakları: Pexels ve Commons adresleri bağlanır; başka host, javascript: ve bozuk yollar bağlanmaz; lisans bağlantısı sabit', async () => {
  const photos = JSON.parse(fs.readFileSync(path.join(ROOT, 'design', 'photos-manifest.json'), 'utf8')).photos;
  const credits = ctx.config.site.photo_credits;
  assert.equal(credits.length, photos.length);
  assert.ok(credits.every((c) => c.license === 'Pexels Lisansı' && c.title && c.author && /^https:\/\/www\.pexels\.com\/photo\//.test(c.url)));
  const page = await ctx.client().get('/foto-kaynaklari');
  assert.equal(page.status, 200);
  for (const c of credits) assert.ok(page.text.includes(`href="${c.url}" rel="noopener noreferrer"`), c.url);
  assert.match(page.text, /href="https:\/\/www\.pexels\.com\/license\/" rel="noopener noreferrer"/);

  const evil = [
    { title: 'a', url: 'https://evil.example/photo/x-1/' },
    { title: 'b', url: 'javascript:alert(1)' },
    { title: 'c', url: 'https://www.pexels.com.evil.example/photo/x-1/' },
    { title: 'd', url: 'http://www.pexels.com/photo/x-1/' },
    { title: 'e', url: 'https://www.pexels.com/photo/x-1/"onclick="y' },
    { title: 'f', url: 'https://www.pexels.com/search/x/' },
    { title: 'g', url: 'https://commons.wikimedia.org/wiki/File:A.jpg' },
  ];
  const other = await startApp({ overrides: { site: { ...ctx.config.site, photo_credits: evil } } });
  try {
    const r = await other.client().get('/foto-kaynaklari');
    const links = [...r.text.matchAll(/<a\b[^>]*\bhref="(https?:[^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(links.sort(), ['https://commons.wikimedia.org/wiki/File:A.jpg', 'https://www.pexels.com/license/']);
    assert.ok(!/href="javascript:/.test(r.text));
  } finally {
    await other.close();
  }
});

test('görünümler: tüm sayfalar style özniteliği, olay işleyicisi ve nonce\'suz satır içi betik/stil içermez', async () => {
  const c = ctx.client();
  const pages = ['/', '/karavanlar', '/karavanlar/4-yatakli-cekme-karavan', '/parcalar', '/parcalar/12-v-su-pompasi', '/sepet', '/iletisim', '/gizlilik', '/kosullar', '/foto-kaynaklari', '/siparis-takip', '/ziyaret', '/yonetim/giris', '/yok-sayfa'];
  for (const p of pages) {
    const r = await c.get(p);
    assert.ok([200, 404].includes(r.status), p);
    assert.ok(!/\sstyle\s*=/i.test(r.text), `${p}: style özniteliği`);
    assert.ok(!/\son[a-z]+\s*=/i.test(r.text), `${p}: olay işleyicisi`);
    for (const m of r.text.matchAll(/<script\b([^>]*)>/gi)) assert.ok(/\bsrc=|nonce=/.test(m[1]), `${p}: satır içi betik`);
    for (const m of r.text.matchAll(/<style\b([^>]*)>/gi)) assert.ok(/nonce=/.test(m[1]), `${p}: nonce'suz stil`);
    assert.match(r.text, /<html lang="tr"/);
    assert.ok(/<h1\b/.test(r.text), `${p}: h1`);
  }
});

test('görünümler: yazma formları _csrf, _ts ve bal küpü (website) alanlarını taşır; null iş bilgisi gösterilmez', async () => {
  const c = ctx.client();
  for (const p of ['/iletisim', '/karavanlar/4-yatakli-cekme-karavan']) {
    const r = await c.get(p);
    for (const name of ['_csrf', '_ts', 'website']) assert.ok(r.text.includes(`name="${name}"`), `${p}: ${name}`);
    assert.ok(/<label for="f-name">/.test(r.text));
  }
  const home = await c.get('/');
  assert.ok(!/tel:|wa\.me|IBAN|null|undefined|NaN/.test(home.text), 'sahte ya da boş değer yazılmaz');
  assert.match(home.text, /data-assumed="true"/);
  assert.match(home.text, /Karavanları gör/);
  assert.match(home.text, /Kuzey Kıbrıs/);
  assert.ok(!/todo|\byakında\b/i.test(home.text));
  const robots = await c.get('/robots.txt');
  assert.match(robots.text, /Disallow: \/yonetim/);
  assert.match(robots.text, /Disallow: \/sepet/);
  assert.match(robots.text, /Disallow: \/siparis/);
  assert.equal((await c.get('/favicon.svg')).headers.get('content-type'), 'image/svg+xml');
  assert.deepEqual(JSON.parse((await c.get('/healthz')).text), { ok: true });
});

test('iş bilgisi: dolu ayar gösterilir (tel/WhatsApp/banka), boşken hiçbiri çizilmez', async () => {
  const filled = await startApp({
    overrides: {
      site: {
        ...ctx.config.site,
        phone: '+90 392 000 00 00',
        whatsapp: '+90 533 000 00 00',
        email: 'bilgi@ornek.com',
        bank: { holder: 'Ornek Ltd', bank_name: 'Ornek Banka', iban: 'TR00 0000 0000 0000 0000 0000 00' },
      },
    },
  });
  try {
    const home = await filled.client().get('/');
    assert.match(home.text, /href="tel:\+903920000000"/);
    assert.match(home.text, /href="https:\/\/wa\.me\/905330000000"/);
    assert.match(home.text, /bilgi@ornek\.com/);
    const c = filled.client();
    const csrf = /name="_csrf" value="([^"]+)"/.exec((await c.get('/iletisim')).text)[1];
    const add = await c.post('/sepet/ekle', { _csrf: csrf, product_id: filled.productId('KK-0010'), qty: 1 });
    assert.equal(add.status, 303);
    const page = await c.get('/siparis');
    const key = /name="order_key" value="([^"]+)"/.exec(page.text)[1];
    const stamp = /name="_ts" value="([^"]+)"/.exec(page.text)[1];
    filled.advance(3000);
    const order = await c.post('/siparis', { _csrf: csrf, _ts: stamp, order_key: key, name: 'Banka Testi', phone: '05331234567', delivery: 'magazadan', payment: 'havale', consent: '1' });
    assert.equal(order.status, 303);
    const done = await c.get('/siparis/tamam');
    assert.match(done.text, /IBAN: TR00 0000/);
    assert.match(done.text, /Ornek Banka/);
  } finally {
    await filled.close();
  }
});

test('create-admin: kullanıcı adı ve parola kuralları; yinelenen kullanıcı --update gerektirir', async () => {
  const opts = { now: ctx.clock.t };
  await assert.rejects(createAdmin(ctx.db, { username: 'Kisa', password: 'yeterince-uzun-parola', ...opts }), /Kullanıcı adı/);
  await assert.rejects(createAdmin(ctx.db, { username: 'mudur', password: 'kisa', ...opts }), /12 karakter/);
  await assert.rejects(createAdmin(ctx.db, { username: 'uzun-kullanici-adi', password: 'UZUN-KULLANICI-ADI', ...opts }), /eşit olamaz/);
  assert.equal(await createAdmin(ctx.db, { username: 'mudur', password: 'yeterince-uzun-parola', ...opts }), 'created');
  await assert.rejects(createAdmin(ctx.db, { username: 'mudur', password: 'yeterince-uzun-parola', ...opts }), /zaten var/);
  assert.equal(await createAdmin(ctx.db, { username: 'mudur', password: 'baska-uzun-parola-99', update: true, ...opts }), 'updated');
  const row = ctx.db.prepare('SELECT password_hash FROM admins WHERE username = ?').get('mudur');
  assert.match(row.password_hash, /^scrypt\$32768\$8\$3\$/);
  assert.ok(!row.password_hash.includes('parola'));
  assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM admins').get().n, 1, 'varsayılan hesap yok');
});

test('ziyaret: kendi sayfası var; yalnızca ayardaki değerler; menüde aria-current; menü/altbilgide /# bağlantısı yok', async () => {
  const c = ctx.client();
  const r = await c.get('/ziyaret');
  assert.equal(r.status, 200);
  assert.ok(r.headers.get('content-security-policy').includes("nonce-"));
  assert.equal((r.text.match(/<h1\b/g) ?? []).length, 1);
  assert.match(r.text, /<h1 id="h1">Ziyaret bilgileri<\/h1>/);
  assert.match(r.text, /<html lang="tr"/);
  assert.ok(!/tel:|wa\.me|IBAN|null|undefined|NaN|href="https?:\/\/(maps|www\.google)|şu an açık/i.test(r.text));
  assert.ok(!/\sstyle\s*=|\son[a-z]+\s*=/i.test(r.text));
  for (const [town, fee] of Object.entries(ctx.config.site.delivery.fees_minor)) {
    assert.ok(r.text.includes(town), town);
    assert.ok(r.text.includes(new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: fee % 100 === 0 ? 0 : 2 }).format(fee / 100)), `${town} ücreti`);
  }
  for (const row of ctx.config.site.hours.rows) assert.ok(r.text.includes(row.time));
  assert.match(r.text, /data-assumed="true"/);
  assert.equal((r.text.match(/<details>/g) ?? []).length, 4);
  assert.match(r.text, /href="\/siparis-takip"/);
  assert.match(r.text, /<a class="nav__link" href="\/ziyaret" aria-current="page">Ziyaret<\/a>/);
  assert.equal((await c.request('HEAD', '/ziyaret')).status, 200);
  for (const p of ['/', '/karavanlar', '/parcalar', '/ziyaret', '/iletisim', '/sepet', '/gizlilik', '/yok-sayfa']) {
    const page = await c.get(p);
    const chrome = [/<header\b[\s\S]*?<\/header>/.exec(page.text)?.[0], /<footer\b[\s\S]*?<\/footer>/.exec(page.text)?.[0]].join('');
    assert.ok(!/href="\/#/.test(chrome), `${p}: /# bağlantısı`);
    assert.match(chrome, /href="\/ziyaret"/);
  }
  const other = await c.get('/karavanlar');
  assert.ok(!/href="\/ziyaret" aria-current/.test(other.text));
});

test('nav: yayındaki ürün sayıları seed ile eşit, sıra PART_CATEGORIES, boş kategori yok', () => {
  const nav = getNav(ctx.db);
  assert.equal(nav.caravanCount, 3);
  assert.equal(nav.partCount, 18);
  assert.equal(nav.categories.reduce((s, c) => s + c.count, 0), 18);
  assert.deepEqual(nav.categories.map((c) => c.slug), PART_CATEGORIES.map((c) => c.slug));
  assert.deepEqual(Object.keys(nav.categories[0]).sort(), ['count', 'name', 'slug']);
  assert.equal(getNav(ctx.db), nav, 'önbellekten döner');
});

test('paylaşım adresleri: PUBLIC_ORIGIN varsa og:image, og:url ve canonical mutlak; yoksa yalnızca göreli og:image; Host başlığı etkilemez', async () => {
  const plain = await ctx.client().get('/');
  assert.match(plain.text, /<meta property="og:image" content="\/share\.jpg">/);
  assert.ok(!/og:url|rel="canonical"/.test(plain.text));

  const withOrigin = await startApp({ env: { PUBLIC_ORIGIN: 'http://magaza.example' } });
  try {
    const home = await withOrigin.client().get('/');
    assert.match(home.text, /<meta property="og:image" content="http:\/\/magaza\.example\/share\.jpg">/);
    assert.match(home.text, /<meta property="og:url" content="http:\/\/magaza\.example\/">/);
    assert.match(home.text, /<link rel="canonical" href="http:\/\/magaza\.example\/">/);
    const page = await withOrigin.client().get('/karavanlar/4-yatakli-cekme-karavan?utm=x&ref=y');
    assert.match(page.text, /<link rel="canonical" href="http:\/\/magaza\.example\/karavanlar\/4-yatakli-cekme-karavan">/);
    assert.ok(!/canonical" href="[^"]*\?/.test(page.text) && !/og:url" content="[^"]*\?/.test(page.text));
    // sahte Host: izinli başka host aynı sonucu verir, izinsiz host 400
    const viaLocalhost = await withOrigin.raw({ path: '/', host: `localhost:${withOrigin.port}` });
    assert.equal(viaLocalhost.status, 200);
    assert.match(viaLocalhost.text, /og:url" content="http:\/\/magaza\.example\/"/);
    assert.ok(!/localhost|evil/.test(/<link rel="canonical"[^>]*>/.exec(viaLocalhost.text)[0]));
    assert.equal((await withOrigin.raw({ path: '/', host: 'evil.example' })).status, 400);
    const admin = await withOrigin.client().get('/yonetim/giris');
    assert.ok(!/og:url|canonical/.test(admin.text), 'yönetimde paylaşım etiketi yok');
  } finally {
    await withOrigin.close();
  }
});

test('parça listesi: kategori grupları PART_CATEGORIES sırasında; sayfalar arasında parça atlanmaz ya da tekrarlanmaz', async () => {
  const c = ctx.client();
  const headings = [];
  const pages = [];
  for (let n = 1, more = true; more; n++) {
    const r = await c.get(`/parcalar?sayfa=${n}`);
    assert.equal(r.status, 200);
    more = /rel="next"/.test(r.text);
    for (const m of r.text.matchAll(/class="plgroup"><h2>([^<]*?) <small>/g)) headings.push(m[1]);
    const items = [...new Set(r.text.split('class="plgroup"').slice(1).flatMap((chunk) => [...chunk.split('</ul>')[0].matchAll(/href="\/parcalar\/([a-z0-9-]+)"/g)].map((m) => m[1])))];
    pages.push(items);
  }
  const collapsed = headings.filter((h, i) => h !== headings[i - 1]);
  assert.deepEqual(collapsed, PART_CATEGORIES.map((cat) => cat.name));
  const all = pages.flat();
  assert.equal(new Set(all).size, all.length, 'tekrar yok');
  const expected = ctx.db.prepare("SELECT slug FROM products WHERE kind = 'part' AND active = 1").all().map((r) => r.slug).sort();
  assert.deepEqual([...all].sort(), expected, 'atlanan parça yok');
});

test('fotoğraf kaynakları: kredi listesi ve manifest birebir uyumlu (12), adlandırılan her dosya public/assets/img içinde var', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'design', 'photos-manifest.json'), 'utf8'));
  const credits = ctx.config.site.photo_credits;
  assert.equal(manifest.photos.length, 12);
  assert.equal(credits.length, 12);
  assert.deepEqual(credits.map((c) => c.url).sort(), manifest.photos.map((p) => p.page).sort());
  for (const p of manifest.photos) {
    const credit = credits.find((c) => c.url === p.page);
    assert.equal(credit.author, p.author, p.key);
    assert.equal(credit.title, p.alt, p.key);
    assert.equal(credit.license, 'Pexels Lisansı');
    assert.match(p.page, /^https:\/\/www\.pexels\.com\/photo\/[a-z0-9-]+\/$/);
  }
  const keys = manifest.photos.map((p) => p.key);
  assert.ok(keys.includes('karavan-saha'));
  assert.deepEqual(manifest.replaced.map((r) => r.key).sort(), ['ada-mutfak', 'ada-veranda', 'kapanis', 'parca-pencere', 'ziyaret']);
  assert.ok(manifest.replaced.every((r) => /^https:\/\/www\.pexels\.com\/photo\//.test(r.old_page) && r.reason));
  assert.ok(!credits.some((c) => manifest.replaced.some((r) => r.old_page === c.url)), 'eski kaynaklar kredilerde yok');
  const dir = path.join(ROOT, 'public', 'assets', 'img');
  const missing = [];
  for (const p of manifest.photos) {
    const names = [];
    if (!p.noBase) for (const w of p.widths) names.push(`kk-${p.key}-${w}.webp`);
    if (p.crop) for (const w of p.crop.widths) names.push(`kk-${p.crop.key}-${w}.webp`);
    for (const n of names) if (!fs.existsSync(path.join(dir, n))) missing.push(n);
  }
  assert.deepEqual(missing, []);
  // seed'in görselleri de gerçek dosyalara işaret eder
  for (const prod of loadCatalog().products) {
    for (const im of prod.images ?? []) for (const w of im.widths) assert.ok(fs.existsSync(path.join(dir, path.basename(im.src).replace(/-\d+\.webp$/, `-${w}.webp`))), im.src);
  }
});

test('6 yataklı karavan sayfası iç mekân karesinin yeni alt metnini gösterir', async () => {
  const r = await ctx.client().get('/karavanlar/6-yatakli-cekme-karavan');
  assert.equal(r.status, 200);
  assert.ok(r.text.includes('Karavan içinde pencere önünde masa ve karşılıklı oturma köşesi'));
  assert.ok(!r.text.includes('ahşap mutfak tezgâhı'));
});

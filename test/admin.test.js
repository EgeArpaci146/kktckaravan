import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, tokens, addToCart, adminLogin, checkout, ADMIN_USER, ADMIN_PASS, field } from '../test-support/helpers.js';
import { ADMIN_ABSOLUTE_MS, ADMIN_IDLE_MS } from '../src/security/session.js';
import { attemptLogin, MAX_WAITING } from '../src/services/admin.js';
import { getNav } from '../src/services/catalog.js';

let ctx;
before(async () => {
  ctx = await startApp({ admin: true });
});
after(async () => {
  await ctx.close();
});

const MIN = 60_000;
const audit = (action) => ctx.db.prepare('SELECT COUNT(*) AS n FROM audit_log WHERE action = ?').get(action).n;
const stockOf = (sku) => ctx.db.prepare('SELECT stock FROM products WHERE sku = ?').get(sku).stock;

async function loggedIn() {
  const c = ctx.client();
  const { res } = await adminLogin(ctx, c);
  assert.equal(res.status, 303, 'giriş');
  return c;
}
const adminCsrf = async (c, p = '/yonetim') => field((await c.get(p)).text, '_csrf');

async function placeOrder(sku = 'KK-0010', qty = 2, extra = {}) {
  const c = ctx.client();
  assert.equal((await addToCart(c, ctx.productId(sku), qty)).status, 303);
  const { res } = await checkout(ctx, c, extra);
  assert.equal(res.status, 303);
  return ctx.db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 1').get();
}

// ── 10. Yönetim ──
test('yönetim: oturumsuz tüm /yonetim/** istekleri girişe 303', async () => {
  const c = ctx.client();
  const t = await tokens(c, '/yonetim/giris');
  for (const p of ['/yonetim', '/yonetim/siparisler', '/yonetim/siparisler/1', '/yonetim/talepler', '/yonetim/urunler', '/yonetim/urunler/1', '/yonetim/olmayan']) {
    const r = await c.get(p);
    assert.equal(r.status, 303, p); // bilinmeyen rota da aynı: rota keşfi yok
    assert.equal(r.location, '/yonetim/giris', p);
  }
  for (const p of ['/yonetim/cikis', '/yonetim/siparisler/1/durum', '/yonetim/talepler/1/durum', '/yonetim/urunler/1']) {
    const r = await c.post(p, { _csrf: t.csrf, status: 'onaylandi' });
    assert.equal(r.status, 303, p);
    assert.equal(r.location, '/yonetim/giris', p);
  }
  assert.equal((await c.get('/yonetim/giris')).status, 200);
});

test('yönetim: yanlış parola ve bilinmeyen kullanıcı aynı tekdüze hatayı verir', async () => {
  const c = ctx.client();
  const wrong = (await adminLogin(ctx, c, { password: 'yanlis-parola-123' })).res;
  const unknown = (await adminLogin(ctx, c, { username: 'kimse', password: 'yanlis-parola-123' })).res;
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  const msg = (r) => /data-form-error>([^<]*)</.exec(r.text)[1];
  assert.equal(msg(wrong), msg(unknown));
  assert.ok(!c.cookie('kk_a'));
  assert.ok(!/Set-Cookie/i.test(JSON.stringify(wrong.setCookies.filter((s) => s.startsWith('kk_a')))));
  assert.ok(audit('login_fail') >= 2);
});

test('kilit: kilit (hesap, IP) çiftine aittir; saldırgan yalnızca kendi IP\'sini kilitler, gerçek yönetici başka IP\'den girer', async () => {
  const attacker = ctx.client({ ip: '203.0.113.200' });
  for (let i = 0; i < 5; i++) assert.equal((await adminLogin(ctx, attacker, { password: `yanlis-${i}-parola` })).res.status, 401);
  assert.ok(audit('lockout') >= 1);
  const locked = (await adminLogin(ctx, attacker)).res;
  assert.equal(locked.status, 401, 'doğru parola kilitli IP\'den kabul edilmez');
  assert.ok(!attacker.cookie('kk_a'));
  const real = ctx.client({ ip: '198.51.100.201' });
  assert.equal((await adminLogin(ctx, real)).res.status, 303, 'başka IP etkilenmez');
  const row = () => ctx.db.prepare('SELECT * FROM admin_login_locks ORDER BY updated_at DESC, rowid DESC LIMIT 1').get();
  // başarı yalnızca kendi çiftini sıfırlar: saldırganın kilidi durur
  assert.equal((await adminLogin(ctx, attacker)).res.status, 401);
  assert.ok(row().locked_until);
});

test('kilit: süre dolunca açılır, ikinci kilit iki kat sürer (15 → 30 dk), başarı sayacı sıfırlar', async () => {
  const c = ctx.client({ ip: '203.0.113.210' });
  // ipHash sunucuda HMAC'tir; en son kilitlenen satır bu istemciye aittir
  const find = () => ctx.db.prepare('SELECT * FROM admin_login_locks WHERE locked_until IS NOT NULL ORDER BY rowid DESC LIMIT 1').get();
  const before = ctx.db.prepare('SELECT COUNT(*) AS n FROM admin_login_locks').get().n;
  for (let i = 0; i < 5; i++) assert.equal((await adminLogin(ctx, c, { password: `yine-yanlis-${i}` })).res.status, 401);
  assert.equal(Math.round((Date.parse(find().locked_until) - ctx.clock.t) / MIN), 15);
  assert.equal(find().lock_level, 1);
  ctx.advance(15 * MIN + 1000);
  for (let i = 0; i < 5; i++) assert.equal((await adminLogin(ctx, c, { password: `ikinci-yanlis-${i}` })).res.status, 401);
  assert.equal(find().lock_level, 2);
  assert.equal(Math.round((Date.parse(find().locked_until) - ctx.clock.t) / MIN), 30);
  ctx.advance(15 * MIN + 1000);
  assert.equal((await adminLogin(ctx, c)).res.status, 401, '30 dk kilidi 15 dk sonra açılmaz');
  ctx.advance(15 * MIN + 1000);
  assert.equal((await adminLogin(ctx, c)).res.status, 303);
  assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM admin_login_locks').get().n, before, 'başarı kendi çiftinin satırını siler');
});

test('kilit: paralel denemeler tek tek işlenir; ≥8 yanlış + 1 doğru aynı IP\'den asla oturum açmaz ve doğrulama sayısı sınırlı kalır', async () => {
  const ip = 'ip-paralel-1';
  const attempt = (password) => attemptLogin(ctx.db, { username: ADMIN_USER, password, ipHash: ip, secret: ctx.config.secret, now: () => ctx.clock.t });
  const sessionsBefore = ctx.db.prepare('SELECT COUNT(*) AS n FROM admin_sessions').get().n;
  const before = audit('login_fail');
  const results = await Promise.all([...Array.from({ length: 8 }, (_, i) => attempt(`paralel-yanlis-${i}`)), attempt(ADMIN_PASS)]);
  assert.equal(results.filter((r) => r.ok).length, 0, 'kilitlendikten sonra doğru parola bile oturum açmaz');
  const processed = results.filter((r) => !r.busy).length;
  assert.ok(processed <= 1 + MAX_WAITING, `en çok ${1 + MAX_WAITING} deneme işlenir, ${processed} işlendi`);
  assert.ok(results.some((r) => r.busy), 'kuyruğa sığmayanlar meşgul döner');
  const rows = ctx.db.prepare("SELECT detail_json FROM audit_log WHERE action = 'login_fail' ORDER BY id DESC LIMIT ?").all(audit('login_fail') - before);
  const verifications = rows.filter((r) => JSON.parse(r.detail_json).reason === 'password').length;
  assert.equal(verifications, 5, 'tam 5 parola doğrulaması, sonrası kilit');
  const lockRow = ctx.db.prepare('SELECT * FROM admin_login_locks WHERE ip_key_hash = ?').get(ip);
  assert.ok(Date.parse(lockRow.locked_until) > ctx.clock.t);
  assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM admin_sessions').get().n, sessionsBefore, 'oturum oluşmadı');
});

test('kilit: HTTP düzeyinde kuyruğa sığmayan denemeler 429 + tekdüze ileti verir', async () => {
  const c = ctx.client({ ip: '203.0.113.220' });
  const t = await tokens(c, '/iletisim');
  ctx.clock.t += 0;
  const res = await Promise.all(Array.from({ length: 8 }, (_, i) => c.post('/yonetim/giris', { _csrf: t.csrf, username: 'hizli-kullanici', password: `x${i}-parola-yanlis` })));
  const codes = res.map((r) => r.status);
  assert.ok(codes.every((s) => s === 401 || s === 429), codes.join());
  assert.ok(codes.includes(429), codes.join());
  const msg = (r) => /data-form-error>([^<]*)</.exec(r.text)[1];
  assert.equal(new Set(res.map(msg)).size, 1, 'ileti tekdüze');
});

test('kilit: DB\'de durur, uygulama yeniden başlayınca da sürer; unknown kullanıcı adı denetime ham yazılmaz', async () => {
  const restartIp = 'ip-yeniden-baslat';
  for (let i = 0; i < 5; i++) await attemptLogin(ctx.db, { username: ADMIN_USER, password: `yanlis-rb-${i}`, ipHash: restartIp, secret: ctx.config.secret, now: () => ctx.clock.t });
  const second = await startApp({ db: ctx.db });
  try {
    assert.ok(ctx.db.prepare('SELECT locked_until FROM admin_login_locks WHERE ip_key_hash = ?').get(restartIp).locked_until);
    const again = await attemptLogin(ctx.db, { username: ADMIN_USER, password: ADMIN_PASS, ipHash: restartIp, secret: second.config.secret, now: () => ctx.clock.t });
    assert.equal(again.ok, false);
  } finally {
    await second.close({ keepDb: true });
  }
  const typed = 'Sifre-Kutusuna-Yazilan-Parola-9';
  const c = ctx.client();
  assert.equal((await adminLogin(ctx, c, { username: typed, password: 'yanlis-parola-123' })).res.status, 401);
  const rows = ctx.db.prepare('SELECT target, detail_json FROM audit_log').all();
  assert.ok(!rows.some((r) => String(r.target).toLowerCase().includes(typed.toLowerCase())), 'ham kullanıcı adı denetimde yok');
  assert.ok(rows.some((r) => /^[A-Za-z0-9_-]{16}$/.test(String(r.target))), 'HMAC özeti yazıldı');
});

test('yönetim: girişte çerez değeri değişir (oturum sabitleme), çıkıştan sonra eski çerez geçersiz', async () => {
  const c = ctx.client();
  assert.equal((await adminLogin(ctx, c)).res.status, 303);
  const first = c.cookie('kk_a');
  assert.ok(first);
  assert.equal((await c.get('/yonetim')).status, 200);
  const res = (await adminLogin(ctx, c)).res; // zaten oturum açıkken yeniden giriş
  assert.equal(res.status, 303);
  const second = c.cookie('kk_a');
  assert.notEqual(first, second);
  assert.equal(second.length, 43, '256 bit belirteç');
  const old = ctx.client();
  old.setCookie('kk_a', first);
  assert.equal((await old.get('/yonetim')).status, 303, 'eski belirteç düştü');
  assert.equal((await c.get('/yonetim')).status, 200);
  // DB'de belirteç değil özeti durur
  assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM admin_sessions WHERE id_hash = ?').get(second).n, 0);

  const csrf = await adminCsrf(c);
  const out = await c.post('/yonetim/cikis', { _csrf: csrf });
  assert.equal(out.status, 303);
  assert.equal(out.location, '/yonetim/giris');
  const stale = ctx.client();
  stale.setCookie('kk_a', second);
  assert.equal((await stale.get('/yonetim')).status, 303);
  assert.equal((await stale.get('/yonetim/siparisler')).status, 303);
});

test('yönetim: çerez HttpOnly + SameSite=Strict; sayfalar no-store ve noindex', async () => {
  const c = ctx.client();
  const { res } = await adminLogin(ctx, c);
  const cookie = res.setCookies.find((s) => s.startsWith('kk_a='));
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const page = await c.get('/yonetim');
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.equal(page.headers.get('x-robots-tag'), 'noindex');
  assert.match(page.text, /Yönetim|Özet/);
});

test('yönetim: boşta süre (30 dk) ve mutlak süre (8 sa) aşımında oturum düşer', async () => {
  const idle = await loggedIn();
  assert.equal((await idle.get('/yonetim')).status, 200);
  ctx.advance(ADMIN_IDLE_MS - MIN);
  assert.equal((await idle.get('/yonetim')).status, 200, 'etkinlik süreyi yeniler');
  ctx.advance(ADMIN_IDLE_MS + MIN);
  assert.equal((await idle.get('/yonetim')).status, 303, 'boşta süre doldu');
  assert.equal((await idle.get('/yonetim')).status, 303);

  const abs = await loggedIn();
  let elapsed = 0;
  while (elapsed + 20 * MIN < ADMIN_ABSOLUTE_MS) {
    ctx.advance(20 * MIN);
    elapsed += 20 * MIN;
    assert.equal((await abs.get('/yonetim')).status, 200, `${elapsed / MIN} dk`);
  }
  ctx.advance(ADMIN_ABSOLUTE_MS - elapsed + MIN); // sürekli etkinliğe rağmen mutlak sınır
  assert.equal((await abs.get('/yonetim')).status, 303, 'mutlak süre doldu');
});

test('yönetim: User-Agent değişirse oturum düşer', async () => {
  const c = await loggedIn();
  const tok = c.cookie('kk_a');
  const other = ctx.client({ userAgent: 'baska-tarayici/9.9' });
  other.setCookie('kk_a', tok);
  assert.equal((await other.get('/yonetim')).status, 303);
  assert.equal((await c.get('/yonetim')).status, 303, 'oturum silindi');
});

test('yönetim: POST\'lar CSRF\'siz, yanlış ya da ziyaretçi belirteciyle 403; yönetici belirteciyle başarılı', async () => {
  const order = await placeOrder();
  const c = await loggedIn();
  const adminToken = await adminCsrf(c);
  const visitorToken = field((await ctx.client().get('/yonetim/giris')).text, '_csrf');
  const url = `/yonetim/siparisler/${order.id}/durum`;
  assert.equal((await c.post(url, { status: 'onaylandi' })).status, 403);
  assert.equal((await c.post(url, { _csrf: 'x', status: 'onaylandi' })).status, 403);
  assert.equal((await c.post(url, { _csrf: visitorToken, status: 'onaylandi' })).status, 403);
  assert.equal((await c.post(url, { _csrf: adminToken, status: 'onaylandi' }, { headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await c.post('/yonetim/cikis', {})).status, 403);
  assert.equal((await c.post('/yonetim/urunler/1', { price: '1', stock: '1' })).status, 403);
  assert.equal((await c.post('/yonetim/talepler/1/durum', { status: 'arandi' })).status, 403);
  assert.equal(ctx.db.prepare('SELECT status FROM orders WHERE id = ?').get(order.id).status, 'yeni');
  assert.equal((await c.post(url, { _csrf: adminToken, status: 'onaylandi' })).status, 303);
  assert.equal(ctx.db.prepare('SELECT status FROM orders WHERE id = ?').get(order.id).status, 'onaylandi');
  assert.ok(audit('csrf_fail') >= 5);
  // yönetim belirteci başka oturumda geçersiz
  const c2 = await loggedIn();
  assert.equal((await c2.post(url, { _csrf: adminToken, status: 'hazirlaniyor' })).status, 403);
  // giriş formu yönetici belirteciyle değil ziyaretçi belirteciyle korunur
  const anon = ctx.client();
  assert.equal((await anon.post('/yonetim/giris', { username: ADMIN_USER, password: ADMIN_PASS })).status, 403);
});

test('yönetim: giriş denemeleri 10/15 dk ile sınırlı', async () => {
  const c = ctx.client({ ip: '198.51.100.50' });
  const t = await tokens(c, '/yonetim/giris');
  const statuses = [];
  for (let i = 0; i < 11; i++) statuses.push((await c.post('/yonetim/giris', { _csrf: t.csrf, username: 'kimse', password: 'x'.repeat(201) })).status);
  assert.deepEqual(statuses.slice(0, 10).every((s) => s === 401), true);
  assert.equal(statuses[10], 429);
});

// ── 14. Durum makinesi ──
test('durum makinesi: geçersiz geçiş reddedilir; iptal stoku bir kez geri yükler', async () => {
  const stock0 = stockOf('KK-0011');
  const order = await placeOrder('KK-0011', 3);
  assert.equal(stockOf('KK-0011'), stock0 - 3);
  const c = await loggedIn();
  const csrf = await adminCsrf(c, `/yonetim/siparisler/${order.id}`);
  const url = `/yonetim/siparisler/${order.id}/durum`;
  const status = () => ctx.db.prepare('SELECT status FROM orders WHERE id = ?').get(order.id).status;

  for (const bad of ['teslim_edildi', 'hazirlaniyor', 'yeni', 'bozuk', '', 'IPTAL']) {
    const r = await c.post(url, { _csrf: csrf, status: bad });
    assert.equal(r.status, 422, bad);
    assert.equal(status(), 'yeni');
  }
  assert.equal(stockOf('KK-0011'), stock0 - 3);

  assert.equal((await c.post(url, { _csrf: csrf, status: 'onaylandi' })).status, 303);
  assert.equal((await c.post(url, { _csrf: csrf, status: 'iptal' })).status, 303);
  assert.equal(status(), 'iptal');
  assert.equal(stockOf('KK-0011'), stock0, 'iptal stoğu geri yükledi');

  const again = await c.post(url, { _csrf: csrf, status: 'iptal' });
  assert.equal(again.status, 422);
  assert.equal(stockOf('KK-0011'), stock0, 'ikinci iptal stoğu değiştirmez');
  for (const to of ['onaylandi', 'hazirlaniyor', 'teslim_edildi', 'yeni']) {
    assert.equal((await c.post(url, { _csrf: csrf, status: to })).status, 422, `iptal → ${to}`);
  }
  assert.equal(status(), 'iptal');
  assert.equal(stockOf('KK-0011'), stock0);
  assert.ok(audit('status_change') >= 2);
});

test('durum makinesi: tam yaşam döngüsü yeni → onaylandı → hazırlanıyor → teslim edildi (stok geri gelmez)', async () => {
  const stock0 = stockOf('KK-0012');
  const order = await placeOrder('KK-0012', 1);
  const c = await loggedIn();
  const csrf = await adminCsrf(c);
  const url = `/yonetim/siparisler/${order.id}/durum`;
  for (const to of ['onaylandi', 'hazirlaniyor', 'teslim_edildi']) assert.equal((await c.post(url, { _csrf: csrf, status: to })).status, 303, to);
  assert.equal((await c.post(url, { _csrf: csrf, status: 'iptal' })).status, 422);
  assert.equal(stockOf('KK-0012'), stock0 - 1);
  assert.equal((await c.post('/yonetim/siparisler/999999/durum', { _csrf: csrf, status: 'iptal' })).status, 404);
  const detail = await c.get(`/yonetim/siparisler/${order.id}`);
  assert.match(detail.text, /Teslim edildi/);
  assert.match(detail.text, /bu sipariş kapalı/i);
});

test('talepler: durum makinesi yeni → arandı → kapandı; atlama ve geri dönüş reddedilir', async () => {
  const cust = ctx.client();
  const t = await tokens(cust, '/iletisim');
  ctx.advance(3000);
  assert.equal((await cust.post('/iletisim', { _csrf: t.csrf, _ts: t.ts, name: 'Talep Sahibi', phone: '05331112233', message: 'Karavan fiyatlarını öğrenmek istiyorum.', consent: '1' })).status, 303);
  const inq = ctx.db.prepare('SELECT id FROM inquiries ORDER BY id DESC LIMIT 1').get();
  const c = await loggedIn();
  const csrf = await adminCsrf(c, '/yonetim/talepler');
  const url = `/yonetim/talepler/${inq.id}/durum`;
  assert.match((await c.get('/yonetim/talepler')).text, /Talep Sahibi/);
  assert.equal((await c.post(url, { _csrf: csrf, status: 'kapandi' })).status, 422);
  assert.equal((await c.post(url, { _csrf: csrf, status: 'arandi' })).status, 303);
  assert.equal((await c.post(url, { _csrf: csrf, status: 'yeni' })).status, 422);
  assert.equal((await c.post(url, { _csrf: csrf, status: 'kapandi' })).status, 303);
  assert.equal(ctx.db.prepare('SELECT status FROM inquiries WHERE id = ?').get(inq.id).status, 'kapandi');
  assert.equal((await c.post('/yonetim/talepler/999999/durum', { _csrf: csrf, status: 'arandi' })).status, 404);
});

test('ürünler: fiyat TL → kuruş, stok ve yayın durumu güncellenir; hatalı girdi 422', async () => {
  const id = ctx.productId('KK-0015');
  const c = await loggedIn();
  const form = await c.get(`/yonetim/urunler/${id}`);
  assert.equal(form.status, 200);
  const csrf = field(form.text, '_csrf');
  const url = `/yonetim/urunler/${id}`;
  for (const bad of [{ price: 'abc', stock: '5' }, { price: '10', stock: '-1' }, { price: '10', stock: '1.5' }, { price: '', stock: '5' }, { price: '-5', stock: '5' }]) {
    const r = await c.post(url, { _csrf: csrf, rev: field(form.text, 'rev'), ...bad });
    assert.equal(r.status, 422, JSON.stringify(bad));
    assert.ok(r.text.includes('id="e-price"') || r.text.includes('id="e-stock"'));
  }
  const rev = field(form.text, 'rev');
  const ok = await c.post(url, { _csrf: csrf, rev, price: '1.250,50', stock: '7', active: '1', name: 'Hack', sku: 'KK-HACK', currency: 'GBP' });
  assert.equal(ok.status, 303);
  const row = ctx.db.prepare('SELECT name, sku, price_minor, stock, active, currency FROM products WHERE id = ?').get(id);
  assert.equal(row.price_minor, 125050);
  assert.equal(row.stock, 7);
  assert.equal(row.active, 1);
  assert.notEqual(row.name, 'Hack');
  assert.equal(row.sku, 'KK-0015');
  assert.equal(row.currency, 'TRY');
  const rev2 = field((await c.get(url)).text, 'rev');
  const hide = await c.post(url, { _csrf: csrf, rev: rev2, price: '1250,50', stock: '7' });
  assert.equal(hide.status, 303);
  assert.equal(ctx.db.prepare('SELECT active FROM products WHERE id = ?').get(id).active, 0);
  assert.equal((await ctx.client().get('/parcalar/13-pin-kablo-soketi')).status, 404);
  assert.equal((await c.post('/yonetim/urunler/999999', { _csrf: csrf, rev: '0', price: '1', stock: '1' })).status, 404);
  assert.match((await c.get('/yonetim/urunler')).text, /13 pin römork soketi/);
  assert.ok(audit('product_update') >= 2);
});

test('panel: özet yeni sipariş, yeni talep ve düşük stok gösterir', async () => {
  await placeOrder('KK-0014', 1);
  const c = await loggedIn();
  const r = await c.get('/yonetim');
  assert.equal(r.status, 200);
  assert.match(r.text, /<b>\d+<\/b><span><a [^>]*>Yeni sipariş<\/a>/);
  assert.match(r.text, /<b>\d+<\/b><span><a [^>]*>Yeni talep<\/a>/);
  assert.match(r.text, /Düşük stok/);
  assert.match((await c.get('/yonetim/siparisler?durum=yeni')).text, /KK-[A-Z0-9]{8}/);
  assert.equal((await c.get('/yonetim/siparisler?durum=bozuk')).status, 200);
});

// ── 1. XSS (yönetim sayfaları) ──
test('xss: yönetim sayfalarında müşteri adı, not, adres, mesaj ve ürün adı kaçışlı', async () => {
  const PAY = ['<script>alert(1)</script>', '"onmouseover="alert(1)', '<img src=x onerror=alert(1)>'];
  const buyer = ctx.client();
  assert.equal((await addToCart(buyer, ctx.productId('KK-0016'), 1)).status, 303);
  const { res } = await checkout(ctx, buyer, { name: PAY[0], notes: PAY[1], delivery: 'adrese', payment: 'kapida', town: 'Girne', address: PAY[2], email: 'x@ornek.com' });
  assert.equal(res.status, 303);
  const order = ctx.db.prepare('SELECT id FROM orders ORDER BY id DESC LIMIT 1').get();
  const inq = ctx.client();
  const t = await tokens(inq, '/iletisim');
  ctx.advance(3000);
  assert.equal((await inq.post('/iletisim', { _csrf: t.csrf, _ts: t.ts, name: PAY[0], phone: '05331234567', email: 'a@b.cc', message: `${PAY[1]} ${PAY[2]}`, consent: '1' })).status, 303);
  const now = new Date(ctx.clock.t).toISOString();
  ctx.db.prepare(`INSERT INTO products (kind, slug, name, category, sku, price_minor, currency, stock, active, created_at, updated_at) VALUES ('part', 'adm-xss', ?, 'gaz', 'KK-XA', 100, 'TRY', 1, 1, ?, ?)`).run(PAY[0], now, now);

  const c = await loggedIn();
  const pages = [`/yonetim/siparisler/${order.id}`, '/yonetim/siparisler', '/yonetim/talepler', '/yonetim/urunler', '/yonetim'];
  for (const p of pages) {
    const r = await c.get(p);
    assert.equal(r.status, 200, p);
    for (const raw of [PAY[0], PAY[1], PAY[2]]) assert.ok(!r.text.includes(raw), `${p}: ham yük ${raw}`);
    assert.ok(!r.text.includes('"onmouseover="'), p);
  }
  const detail = await c.get(`/yonetim/siparisler/${order.id}`);
  assert.match(detail.text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(detail.text, /&quot;onmouseover=&quot;/);
  const login = await ctx.client().get('/yonetim/giris');
  assert.ok(!login.text.includes('<script>'));
  const wrong = await adminLogin(ctx, ctx.client(), { username: PAY[0], password: 'yanlis-parola-123' });
  assert.equal(wrong.res.status, 401);
  assert.ok(!wrong.res.text.includes(PAY[0]));
  assert.match(wrong.res.text, /&lt;script&gt;/);
});

test('ürünler: eski form (arada sipariş) reddedilir, stok korunur; iptal ve admin düzenlemesi sürümü artırır', async () => {
  const sku = 'KK-0016';
  const id = ctx.productId(sku);
  const c = await loggedIn();
  const form = await c.get(`/yonetim/urunler/${id}`);
  const csrf = field(form.text, '_csrf');
  const staleRev = field(form.text, 'rev');
  const stockBefore = stockOf(sku);
  const order = await placeOrder(sku, 1); // form açıkken sipariş
  assert.equal(stockOf(sku), stockBefore - 1);
  const stale = await c.post(`/yonetim/urunler/${id}`, { _csrf: csrf, rev: staleRev, price: '100', stock: String(stockBefore), active: '1' });
  assert.equal(stale.status, 422);
  assert.match(stale.text, /bu arada değişti/);
  assert.equal(stockOf(sku), stockBefore - 1, 'eski form sipariş sonrası stoğu ezmedi');
  assert.ok(stale.text.includes(`value="${stockBefore - 1}"`), 'güncel değerler gösterilir');
  const freshRev = field(stale.text, 'rev');
  assert.notEqual(freshRev, staleRev);
  // iptal stoğu geri yükler ve sürümü artırır
  const csrf2 = await adminCsrf(c, `/yonetim/siparisler/${order.id}`);
  await c.post(`/yonetim/siparisler/${order.id}/durum`, { _csrf: csrf2, status: 'iptal' });
  assert.equal(stockOf(sku), stockBefore);
  assert.equal((await c.post(`/yonetim/urunler/${id}`, { _csrf: csrf, rev: freshRev, price: '100', stock: '5', active: '1' })).status, 422, 'iptal sonrası da eski sürüm geçersiz');
  const ok = await c.post(`/yonetim/urunler/${id}`, { _csrf: csrf, rev: field((await c.get(`/yonetim/urunler/${id}`)).text, 'rev'), price: '100', stock: '5', active: '1' });
  assert.equal(ok.status, 303);
  assert.equal(stockOf(sku), 5);
  assert.ok(ctx.db.prepare('SELECT updated_at FROM products WHERE id = ?').get(id).updated_at);
});

// ── Y2: sürüm önce denetlenir ──
const stockInForm = (text) => /id="f-stock"[^>]*value="([^"]*)"/.exec(text)?.[1];

test('ürünler: eski/eksik/bozuk sürümde diğer alan hataları ne olursa olsun güncel değerler gösterilir, eski stok yeniden yazılamaz', async () => {
  const sku = 'KK-0017';
  const id = ctx.productId(sku);
  const url = `/yonetim/urunler/${id}`;
  const c = await loggedIn();
  const form = await c.get(url);
  const csrf = field(form.text, '_csrf');
  const rev0 = field(form.text, 'rev');
  const stock0 = stockOf(sku);
  await placeOrder(sku, 2); // form açıkken sipariş: stok -2, sürüm artar
  const now = stock0 - 2;
  assert.equal(stockOf(sku), now);

  // 1) eski sürüm + geçersiz fiyat → "bu arada değişti", gönderilen değerler atılır
  const stale = await c.post(url, { _csrf: csrf, rev: rev0, price: '89O', stock: String(stock0), active: '1' });
  assert.equal(stale.status, 422);
  assert.match(stale.text, /bu arada değişti/);
  assert.equal(stockInForm(stale.text), String(now), 'güncel stok gösterilir, eski stok değil');
  assert.ok(!stale.text.includes('89O'));
  assert.notEqual(field(stale.text, 'rev'), rev0);
  // düzeltilmiş fiyatla yeniden gönderince DB'ye eski stok DEĞİL güncel stok yazılır
  const price = /id="f-price"[^>]*value="([^"]*)"/.exec(stale.text)[1];
  const ok = await c.post(url, { _csrf: csrf, rev: field(stale.text, 'rev'), price, stock: stockInForm(stale.text), active: '1' });
  assert.equal(ok.status, 303);
  assert.equal(stockOf(sku), now);

  // 2) eksik ve bozuk sürüm
  for (const bad of [undefined, '', 'abc', '-1', '1.5', '99999999999']) {
    const r = await c.post(url, { _csrf: csrf, rev: bad, price: '89O', stock: '999', active: '1' });
    assert.equal(r.status, 422, String(bad));
    assert.match(r.text, /bu arada değişti|form süresi doldu/);
    assert.equal(stockInForm(r.text), String(now));
  }
  const valid = await c.post(url, { _csrf: csrf, price: '100', stock: '999', active: '1' });
  assert.equal(valid.status, 422, 'sürümsüz geçerli form da yazılmaz');
  assert.equal(stockOf(sku), now);

  // 3) sürüm güncel + geçersiz fiyat → kullanıcı girdisi korunur, aynı sürümle; sonra geçerli gönderim başarılı
  const fresh = await c.get(url);
  const rev1 = field(fresh.text, 'rev');
  const bad = await c.post(url, { _csrf: csrf, rev: rev1, price: '89O', stock: '9', active: '1' });
  assert.equal(bad.status, 422);
  assert.ok(bad.text.includes('value="89O"'));
  assert.equal(stockInForm(bad.text), '9');
  assert.equal(field(bad.text, 'rev'), rev1, 'aynı sürüm');
  assert.ok(bad.text.includes('id="e-price"'));
  // arada sipariş olursa aynı sayfadan yapılan gönderim reddedilir ve stok korunur
  await placeOrder(sku, 1);
  const after = stockOf(sku);
  const lateOk = await c.post(url, { _csrf: csrf, rev: rev1, price: '100', stock: '9', active: '1' });
  assert.equal(lateOk.status, 422);
  assert.equal(stockOf(sku), after);
  // hiçbir şey değişmediyse düzeltilmiş gönderim başarılı olur
  const again = await c.get(url);
  const bad2 = await c.post(url, { _csrf: csrf, rev: field(again.text, 'rev'), price: 'x', stock: '4', active: '1' });
  assert.equal(bad2.status, 422);
  const good = await c.post(url, { _csrf: csrf, rev: field(bad2.text, 'rev'), price: '100', stock: '4', active: '1' });
  assert.equal(good.status, 303);
  assert.equal(stockOf(sku), 4);
});

test('nav: yönetimde ürün yayından kaldırılınca/yayınlanınca sayılar değişir; stok sıfırlanması yayını etkilemez', async () => {
  const before = getNav(ctx.db);
  const sku = 'KK-0018'; // havalandırma ve iklim
  const id = ctx.productId(sku);
  const catBefore = before.categories.find((c) => c.slug === 'havalandirma-ve-iklim').count;
  const c = await loggedIn();
  const url = `/yonetim/urunler/${id}`;
  let form = await c.get(url);
  const csrf = field(form.text, '_csrf');
  assert.equal((await c.post(url, { _csrf: csrf, rev: field(form.text, 'rev'), price: '100', stock: '0' })).status, 303);
  let nav = getNav(ctx.db);
  assert.equal(nav.partCount, before.partCount - 1);
  assert.equal(nav.categories.find((x) => x.slug === 'havalandirma-ve-iklim').count, catBefore - 1);
  form = await c.get(url);
  assert.equal((await c.post(url, { _csrf: csrf, rev: field(form.text, 'rev'), price: '100', stock: '0', active: '1' })).status, 303);
  nav = getNav(ctx.db);
  assert.equal(nav.partCount, before.partCount, 'yeniden yayınlanınca geri döner; stok 0 olması yayını etkilemez');
  assert.deepEqual(nav, before);
});

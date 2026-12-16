import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, tokens, addToCart } from '../test-support/helpers.js';

let ctx;
before(async () => {
  ctx = await startApp();
});
after(async () => {
  await ctx.close();
});

const contact = (t, extra = {}) => ({
  _csrf: t.csrf,
  _ts: t.ts,
  name: 'Mehmet Demir',
  phone: '05331234567',
  message: 'Merhaba, karavanlar hakkında bilgi istiyorum.',
  consent: '1',
  ...extra,
});
const inquiryCount = () => ctx.db.prepare('SELECT COUNT(*) AS n FROM inquiries').get().n;
const csrfFails = () => ctx.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'csrf_fail'").get().n;

// ── 2. CSRF ──
test('csrf: belirteçsiz, yanlış ve başka ziyaretçinin belirteciyle POST 403; geçerli başarı', async () => {
  const c = ctx.client();
  const t = await tokens(c);
  ctx.advance(3000);
  const baseline = inquiryCount();
  const failsBefore = csrfFails();

  assert.equal((await c.post('/iletisim', { ...contact(t), _csrf: undefined })).status, 403);
  assert.equal((await c.post('/iletisim', contact(t, { _csrf: '' }))).status, 403);
  assert.equal((await c.post('/iletisim', contact(t, { _csrf: 'yanlis-belirtec' }))).status, 403);
  assert.equal((await c.post('/iletisim', contact(t, { _csrf: `${t.csrf}x` }))).status, 403);

  const other = ctx.client();
  const ot = await tokens(other);
  assert.notEqual(ot.csrf, t.csrf);
  assert.equal((await c.post('/iletisim', contact(t, { _csrf: ot.csrf }))).status, 403);

  assert.equal(inquiryCount(), baseline);
  assert.equal(csrfFails() - failsBefore, 5);

  const ok = await c.post('/iletisim', contact(t));
  assert.equal(ok.status, 303);
  assert.equal(ok.location, '/iletisim');
  assert.equal(inquiryCount(), baseline + 1);
});

test('csrf: çerezsiz (ziyaretçi kimliği olmayan) POST 403', async () => {
  const c = ctx.client();
  const t = await tokens(c);
  ctx.advance(3000);
  const r = await ctx.client().post('/iletisim', contact(t));
  assert.equal(r.status, 403);
});

test('csrf: yabancı Origin ve Sec-Fetch-Site: cross-site 403 (geçerli belirteçle bile)', async () => {
  const c = ctx.client();
  const t = await tokens(c);
  ctx.advance(3000);
  const baseline = inquiryCount();
  for (const headers of [
    { origin: 'https://evil.example' },
    { origin: 'null' },
    { origin: `http://127.0.0.1:${ctx.port}.evil.example` },
    { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'same-site' },
  ]) {
    const r = await c.post('/iletisim', contact(t), { headers });
    assert.equal(r.status, 403, JSON.stringify(headers));
  }
  assert.equal(inquiryCount(), baseline);
  const same = await c.post('/iletisim', contact(t), { headers: { origin: ctx.base, 'sec-fetch-site': 'same-origin' } });
  assert.equal(same.status, 303);
});

test('csrf: sepet POST uç noktaları da korunur', async () => {
  const c = ctx.client();
  await tokens(c, '/iletisim');
  const id = ctx.productId('KK-0001');
  for (const path of ['/sepet/ekle', '/sepet/guncelle', '/sepet/sil']) {
    assert.equal((await c.post(path, { product_id: id, qty: 1 })).status, 403, path);
    assert.equal((await c.post(path, { _csrf: 'x', product_id: id, qty: 1 })).status, 403, path);
  }
  assert.equal((await addToCart(c, id, 1)).status, 303);
});

test('csrf: çerezler SameSite=Lax ve CSRF belirteci ziyaretçiye bağlı, formda gizli alan olarak gelir', async () => {
  const c = ctx.client();
  const r = await c.get('/iletisim');
  assert.match(r.text, /name="_csrf" value="[A-Za-z0-9_-]{43}"/);
  assert.ok(r.setCookies.every((s) => /SameSite=(Lax|Strict)/.test(s)));
});

// ── 17. Spam ──
test('spam: bal küpü (website) dolu ise ret, kayıt oluşmaz', async () => {
  const c = ctx.client();
  const t = await tokens(c);
  ctx.advance(3000);
  const baseline = inquiryCount();
  const r = await c.post('/iletisim', contact(t, { website: 'http://spam.example' }));
  assert.equal(r.status, 400);
  assert.equal(inquiryCount(), baseline);
  const okEmpty = await c.post('/iletisim', contact(t, { website: '' }));
  assert.equal(okEmpty.status, 303);
});

test('spam: _ts 2 sn\'den taze ya da imzası bozuk ya da 2 saatten eski ise ret', async () => {
  const c = ctx.client();
  const t = await tokens(c);
  const baseline = inquiryCount();

  const tooFast = await c.post('/iletisim', contact(t));
  assert.equal(tooFast.status, 422);
  assert.match(tooFast.text, /çok hızlı/);

  ctx.advance(3000);
  const [tsValue, sig] = t.ts.split('.');
  const tampered = await c.post('/iletisim', contact(t, { _ts: `${tsValue}.${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}` }));
  assert.equal(tampered.status, 400);
  const forged = await c.post('/iletisim', contact(t, { _ts: `${Number(tsValue) - 10_000}.${sig}` }));
  assert.equal(forged.status, 400);
  const missing = await c.post('/iletisim', contact(t, { _ts: undefined }));
  assert.equal(missing.status, 400);
  const otherVisitorTs = (await tokens(ctx.client())).ts;
  assert.equal((await c.post('/iletisim', contact(t, { _ts: otherVisitorTs }))).status, 400);

  ctx.advance(2 * 60 * 60 * 1000);
  const stale = await c.post('/iletisim', contact(t));
  assert.equal(stale.status, 422);
  assert.match(stale.text, /süresi doldu/);
  assert.equal(inquiryCount(), baseline);

  const fresh = await tokens(c);
  ctx.advance(2500);
  assert.equal((await c.post('/iletisim', contact(fresh))).status, 303);
  assert.equal(inquiryCount(), baseline + 1);
});

test('spam: karavan talep formunda da aynı korumalar çalışır', async () => {
  const c = ctx.client();
  const t = await tokens(c, '/karavanlar/4-yatakli-cekme-karavan');
  assert.equal(t.status, 200);
  const baseline = inquiryCount();
  const body = { _csrf: t.csrf, _ts: t.ts, name: 'Ali Veli', phone: '+90 533 123 45 67', consent: '1' };
  assert.equal((await c.post('/karavanlar/4-yatakli-cekme-karavan/talep', { ...body, website: 'x' })).status, 400);
  assert.equal((await c.post('/karavanlar/4-yatakli-cekme-karavan/talep', body)).status, 422);
  ctx.advance(3000);
  const ok = await c.post('/karavanlar/4-yatakli-cekme-karavan/talep', body);
  assert.equal(ok.status, 303);
  assert.equal(ok.location, '/karavanlar/4-yatakli-cekme-karavan');
  const row = ctx.db.prepare("SELECT kind, product_id, phone, status FROM inquiries ORDER BY id DESC LIMIT 1").get();
  assert.equal(row.kind, 'karavan');
  assert.equal(row.phone, '+905331234567');
  assert.equal(row.status, 'yeni');
  assert.equal(inquiryCount(), baseline + 1);
  assert.equal((await c.post('/karavanlar/olmayan-karavan/talep', body)).status, 404);
});

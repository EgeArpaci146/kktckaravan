import test from 'node:test';
import assert from 'node:assert/strict';
import { phone, email, text, intRange, oneOf, consent, runSchema, isSlug, pick } from '../src/lib/validate.js';
import { parsePriceToMinor, formatMoney, minorToInput, mulMinor } from '../src/lib/money.js';
import { parseForm } from '../src/security/body.js';
import { createRateLimiter } from '../src/security/ratelimit.js';
import { hashPassword, verifyPassword, validateNewPassword } from '../src/security/password.js';
import { clientIp, ipKey } from '../src/security/origin.js';
import { newOrderNo, normalizeOrderNo, normalizeCode } from '../src/lib/ids.js';

test('doğrulama: telefon biçimleri kabul edilir ve normalize edilir', () => {
  const p = phone();
  assert.equal(p('+90 533 123 45 67').value, '+905331234567');
  assert.equal(p('0533 123 45 67').value, '05331234567');
  assert.equal(p('0392 123 45 67').value, '03921234567');
  assert.equal(p('(0392) 123-45-67').value, '03921234567');
});

test('doğrulama: kısa, harfli ve bozuk telefon reddedilir', () => {
  const p = phone();
  for (const bad of ['', '12345', '0533 12', 'abc', '0533 123 45 6x', '05331234567890123', '53+3123456789', '<script>']) {
    assert.ok(p(bad).error, `reddedilmeli: ${bad}`);
  }
});

test('doğrulama: e-posta isteğe bağlı ama biçimli, en çok 120 karakter', () => {
  const e = email();
  assert.equal(e('').value, '');
  assert.equal(e('ayse@ornek.com').value, 'ayse@ornek.com');
  for (const bad of ['ayse', 'a@b', '@ornek.com', 'a b@ornek.com', 'a@ornek..com', `${'a'.repeat(120)}@ornek.com`]) {
    assert.ok(e(bad).error, `reddedilmeli: ${bad}`);
  }
});

test('doğrulama: metin uzunluk sınırları ve çok satırlı alan', () => {
  const n = text({ label: 'Ad', min: 2, max: 5, required: true });
  assert.ok(n('').error && n('a').error && n('abcdef').error);
  assert.equal(n('  abc  ').value, 'abc');
  assert.equal(text({ label: 'x', max: 10, multiline: true })('a\r\nb').value, 'a\nb');
  assert.equal(text({ label: 'x', max: 10 })('a\nb').value, 'a b');
});

test('doğrulama: tamsayı katıdır ("1.5", "1e9", "abc", boş, taşma reddedilir)', () => {
  const q = intRange({ label: 'Adet', min: 1, max: 20 });
  assert.equal(q('3').value, 3);
  for (const bad of ['0', '-1', '1.5', '1e9', 'abc', '', ' ', '21', '99999999999', '0x10']) assert.ok(q(bad).error, bad);
});

test('doğrulama: oneOf, consent, runSchema yalnızca şemadaki alanları okur, slug ve pick', () => {
  assert.ok(oneOf(['a', 'b'], { label: 'x' })('c').error);
  assert.equal(oneOf(['a', 'b'], { label: 'x' })('a').value, 'a');
  assert.ok(consent()('').error && consent()('1').value === true && consent()('on').value === true);
  const r = runSchema({ a: '1', evil: 'x', price: '1' }, { a: text({ label: 'a', max: 5 }) });
  assert.deepEqual(Object.keys(r.values), ['a']);
  assert.ok(isSlug('abc-1') && !isSlug('A') && !isSlug("a'b") && !isSlug('a'.repeat(81)));
  assert.equal(pick({ a: 1 }, '__proto__', 'yok'), 'yok');
  assert.equal(pick({ a: 1 }, 'constructor', 'yok'), 'yok');
});

test('para: TL girdisi kuruşa çevrilir, geçersizler null', () => {
  assert.equal(parsePriceToMinor('1250'), 125000);
  assert.equal(parsePriceToMinor('1.250,50'), 125050);
  assert.equal(parsePriceToMinor('1250.5'), 125050);
  assert.equal(parsePriceToMinor('1.250'), 125000);
  assert.equal(parsePriceToMinor('12,5'), 1250);
  for (const bad of ['', 'abc', '-5', '1,234,5', '1e3', '99999999999999999999']) assert.equal(parsePriceToMinor(bad), null, bad);
  assert.equal(minorToInput(125050), '1250,50');
  assert.match(formatMoney(125050, 'TRY'), /1\.250,50/);
  assert.throws(() => mulMinor(Number.MAX_SAFE_INTEGER, 20), RangeError);
});

test('gövde ayrıştırma: yinelenen anahtar, denetim karakteri, geçersiz UTF-8, NFC', () => {
  const b = (s) => Buffer.from(s);
  assert.throws(() => parseForm(b('a=1&a=2')), { status: 400 });
  assert.throws(() => parseForm(b('a=%00')), { status: 400 });
  assert.throws(() => parseForm(b('a=%07')), { status: 400 });
  assert.throws(() => parseForm(Buffer.from([0x61, 0x3d, 0xff, 0xfe])), { status: 400 });
  assert.throws(() => parseForm(b('a=%E0%A4%A')), { status: 400 });
  assert.equal(parseForm(b('a=x%0Ay')).a, 'x\ny');
  assert.equal(parseForm(b('a=e%CC%81')).a, 'é'); // e + birleşik vurgu → NFC
  assert.equal(parseForm(b('a=+b+')).a, 'b');
  const poly = parseForm(b('__proto__=x&constructor=y'));
  assert.equal(Object.getPrototypeOf(poly), null);
});

test('hız sınırlayıcı: pencere dolunca reddeder, süre geçince açar, anahtarlar sınırlıdır', () => {
  const clock = { t: 1_000_000 };
  const rl = createRateLimiter({ now: () => clock.t, maxKeys: 3 });
  for (let i = 0; i < 3; i++) assert.equal(rl.hit('x', 'a', 3, 1000).ok, true);
  const blocked = rl.hit('x', 'a', 3, 1000);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfter >= 1);
  assert.equal(rl.hit('x', 'b', 3, 1000).ok, true);
  clock.t += 1001;
  assert.equal(rl.hit('x', 'a', 3, 1000).ok, true);
  for (const k of ['k1', 'k2', 'k3', 'k4', 'k5']) rl.hit('y', k, 1, 1000);
  assert.ok(rl.size() <= 3);
  rl.stop();
});

test('parola: scrypt özeti doğrulanır, yanlış parola ve bozuk özet reddedilir', async () => {
  const hash = await hashPassword('uzun-bir-parola-123', { N: 1024, r: 8, p: 1 });
  assert.match(hash, /^scrypt\$1024\$8\$1\$/);
  assert.equal(await verifyPassword('uzun-bir-parola-123', hash), true);
  assert.equal(await verifyPassword('yanlis', hash), false);
  assert.equal(await verifyPassword('x', 'scrypt$1$1$1$a$b'), false);
  assert.equal(await verifyPassword('x', 'duz-metin'), false);
  assert.ok(validateNewPassword('mudur', 'kisa'));
  assert.ok(validateNewPassword('uzun-kullanici-adi', 'UZUN-KULLANICI-ADI'));
  assert.equal(validateNewPassword('mudur', 'yeterince-uzun-parola'), null);
});

test('istemci IP: TRUST_PROXY kapalıyken X-Forwarded-For yok sayılır, açıkken en sağdaki alınır, IPv6 /64', () => {
  const req = (xff, remote = '::ffff:203.0.113.9') => ({ headers: xff ? { 'x-forwarded-for': xff } : {}, socket: { remoteAddress: remote } });
  assert.equal(clientIp(req('1.2.3.4'), { trustProxy: false }), '203.0.113.9');
  assert.equal(clientIp(req('9.9.9.9, 1.2.3.4'), { trustProxy: true }), '1.2.3.4');
  assert.equal(clientIp(req('sahte'), { trustProxy: true }), '203.0.113.9');
  assert.equal(ipKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), ipKey('2001:db8:1:2::1'));
  assert.notEqual(ipKey('2001:db8:1:3::1'), ipKey('2001:db8:1:2::1'));
});

test('kimlikler: sipariş numarası biçimi ve normalizasyon', () => {
  assert.match(newOrderNo(), /^KK-[A-HJKMNP-Z2-9]{8}$/);
  assert.equal(normalizeOrderNo(' kk abcd2345 '), 'KK-ABCD2345');
  assert.equal(normalizeCode('abcde-fgh23'), 'ABCDEFGH23');
});

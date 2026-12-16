import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, tokens, adminLogin, ADMIN_USER, ADMIN_PASS } from '../test-support/helpers.js';
import { fakeVerifier, sleep, until } from '../test-support/fake-verifier.js';
import { createAdmin } from '../scripts/create-admin.js';
import { attemptLogin, MAX_VERIFY, loginState, PUBLIC_MAX_INFLIGHT } from '../src/services/admin.js';

let ctx;
before(async () => {
  ctx = await startApp({ admin: true });
  await createAdmin(ctx.db, { username: 'ikinci', password: 'ikinci-yonetici-parolasi-1', now: ctx.clock.t });
});
after(async () => {
  await ctx.close();
});

const now = () => ctx.clock.t;

async function newDevice(ip, { username = ADMIN_USER, password = ADMIN_PASS } = {}) {
  const c = ctx.client({ ip });
  const { res } = await adminLogin(ctx, c, { username, password });
  assert.equal(res.status, 303);
  const cookie = c.cookie('kk_dev');
  assert.ok(cookie, 'cihaz çerezi verildi');
  return { cookie };
}

// Saldırı: her biri başka IPv6 /64'ten, doğru kullanıcı adı + yanlış parola; kuyruğu sürekli dolu tutar.
async function startFlood() {
  const fl = ctx.client({ ip: '203.0.113.250' });
  const t = await tokens(fl, '/yonetim/giris');
  let stop = false;
  let k = 0;
  const pending = [];
  const statuses = [];
  const loop = (async () => {
    while (!stop) {
      for (let i = 0; i < 10; i++) {
        const n = k++;
        pending.push(
          fl
            .post('/yonetim/giris', { _csrf: t.csrf, username: ADMIN_USER, password: `saldiri-${n}-yanlis` }, { headers: { 'x-forwarded-for': `2001:db8:${n >> 8}:${n & 255}::1` } })
            .then((r) => statuses.push(r.status)),
        );
      }
      await sleep(150);
    }
  })();
  await sleep(300);
  return {
    stop: async () => {
      stop = true;
      await loop;
      await Promise.all(pending);
      return statuses;
    },
  };
}

test('cihaz şeridi (gerçek scrypt, uçtan uca): kuyruk saldırıyla doluyken geçerli cihaz çerezli doğru parola her seferinde 303 alır', async () => {
  const { cookie } = await newDevice('198.51.100.30');
  const flood = await startFlood();
  for (let i = 0; i < 3; i++) {
    const d = ctx.client({ ip: `198.51.100.${40 + i}` });
    d.setCookie('kk_dev', cookie);
    const { res } = await adminLogin(ctx, d);
    assert.equal(res.status, 303, `cihaz denemesi ${i + 1}`);
    assert.ok(d.cookie('kk_a'));
  }
  const statuses = await flood.stop();
  assert.ok(statuses.filter((s) => s === 429).length >= 20, 'genel şerit gerçekten doldu');
  assert.ok(statuses.every((s) => s === 401 || s === 429));
});

// ── Belirlenimci testler: sahte doğrulayıcı (yük altında zamana bağlı değil) ──
const OWNER2 = 'ikinci-yonetici-parolasi-1';
let fk;
let fake;
before(async () => {
  fake = fakeVerifier({ correct: [ADMIN_PASS, OWNER2] });
  fk = await startApp({ admin: true, overrides: { passwordVerifier: fake } });
  await createAdmin(fk.db, { username: 'ikinci', password: OWNER2, now: fk.clock.t });
});
after(async () => {
  fake.release();
  await fk.close();
});

const fkLogin = (client, { username = ADMIN_USER, password = ADMIN_PASS, csrf, headers } = {}) =>
  client.post('/yonetim/giris', { _csrf: csrf, username, password }, headers ? { headers } : undefined);
async function fkDevice(ip, username = ADMIN_USER, password = ADMIN_PASS) {
  const c = fk.client({ ip });
  const { res } = await adminLogin(fk, c, { username, password });
  assert.equal(res.status, 303);
  return c.cookie('kk_dev');
}
const laneRows = (action) => fk.db.prepare("SELECT detail_json FROM audit_log WHERE action = ? ORDER BY id").all(action).map((r) => JSON.parse(r.detail_json));
const idle = () => assert.deepEqual(loginState(), { queues: 0, gateWaiting: 0, gateActive: 0, publicInflight: 0 });

test('N1: 300 eşzamanlı rastgele kullanıcı adlı giriş → en çok 8 uçuşta, kalanı anında 429 + Retry-After; sonra her şey sıfırlanır', async () => {
  const fl = fk.client({ ip: '203.0.113.9' });
  const t = await tokens(fl, '/yonetim/giris');
  fake.holdPublic = true;
  const before = fake.invocations();
  const results = [];
  // 300 istek, 25'erli dalgalar hâlinde (tek süreçte bağlantı kuyruğu taşmasın); hepsi sunucuda aynı anda uçuşta
  const all = [];
  for (let n = 0; n < 300; n++) {
    all.push(
      fkLogin(fl, { csrf: t.csrf, username: `rastgele${n}-${Math.random().toString(36).slice(2, 8)}`, password: 'yanlis', headers: { 'x-forwarded-for': `2001:db8:${n >> 8}:${n & 255}::1` } }).then((r) => results.push(r)),
    );
    if (n % 25 === 24) await sleep(10);
  }
  await until(() => results.length >= 300 - PUBLIC_MAX_INFLIGHT);
  const refused = results.filter((r) => r.status === 429);
  assert.equal(refused.length, 300 - PUBLIC_MAX_INFLIGHT, 'tavanı aşanlar doğrulayıcı serbest bırakılmadan anında yanıtlandı');
  assert.ok(refused.every((r) => Number(r.headers.get('retry-after')) === 5));
  assert.equal(loginState().publicInflight, PUBLIC_MAX_INFLIGHT);
  assert.ok(loginState().queues <= PUBLIC_MAX_INFLIGHT);
  assert.ok(fake.invocations() - before <= PUBLIC_MAX_INFLIGHT, 'doğrulayıcı çağrısı kabul edilenden fazla değil');
  assert.equal(fake.maxPublic, 1, 'herkese açık şerit en çok 1 slot');
  fake.release();
  await Promise.all(all);
  assert.equal(results.filter((r) => r.status === 401).length, PUBLIC_MAX_INFLIGHT);
  idle();
  const clean = fk.client({ ip: '198.51.100.201' });
  assert.equal((await adminLogin(fk, clean)).res.status, 303, 'sel bitince çerezsiz doğru giriş hemen başarılı');
});

test('N1: kuyrukta bekleyen istemci koparsa doğrulayıcıya hiç girmeden kuyruktan çıkar', async () => {
  const c = fk.client({ ip: '203.0.113.20' });
  const t = await tokens(c, '/yonetim/giris');
  fake.holdPublic = true;
  const before = fake.invocations();
  const first = fkLogin(c, { csrf: t.csrf, password: 'a-yanlis', headers: { 'x-forwarded-for': '2001:db8:aa::1' } });
  await until(() => fake.invocations() === before + 1);
  const controllers = [0, 1, 2].map(() => new AbortController());
  const queued = controllers.map((ac, i) =>
    c.request('POST', '/yonetim/giris', { form: { _csrf: t.csrf, username: ADMIN_USER, password: `kuyruk-${i}` }, headers: { 'x-forwarded-for': `2001:db8:ab:${i}::1` }, signal: ac.signal }).catch(() => null),
  );
  await until(() => loginState().publicInflight === 4);
  controllers.forEach((ac) => ac.abort());
  await until(() => loginState().publicInflight === 1, { ms: 3000 });
  assert.equal(loginState().queues, 1, 'koparılanlar sırasını beklemeden çıkarıldı');
  fake.release();
  await first;
  await Promise.all(queued);
  assert.equal(fake.invocations(), before + 1, 'yalnızca ilk iş doğrulandı');
  idle();
});

test('N1: kapıda (genel doğrulama sırasında) bekleyen istemci koparsa kapı kuyruğundan çıkar', async () => {
  const c = fk.client({ ip: '203.0.113.21' });
  const t = await tokens(c, '/yonetim/giris');
  fake.holdPublic = true;
  const before = fake.invocations();
  const a = fkLogin(c, { csrf: t.csrf, username: 'ikinci', password: 'x1', headers: { 'x-forwarded-for': '2001:db8:ac::1' } });
  await until(() => fake.invocations() === before + 1);
  const ac = new AbortController();
  const b = c.request('POST', '/yonetim/giris', { form: { _csrf: t.csrf, username: ADMIN_USER, password: 'x2' }, headers: { 'x-forwarded-for': '2001:db8:ad::1' }, signal: ac.signal }).catch(() => null);
  await until(() => loginState().gateWaiting === 1);
  ac.abort();
  await until(() => loginState().gateWaiting === 0, { ms: 3000 });
  fake.release();
  await a;
  await b;
  assert.equal(fake.invocations(), before + 1);
  idle();
});

test('N1: 8 sn\'den fazla bekleyen iş doğrulanmadan 429 + Retry-After alır (enjekte saat)', async () => {
  const c = fk.client({ ip: '203.0.113.22' });
  const t = await tokens(c, '/yonetim/giris');
  fake.holdPublic = true;
  const before = fake.invocations();
  const a = fkLogin(c, { csrf: t.csrf, password: 'a-yanlis', headers: { 'x-forwarded-for': '2001:db8:ae::1' } });
  await until(() => fake.invocations() === before + 1);
  const b = fkLogin(c, { csrf: t.csrf, password: 'b-yanlis', headers: { 'x-forwarded-for': '2001:db8:af::1' } }); // aynı hesap kuyruğunda
  const g = fkLogin(c, { csrf: t.csrf, username: 'ikinci', password: 'g-yanlis', headers: { 'x-forwarded-for': '2001:db8:b0::1' } }); // kapıda bekler
  await until(() => loginState().publicInflight === 3 && loginState().gateWaiting === 1);
  fk.advance(9000);
  fake.release();
  const [ra, rb, rg] = await Promise.all([a, b, g]);
  assert.equal(ra.status, 401);
  assert.equal(rb.status, 429);
  assert.equal(rg.status, 429);
  assert.equal(rb.headers.get('retry-after'), '5');
  assert.equal(fake.invocations(), before + 1, 'bayat işler doğrulanmadı');
  idle();
});

test('N1: global CPU sınırı: ölçülen en yüksek eşzamanlılık ≤ 2 (herkese açık ≤ 1); cihaz şeridi dolu genel şeritten etkilenmez', async () => {
  assert.equal(MAX_VERIFY, 2);
  const cookie = await fkDevice('198.51.100.150');
  fake.holdPublic = true;
  fake.max = 0;
  fake.maxPublic = 0;
  const c = fk.client({ ip: '203.0.113.30' });
  const t = await tokens(c, '/yonetim/giris');
  const pubs = Array.from({ length: 6 }, (_, i) =>
    fkLogin(c, { csrf: t.csrf, username: i % 2 ? 'ikinci' : ADMIN_USER, password: `g${i}`, headers: { 'x-forwarded-for': `2001:db8:c${i}::1` } }),
  );
  await until(() => loginState().publicInflight >= 3);
  const d = fk.client({ ip: '198.51.100.151' });
  d.setCookie('kk_dev', cookie);
  const res = await adminLogin(fk, d);
  assert.equal(res.res.status, 303, 'cihaz şeridi genel şerit tutulurken de ilerledi');
  assert.ok(fake.max <= 2 && fake.maxPublic <= 1, `max=${fake.max} public=${fake.maxPublic}`);
  // cihaz çerezsiz aynı doğru parola şu an genel şeritte: tavan dolmadıysa kuyruğa girer, doluysa 429; asla 401 değil
  fake.release();
  await Promise.all(pubs);
  assert.ok(fake.max <= 2 && fake.maxPublic <= 1);
  idle();
});

test('N1: tavan dolu iken çerezsiz doğru parola anında 429, geçerli cihaz çerezli aynısı 303', async () => {
  const cookie = await fkDevice('198.51.100.160');
  fake.holdPublic = true;
  const c = fk.client({ ip: '203.0.113.31' });
  const t = await tokens(c, '/yonetim/giris');
  const flood = Array.from({ length: PUBLIC_MAX_INFLIGHT }, (_, i) =>
    fkLogin(c, { csrf: t.csrf, username: `dolgu${i}`, password: 'x', headers: { 'x-forwarded-for': `2001:db8:d${i}::1` } }),
  );
  await until(() => loginState().publicInflight === PUBLIC_MAX_INFLIGHT);
  const clean = fk.client({ ip: '198.51.100.161' });
  const refused = (await adminLogin(fk, clean)).res;
  assert.equal(refused.status, 429);
  assert.equal(refused.headers.get('retry-after'), '5');
  const forged = fk.client({ ip: '198.51.100.162' });
  forged.setCookie('kk_dev', `${cookie.split('.')[0]}.${'A'.repeat(43)}`);
  assert.equal((await adminLogin(fk, forged)).res.status, 429, 'sahte çerez = çerezsiz');
  const dev = fk.client({ ip: '198.51.100.163' });
  dev.setCookie('kk_dev', cookie);
  assert.equal((await adminLogin(fk, dev)).res.status, 303);
  fake.release();
  await Promise.all(flood);
  idle();
});

test('cihaz şeridi: sahte, başka yöneticiye ait ve parola değişiminden önceki çerez herkese açık şeride düşer', async () => {
  const mine = await fkDevice('198.51.100.170');
  const other = await fkDevice('198.51.100.171', 'ikinci', OWNER2);
  const attempt = (cookie, username = ADMIN_USER) =>
    attemptLogin(fk.db, { username, password: 'kesin-yanlis', ipHash: `lane-${Math.random()}`, secret: fk.config.secret, now: () => fk.clock.t, deviceCookie: cookie, verifier: fake });
  assert.equal((await attempt(mine)).lane, 'device');
  const [id, sig] = mine.split('.');
  const flipped = `${id}.${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`;
  for (const [name, cookie] of [['bozulmuş imza', flipped], ['çöp', 'x.y'], ['boş', ''], ['başka yöneticinin çerezi', other], ['imzasız kimlik', id]]) {
    assert.equal((await attempt(cookie)).lane, 'public', name);
  }
  assert.equal((await attempt(mine, 'ikinci')).lane, 'public');
  assert.equal((await attempt(other, 'ikinci')).lane, 'device');
  await createAdmin(fk.db, { username: 'ikinci', password: 'ikinci-yeni-parola-2026', update: true, now: fk.clock.t });
  assert.equal((await attempt(other, 'ikinci')).lane, 'public', 'parola değişiminden önceki çerez geçersiz');
  fake.correct.add('ikinci-yeni-parola-2026');
});

test('cihaz şeridi: 5 yanlış parola yalnızca o cihazı kilitler, IP şeridini değil; tersi de geçerli', async () => {
  const dev = await fkDevice('198.51.100.180');
  const c = fk.client({ ip: '198.51.100.181' });
  c.setCookie('kk_dev', dev);
  for (let i = 0; i < 5; i++) assert.equal((await adminLogin(fk, c, { password: `cihaz-yanlis-${i}` })).res.status, 401);
  assert.equal((await adminLogin(fk, c)).res.status, 303, 'kilitli cihaz çerezsiz gibi işlenir: doğru parola herkese açık şeritten girer');
  assert.equal((await adminLogin(fk, fk.client({ ip: '198.51.100.181' }))).res.status, 303, 'IP şeridi kilitli değil');

  const dev2 = await fkDevice('198.51.100.182');
  const attacker = fk.client({ ip: '198.51.100.183' });
  for (let i = 0; i < 5; i++) assert.equal((await adminLogin(fk, attacker, { password: `ip-yanlis-${i}` })).res.status, 401);
  assert.equal((await adminLogin(fk, attacker)).res.status, 401, 'kilitli IP şeridi');
  const sameIpWithCookie = fk.client({ ip: '198.51.100.183' });
  sameIpWithCookie.setCookie('kk_dev', dev2);
  assert.equal((await adminLogin(fk, sameIpWithCookie)).res.status, 303, 'aynı IP\'den cihaz çerezli giriş kilitli değil');
  const rows = fk.db.prepare('SELECT ip_key_hash FROM admin_login_locks WHERE locked_until IS NOT NULL').all();
  assert.ok(rows.some((r) => r.ip_key_hash.startsWith('dev:')) && rows.some((r) => !r.ip_key_hash.startsWith('dev:')));
});

test('N2: çalıntı cihaz çerezi giriş yaptıramaz ve sahibini kilitleyemez; hırsız IP başına 5 + 5 denemeyle sınırlı', async () => {
  const cookie = await fkDevice('198.51.100.190');
  const thief = (suffix = '') => {
    const c = fk.client({ ip: '203.0.113.99' });
    c.setCookie('kk_dev', cookie);
    return c;
  };
  const verifyBefore = fake.verifyCalls.length;
  const lanes = [];
  const statuses = [];
  for (let i = 0; i < 10; i++) {
    const before = laneRows('login_fail').length;
    statuses.push((await adminLogin(fk, thief(), { password: `hirsiz-${i}` })).res.status);
    lanes.push(laneRows('login_fail')[before]?.lane);
  }
  assert.ok(statuses.every((s) => s === 401), statuses.join());
  assert.deepEqual(lanes, ['device', 'device', 'device', 'device', 'device', 'public', 'public', 'public', 'public', 'public']);
  const thiefVerifies = fake.verifyCalls.slice(verifyBefore).filter((c) => c.password.startsWith('hirsiz-')).length;
  assert.equal(thiefVerifies, 10, 'hırsızın doğrulanan deneme sayısı 5 (cihaz) + 5 (IP anahtarı)');
  // sahibi aynı çerezle, doğru parolayla, başka IP'den: cihaz çifti kilitli → herkese açık şerit, yine de 303
  const owner = fk.client({ ip: '198.51.100.191' });
  owner.setCookie('kk_dev', cookie);
  const before = laneRows('login_ok').length;
  assert.equal((await adminLogin(fk, owner)).res.status, 303);
  assert.equal(laneRows('login_ok')[before].lane, 'public');
  // hırsız doğru parolayı bilmeden hiçbir zaman girmez: kilitli IP'den doğru parola bile reddedilir
  const thiefWithPassword = await adminLogin(fk, thief());
  assert.ok([401, 429].includes(thiefWithPassword.res.status));
});

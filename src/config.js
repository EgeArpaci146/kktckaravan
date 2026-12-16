import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function fail(msg) {
  throw new Error(`Yapılandırma hatası: ${msg}`);
}

function parsePort(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 65535) fail('PORT 0-65535 arasında bir tam sayı olmalı.');
  return n;
}

function parseOrigin(v, production) {
  let u;
  try {
    u = new URL(v);
  } catch {
    fail('PUBLIC_ORIGIN geçerli bir adres olmalı (örn. https://alanadi.example).');
  }
  if (!['http:', 'https:'].includes(u.protocol) || u.pathname !== '/' || u.search || u.hash || u.username) {
    fail('PUBLIC_ORIGIN yalnızca şema ve ana makine içermeli (yol/sorgu yok).');
  }
  if (production && u.protocol !== 'https:') fail('Üretimde PUBLIC_ORIGIN https olmalı.');
  return { origin: u.origin, host: u.host };
}

function checkSecret(secret) {
  if (Buffer.byteLength(secret) < 32) fail('SESSION_SECRET en az 32 bayt olmalı.');
  if (new Set(secret).size < 8) fail('SESSION_SECRET çok zayıf (yeterince rastgele değil).');
}

export function loadSite(file = path.join(ROOT, 'config', 'site.json')) {
  const site = JSON.parse(fs.readFileSync(file, 'utf8'));
  const fees = site?.delivery?.fees_minor;
  if (!fees || typeof fees !== 'object') fail('config/site.json: delivery.fees_minor eksik.');
  for (const [town, fee] of Object.entries(fees)) {
    if (!Number.isSafeInteger(fee) || fee < 0) fail(`config/site.json: ${town} teslimat ücreti geçersiz.`);
  }
  const pickup = site.delivery.pickup_minor;
  if (!Number.isSafeInteger(pickup) || pickup < 0) fail('config/site.json: delivery.pickup_minor negatif olmayan bir tam sayı olmalı.');
  return site;
}

export function loadConfig(env = process.env, overrides = {}) {
  const production = env.NODE_ENV === 'production';
  const warnings = [];
  const port = parsePort(env.PORT || '4173');
  const host = env.HOST || '127.0.0.1';

  let publicOrigin = null;
  let publicHost = null;
  if (env.PUBLIC_ORIGIN) {
    ({ origin: publicOrigin, host: publicHost } = parseOrigin(env.PUBLIC_ORIGIN, production));
  } else if (production) {
    fail('Üretimde PUBLIC_ORIGIN zorunlu.');
  }

  let secret = env.SESSION_SECRET;
  if (secret) {
    checkSecret(secret);
  } else if (production) {
    fail('Üretimde SESSION_SECRET zorunlu (en az 32 bayt).');
  } else {
    secret = crypto.randomBytes(48).toString('base64url');
    warnings.push('SESSION_SECRET tanımlı değil: bu süreç için geçici rastgele sır üretildi (yeniden başlatınca oturumlar düşer).');
  }

  const allowedHosts = new Set();
  if (publicHost) allowedHosts.add(publicHost.toLowerCase());
  if (!production) {
    for (const h of ['localhost', '127.0.0.1', '[::1]']) allowedHosts.add(`${h}:${port}`);
  }

  const config = {
    production,
    port,
    host,
    publicOrigin,
    allowedHosts,
    secret,
    trustProxy: env.TRUST_PROXY === '1',
    dbPath: env.DB_PATH || path.join(ROOT, 'data', 'kktckaravan.db'),
    publicDir: path.join(ROOT, 'public'),
    site: loadSite(),
    warnings,
    now: () => Date.now(),
    logger: (entry) => process.stdout.write(`${JSON.stringify(entry)}\n`),
    cookies: {
      visitor: production ? '__Host-kk_v' : 'kk_v',
      admin: production ? '__Host-kk_a' : 'kk_a',
      device: production ? '__Host-kk_dev' : 'kk_dev',
    },
  };
  return Object.assign(config, overrides);
}

// Geliştirmede .env dosyasını (varsa) yükler; var olan ortam değişkenlerini ezmez.
export function loadDotEnv(file = path.join(ROOT, '.env')) {
  if (fs.existsSync(file)) process.loadEnvFile(file);
}

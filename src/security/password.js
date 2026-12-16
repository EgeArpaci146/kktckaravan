import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
export const SCRYPT = { N: 2 ** 15, r: 8, p: 3 };
const KEYLEN = 64;

function opts({ N, r, p }) {
  return { N, r, p, maxmem: 128 * N * r * 2 + 128 * r * p + 1024 * 1024 };
}

export async function hashPassword(password, params = SCRYPT) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password.normalize('NFKC'), salt, KEYLEN, opts(params));
  return `scrypt$${params.N}$${params.r}$${params.p}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [N, r, p] = parts.slice(1, 4).map(Number);
  if (![N, r, p].every(Number.isInteger) || N < 2 || N > 2 ** 20 || r < 1 || r > 32 || p < 1 || p > 16) return false;
  const salt = Buffer.from(parts[4], 'base64url');
  const expected = Buffer.from(parts[5], 'base64url');
  if (expected.length !== KEYLEN) return false;
  const key = await scrypt(String(password).normalize('NFKC'), salt, KEYLEN, opts({ N, r, p }));
  return crypto.timingSafeEqual(key, expected);
}

// Bilinmeyen kullanıcı için de aynı maliyet: sahte özetle doğrulama (zamanlama eşitleme).
let dummyHash = null;
export async function verifyDummy(password) {
  dummyHash ??= await hashPassword(crypto.randomBytes(16).toString('hex'));
  await verifyPassword(password, dummyHash);
  return false;
}

export function validateNewPassword(username, password) {
  if (typeof password !== 'string' || [...password].length < 12) return 'Parola en az 12 karakter olmalı.';
  if (password.toLowerCase() === String(username).toLowerCase()) return 'Parola kullanıcı adına eşit olamaz.';
  return null;
}

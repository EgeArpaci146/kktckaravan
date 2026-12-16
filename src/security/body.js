import { HttpError } from '../router.js';

export const MAX_BODY_BYTES = 16 * 1024;
export const MAX_FIELDS = 40;
const MAX_KEY_LEN = 64;
// \n \r \t dışındaki denetim karakterleri
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function decodeComponent(s) {
  try {
    return decodeURIComponent(s.replace(/\+/g, ' '));
  } catch {
    throw new HttpError(400);
  }
}

export function parseForm(buffer) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw new HttpError(400);
  }
  const out = Object.create(null);
  let count = 0;
  for (const pair of text.split('&')) {
    if (pair === '') continue;
    if (++count > MAX_FIELDS) throw new HttpError(400);
    const eq = pair.indexOf('=');
    const key = decodeComponent(eq === -1 ? pair : pair.slice(0, eq));
    const value = decodeComponent(eq === -1 ? '' : pair.slice(eq + 1));
    if (!key || key.length > MAX_KEY_LEN || CONTROL.test(key) || CONTROL.test(value)) throw new HttpError(400);
    if (key in out) throw new HttpError(400); // yinelenen anahtar: parametre kirliliği
    out[key] = value.normalize('NFC').trim();
  }
  return out;
}

export function readForm(req) {
  const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/x-www-form-urlencoded') throw new HttpError(415);
  const declared = req.headers['content-length'];
  if (declared !== undefined && (!/^\d+$/.test(declared) || Number(declared) > MAX_BODY_BYTES)) {
    throw new HttpError(413, { closeConnection: true });
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        chunks.length = 0;
        reject(new HttpError(413, { closeConnection: true }));
        req.removeAllListeners('data');
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(parseForm(Buffer.concat(chunks)));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
    // İstemci gövde bitmeden bağlantıyı keserse bekleyen istek askıda kalmasın
    req.on('close', () => {
      if (!req.complete) reject(new HttpError(400));
    });
  });
}

// Açılışta public/ taranır; URL → dosya haritası bellekte kurulur. İstek anında kullanıcı girdisiyle
// yol birleştirilmez: dizin aşımı yapısal olarak imkânsızdır.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

export function buildStaticMap(publicDir) {
  const map = new Map();
  function walk(dir, urlParts) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith('.') || !SEGMENT.test(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        walk(full, [...urlParts, e.name]);
      } else if (e.isFile()) {
        const type = MIME[path.extname(e.name).toLowerCase()];
        if (type) map.set(`/${[...urlParts, e.name].join('/')}`, { file: full, type });
      }
    }
  }
  walk(publicDir, []);
  return map;
}

// Bellek önbelleği: toplam bayt sınırlı, en az son kullanılan çıkarılır (LRU).
export function createBodyCache(maxBytes = 32 * 1024 * 1024) {
  const map = new Map(); // dosya → { etag, body }; Map ekleme sırası = kullanım sırası
  let total = 0;
  return {
    get(file, etag) {
      const hit = map.get(file);
      if (!hit || hit.etag !== etag) return null;
      map.delete(file);
      map.set(file, hit);
      return hit.body;
    },
    set(file, etag, body) {
      const old = map.get(file);
      if (old) {
        total -= old.body.length;
        map.delete(file);
      }
      if (body.length > maxBytes) return;
      map.set(file, { etag, body });
      total += body.length;
      while (total > maxBytes) {
        const [k, v] = map.entries().next().value;
        map.delete(k);
        total -= v.body.length;
      }
    },
    stats: () => ({ files: map.size, bytes: total }),
  };
}

// ── Sıkıştırma ──
// YALNIZCA public/ altından sunulan metin dosyaları sıkıştırılır. Sunucuda üretilen HTML sayfaları ASLA sıkıştırılmaz:
// CSRF belirteci taşır ve istek girdisini yansıtır; sıkıştırma boyutu BREACH türü bir yan kanal açardı. Görseller/yazı tipleri zaten sıkışıktır.
const COMPRESSIBLE = new Set(['.css', '.js', '.mjs', '.svg', '.json', '.webmanifest', '.txt', '.xml', '.html']);
const MIN_COMPRESS_BYTES = 1024;
const SUFFIX = { br: '-br', gzip: '-gz' };
const inflight = new Map(); // anahtar → Promise: aynı dosyanın eşzamanlı ilk istekleri tek sıkıştırmayı paylaşır
const warned = new Set();

export const isCompressible = (file) => COMPRESSIBLE.has(path.extname(file).toLowerCase());

// Accept-Encoding → 'br' | 'gzip' | null (kimlik). Bozuk başlık hata değil, kimliktir. q=0 reddeder; "*" kalanları kapsar.
export function pickEncoding(header) {
  if (typeof header !== 'string' || header.length === 0 || header.length > 512) return null;
  const q = new Map();
  for (const raw of header.split(',')) {
    const part = raw.trim();
    if (!part) continue;
    const m = /^([A-Za-z0-9*._-]+)\s*(?:;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)\s*)?$/i.exec(part);
    if (!m) return null; // bozuk
    q.set(m[1].toLowerCase(), m[2] === undefined ? 1 : Number(m[2]));
  }
  const weight = (name) => q.get(name) ?? q.get('*') ?? 0;
  const br = weight('br');
  const gz = weight('gzip');
  if (br > 0 && br >= gz) return 'br';
  if (gz > 0) return 'gzip';
  if (br > 0) return 'br';
  return null;
}

// zlib işlevleri çağrı anında aranır (hata yolu testlerde değiştirilebilsin); async API: olay döngüsü bloke olmaz
function compress(enc, body) {
  return new Promise((resolve, reject) => {
    const done = (err, out) => (err ? reject(err) : resolve(out));
    if (enc === 'br') {
      zlib.brotliCompress(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length } }, done);
    } else {
      zlib.gzip(body, { level: 6 }, done);
    }
  });
}

// ETag stat'tan (boyut + mtime) gelir; 304 dosya okumadan döner, gövde mtime+boyut anahtarıyla önbellekten gelir.
// opts: { acceptEncoding, ranged, compressedCache, onError }. Dönüş: { body, etag, encoding, vary } | { notModified, etag, encoding, vary }
export async function readStatic(entry, ifNoneMatch, cache, opts = {}) {
  const stat = await fs.promises.stat(entry.file);
  const baseTag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  const compressible = isCompressible(entry.file);
  // Range desteklenmez (tam gövde döner); aralıklı istek kimlik kodlamayla yanıtlanır
  let encoding = compressible && !opts.ranged && stat.size >= MIN_COMPRESS_BYTES ? pickEncoding(opts.acceptEncoding) : null;
  const tagFor = (enc) => (enc ? `${baseTag.slice(0, -1)}${SUFFIX[enc]}"` : baseTag);
  let etag = tagFor(encoding);
  const matches = typeof ifNoneMatch === 'string' && (ifNoneMatch.trim() === '*' || ifNoneMatch.split(',').some((t) => t.trim() === etag)); // RFC 9110: * her mevcut temsille eşleşir
  if (matches) return { notModified: true, etag, encoding, vary: compressible };

  let body = cache?.get(entry.file, baseTag);
  if (!body) {
    body = await fs.promises.readFile(entry.file);
    cache?.set(entry.file, baseTag, body);
  }
  if (encoding) {
    const key = `${entry.file}\0${encoding}`;
    let packed = opts.compressedCache?.get(key, baseTag);
    if (!packed) {
      try {
        const flightKey = `${key}\0${baseTag}`;
        let p = inflight.get(flightKey);
        if (!p) {
          p = compress(encoding, body).finally(() => inflight.delete(flightKey));
          inflight.set(flightKey, p);
        }
        packed = await p;
        opts.compressedCache?.set(key, baseTag, packed);
      } catch (err) {
        // Sıkıştırma hatası: bu istek kimlik olarak sunulur, bir kez günlüğe yazılır, 500 üretilmez
        if (!warned.has(entry.file)) {
          warned.add(entry.file);
          opts.onError?.(err);
        }
        encoding = null;
        etag = tagFor(null);
      }
    }
    if (encoding) return { body: packed, etag, encoding, vary: true };
  }
  return { body, etag, encoding: null, vary: compressible };
}

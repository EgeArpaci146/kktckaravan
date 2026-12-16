// Örnek kataloğu (seed/catalog.json) yükler. Var olan ürünlere dokunmaz (stok/fiyat düzenlemeleri korunur).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig, loadDotEnv, ROOT } from '../src/config.js';
import { iso, openDb, transaction } from '../src/db.js';
import { isSlug } from '../src/lib/validate.js';
import { invalidateNav } from '../src/services/catalog.js';

export function loadCatalog(file = path.join(ROOT, 'seed', 'catalog.json')) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// → { inserted, skipped }
export function seedCatalog(db, catalog, now = Date.now()) {
  for (const p of catalog.products) {
    if (!isSlug(p.slug)) throw new Error(`Geçersiz slug: ${JSON.stringify(p.slug)} (yalnızca a-z, 0-9 ve -; en çok 80 karakter)`);
  }
  const ts = iso(now);
  let inserted = 0;
  let skipped = 0;
  let imagesUpdated = 0;
  transaction(db, () => {
    const exists = db.prepare('SELECT images_json FROM products WHERE slug = ?');
    const setImages = db.prepare('UPDATE products SET images_json = ? WHERE slug = ?');
    const insert = db.prepare(
      `INSERT INTO products (kind, slug, name, summary, description, category, sku, price_minor, currency, stock, active,
         specs_json, images_json, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    );
    for (const p of catalog.products) {
      const row = exists.get(p.slug);
      if (row) {
        // Var olan ürüne dokunulmaz (stok/fiyat korunur); yalnızca görseller güncellenir.
        const images = JSON.stringify(p.images ?? []);
        if (row.images_json !== images) {
          setImages.run(images, p.slug);
          imagesUpdated += 1;
        }
        skipped += 1;
        continue;
      }
      insert.run(
        p.kind,
        p.slug,
        p.name,
        p.summary ?? '',
        p.description ?? '',
        p.category ?? '',
        p.sku ?? null,
        p.price_minor,
        p.currency,
        p.stock,
        p.active === false ? 0 : 1,
        JSON.stringify(p.specs ?? {}),
        JSON.stringify(p.images ?? []),
        ts,
        ts,
      );
      inserted += 1;
    }
  });
  invalidateNav(db);
  return { inserted, skipped, imagesUpdated };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadDotEnv();
  const config = loadConfig();
  const db = openDb(config.dbPath);
  const { inserted, skipped, imagesUpdated } = seedCatalog(db, loadCatalog());
  console.log(`Katalog yüklendi: ${inserted} yeni ürün, ${skipped} zaten vardı (${imagesUpdated} görseli güncellendi). (${config.dbPath})`);
  db.close();
}

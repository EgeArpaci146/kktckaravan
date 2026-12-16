import { isSlug, pick } from '../lib/validate.js';

export const PART_CATEGORIES = [
  { slug: 'su-ve-tesisat', name: 'Su ve tesisat' },
  { slug: 'gaz', name: 'Gaz' },
  { slug: 'elektrik', name: 'Elektrik' },
  { slug: 'tente-ve-dis-donanim', name: 'Tente ve dış donanım' },
  { slug: 'ceki-ve-sasi', name: 'Çeki ve şasi' },
  { slug: 'havalandirma-ve-iklim', name: 'Havalandırma ve iklim' },
];

// Kategori sırası PART_CATEGORIES'ten gelir (sabit slug'lar; kullanıcı girdisi değil). Bilinmeyen kategori sona düşer.
const CATEGORY_ORDER_SQL = `CASE category ${PART_CATEGORIES.map((c, i) => `WHEN '${c.slug}' THEN ${i}`).join(' ')} ELSE ${PART_CATEGORIES.length} END`;

export const BED_FILTERS = [2, 4, 6];

export const CARAVAN_SORTS = {
  'fiyat-artan': 'price_minor ASC, id ASC',
  'fiyat-azalan': 'price_minor DESC, id ASC',
  yeni: 'created_at DESC, id DESC',
};

export const CARAVAN_SPEC_LABELS = {
  yatak: 'Yatak sayısı',
  uzunluk_m: 'Uzunluk (m)',
  genislik_m: 'Genişlik (m)',
  yil: 'Model yılı',
  bos_agirlik_kg: 'Boş ağırlık (kg)',
};

export const PAGE_SIZE = 24;
const COLS = 'id, kind, slug, name, summary, description, category, sku, price_minor, currency, stock, active, specs_json, images_json, rev, updated_at';

function safeJson(text, fallback) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

// Yalnızca kendi görsel klasörümüzdeki kk-<ad>-<genişlik>.webp dosyaları; başka her şey elenir, çizilmez.
export const IMG_SRC = /^\/assets\/img\/kk-[a-z0-9-]+-\d+\.webp$/;
export const IMG_WIDTHS = [480, 960, 1440, 1920, 2400];
const posInt = (n) => Number.isInteger(n) && n > 0 && n <= 10000;

function cleanImages(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const i of list) {
    if (!i || typeof i.src !== 'string' || !IMG_SRC.test(i.src)) continue;
    if (!posInt(i.width) || !posInt(i.height)) continue;
    let widths = [];
    if (i.widths !== undefined) {
      if (!Array.isArray(i.widths) || i.widths.length > IMG_WIDTHS.length || !i.widths.every((w) => IMG_WIDTHS.includes(w))) continue;
      widths = [...new Set(i.widths)].sort((a, b) => a - b);
    }
    out.push({ src: i.src, alt: typeof i.alt === 'string' ? i.alt.slice(0, 200) : '', width: i.width, height: i.height, widths });
  }
  return out;
}

export function hydrate(row) {
  if (!row) return null;
  const specs = safeJson(row.specs_json, {});
  return {
    ...row,
    specs: specs && typeof specs === 'object' && !Array.isArray(specs) ? specs : {},
    images: cleanImages(safeJson(row.images_json, [])),
  };
}

export function categoryName(slug) {
  return PART_CATEGORIES.find((c) => c.slug === slug)?.name ?? '';
}

export function stockLabel(stock) {
  if (stock <= 0) return 'Stokta yok';
  if (stock <= 3) return `Son ${stock} adet`;
  return 'Stokta var';
}

// Menü, ekmek kırıntısı ve kategori kenar çubuğu için yayındaki ürün sayıları (bellekte önbellekli).
// Şekil: { caravanCount, partCount, categories: [{ slug, name, count }], caravans: [{ slug, name, yatak, price_minor, currency }] }
// (boş kategoriler yok, PART_CATEGORIES sırası; karavanlar fiyata göre artan, yan menü için).
const navCache = new WeakMap();
export function getNav(db) {
  const hit = navCache.get(db);
  if (hit) return hit;
  const rows = db.prepare("SELECT kind, category, COUNT(*) AS n FROM products WHERE active = 1 GROUP BY kind, category").all();
  const nav = {
    caravanCount: rows.filter((r) => r.kind === 'caravan').reduce((s, r) => s + r.n, 0),
    partCount: rows.filter((r) => r.kind === 'part').reduce((s, r) => s + r.n, 0),
    caravans: db
      .prepare("SELECT slug, name, json_extract(specs_json, '$.yatak') AS yatak, price_minor, currency FROM products WHERE kind = 'caravan' AND active = 1 ORDER BY price_minor ASC, id ASC")
      .all()
      .map((r) => ({ slug: r.slug, name: r.name, yatak: Number.isInteger(r.yatak) ? r.yatak : null, price_minor: r.price_minor, currency: r.currency })),
    categories: PART_CATEGORIES.map((c) => ({ slug: c.slug, name: c.name, count: rows.find((r) => r.kind === 'part' && r.category === c.slug)?.n ?? 0 })).filter((c) => c.count > 0),
  };
  navCache.set(db, nav);
  return nav;
}

// Yayın durumunu değiştiren her yazmadan sonra çağrılır (yönetim ürün güncellemesi, seed).
export const invalidateNav = (db) => navCache.delete(db);

export function listCaravans(db, { yatak, siralama } = {}) {
  let where = "kind = 'caravan' AND active = 1";
  const params = [];
  if (BED_FILTERS.includes(yatak)) {
    where += " AND json_extract(specs_json, '$.yatak') = ?";
    params.push(yatak);
  }
  const order = pick(CARAVAN_SORTS, siralama, CARAVAN_SORTS.yeni);
  return db.prepare(`SELECT ${COLS} FROM products WHERE ${where} ORDER BY ${order}`).all(...params).map(hydrate);
}

export function likePattern(q) {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export function listParts(db, { kategori, q, sayfa } = {}) {
  let where = "kind = 'part' AND active = 1";
  const params = [];
  if (kategori && PART_CATEGORIES.some((c) => c.slug === kategori)) {
    where += ' AND category = ?';
    params.push(kategori);
  }
  const query = typeof q === 'string' ? q.trim().slice(0, 60) : '';
  if (query) {
    where += " AND (name LIKE ? ESCAPE '\\' OR summary LIKE ? ESCAPE '\\' OR sku LIKE ? ESCAPE '\\')";
    const p = likePattern(query);
    params.push(p, p, p);
  }
  const total = db.prepare(`SELECT COUNT(*) AS n FROM products WHERE ${where}`).get(...params).n;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(Number.isInteger(sayfa) ? sayfa : 1, 1), pages);
  const items = db
    .prepare(`SELECT ${COLS} FROM products WHERE ${where} ORDER BY ${CATEGORY_ORDER_SQL}, CASE WHEN stock > 0 THEN 0 ELSE 1 END, name, id LIMIT ? OFFSET ?`)
    .all(...params, PAGE_SIZE, (page - 1) * PAGE_SIZE)
    .map(hydrate);
  return { items, total, page, pages, query };
}

// Ana sayfa parça blokları: PART_CATEGORIES sırasında, yayında en az 3 parçası olan ilk iki kategori; her biri en çok 4 parça.
export function homePartGroups(db, { groups = 2, perGroup = 4, minParts = 3 } = {}) {
  const counts = getNav(db).categories;
  return counts
    .filter((c) => c.count >= minParts)
    .slice(0, groups)
    .map((c) => ({
      slug: c.slug,
      name: c.name,
      items: db.prepare(`SELECT ${COLS} FROM products WHERE kind = 'part' AND active = 1 AND category = ? ORDER BY id LIMIT ?`).all(c.slug, perGroup).map(hydrate),
    }));
}

export function featuredParts(db, limit = 8) {
  return db
    .prepare(`SELECT ${COLS} FROM products WHERE kind = 'part' AND active = 1 ORDER BY id LIMIT ?`)
    .all(limit)
    .map(hydrate);
}

export function getBySlug(db, kind, slug) {
  if (!isSlug(slug)) return null;
  return hydrate(db.prepare(`SELECT ${COLS} FROM products WHERE kind = ? AND slug = ? AND active = 1`).get(kind, slug));
}

export function getById(db, id) {
  return hydrate(db.prepare(`SELECT ${COLS} FROM products WHERE id = ?`).get(id));
}

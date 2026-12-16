import { html, raw } from '../lib/html.js';
import { layout } from './layout.js';
import { nb, categoryCard, content, helpCard, hiddenFields, layoutShell, money, pageBand, picture, qtyStepper, stockBadge } from './components.js';
import { categoryName } from '../services/catalog.js';

const bandPhoto = raw(
  '<img data-slot="parca-pencere" src="/assets/img/kk-parca-pencere-960.webp" srcset="/assets/img/kk-parca-pencere-480.webp 480w, /assets/img/kk-parca-pencere-960.webp 960w, /assets/img/kk-parca-pencere-1440.webp 1440w" sizes="(max-width: 1023px) 420px, 384px" width="960" height="640" alt="Römork arkasında destek ayağı, basamak ve stop lambası yakından" fetchpriority="high" decoding="async" data-source="stand-in" data-subject="parca-pencere">',
);

function pageHref(query, kategori, n) {
  const p = new URLSearchParams();
  if (kategori) p.set('kategori', kategori);
  if (query) p.set('q', query);
  if (n > 1) p.set('sayfa', String(n));
  const s = p.toString();
  return `/parcalar${s ? `?${s}` : ''}`;
}

function row(ctx, p) {
  const inStock = p.stock > 0;
  return html`<li class="prow">
<div class="prow__main">
${p.images[0] ? html`<a class="prow__photo" href="/parcalar/${p.slug}" tabindex="-1" aria-hidden="true">${picture(p.images[0], { sizes: '(min-width: 900px) 25vw, 100vw' })}</a>` : ''}
<a class="prow__name" href="/parcalar/${p.slug}">${nb(p.name)}</a>
${p.sku ? html`<span class="prow__meta">Ürün kodu ${p.sku}</span>` : ''}
${p.summary ? html`<p class="prow__summary">${nb(p.summary)}</p>` : ''}
</div>
<div class="prow__stock">${stockBadge(p.stock)}</div>
${money(ctx, p.price_minor, p.currency, 'prow__price')}
<div class="prow__buy">${
    inStock
      ? html`<form method="post" action="/sepet/ekle" data-add>${hiddenFields(ctx)}<input type="hidden" name="product_id" value="${p.id}">${qtyStepper({ id: `qa${p.id}`, value: 1, max: Math.min(20, p.stock), label: `Adet: ${nb(p.name)}` })}<button class="btn btn--primary" type="submit" aria-label="Sepete ekle: ${nb(p.name)}">Sepete ekle</button></form><p class="addmsg" role="presentation"></p>`
      : ''
  }</div>
</li>`;
}

// data: { result: { items, total, page, pages, query }, kategori }
export function render(ctx, { result, kategori }) {
  const { items, total, page, pages, query } = result;
  const nav = ctx.nav ?? { partCount: total, categories: [] };
  const catName = kategori ? categoryName(kategori) : '';
  // Sayfadaki parçalar kategoriye göre gruplanır (sıra listParts'tan gelir: kategori, id).
  const groups = [];
  for (const p of items) {
    let g = groups.find((x) => x.slug === p.category);
    if (!g) groups.push((g = { slug: p.category, items: [] }));
    g.items.push(p);
  }
  const chips = [
    `${nav.partCount} parça`,
    ...nav.categories.map((c) => ({ label: nb(c.name), href: `/parcalar?kategori=${c.slug}`, current: c.slug === kategori })),
  ];
  const main = html`<div class="filterbar">
<div class="filterbar__row">
<form method="get" action="/parcalar" role="search" aria-label="Parça arama">
<div class="field"><label for="f-q">Parça ara</label><input type="search" id="f-q" name="q" value="${query}" maxlength="60" autocomplete="off" placeholder="Örnek: regülatör"></div>
${kategori ? html`<input type="hidden" name="kategori" value="${kategori}">` : ''}
<button class="btn btn--secondary" type="submit">Ara</button>
</form>
</div>
<div class="result-line" role="status"><p>${total} parça</p></div>
</div>
${
  items.length
    ? html`${groups.map(
        (g) => html`<div class="plgroup"><h2>${categoryName(g.slug) || 'Diğer'} <small>${g.items.length} parça</small></h2>
<ul class="prows">${g.items.map((p) => row(ctx, p))}</ul></div>`,
      )}`
    : html`<div class="empty" data-variant="empty-result"><h2 id="empty-h">${query ? html`“${query}” için parça bulunamadı` : 'Parça bulunamadı'}</h2><p>Yazımı kontrol edin ya da kategorilerden birini seçin.</p><a class="btn btn--secondary" href="/parcalar">Filtreyi kaldır</a></div>`
}
${
  pages > 1
    ? html`<nav class="pager" aria-label="Sayfalar, Sayfa ${page} / ${pages}">${page > 1 ? html`<a href="${pageHref(query, kategori, page - 1)}" rel="prev">Önceki</a>` : ''}${Array.from({ length: pages }, (_, i) => i + 1).map((n) => (n === page ? html`<span aria-current="page">${n}</span>` : html`<a href="${pageHref(query, kategori, n)}">${n}</a>`))}${page < pages ? html`<a href="${pageHref(query, kategori, page + 1)}" rel="next">Sonraki</a>` : ''}</nav>`
    : ''
}`;
  return layout(ctx, {
    title: (catName || 'Parçalar') + (query ? `: “${query}” araması` : '') + (page > 1 ? `, sayfa ${page}` : ''),
    description: 'Karavan parçaları: su ve tesisat, gaz, elektrik, tente, çeki ve havalandırma.',
    flashInBody: true,
    body: html`
${pageBand({
  crumbs: catName ? [{ label: 'Parçalar', href: '/parcalar' }, { label: catName }] : [{ label: 'Parçalar' }],
  title: catName || 'Parçalar',
  lead: 'Sepete ekleyin, havale, kapıda ödeme ya da mağazada ödemeyle sipariş edin.',
  chips,
  photo: bandPhoto,
  cls: 'band--list',
})}
${content(ctx, layoutShell(main, html`${categoryCard(ctx, kategori)}${helpCard(ctx)}`))}`,
  });
}

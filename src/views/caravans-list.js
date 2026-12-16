import { html, raw } from '../lib/html.js';
import { layout } from './layout.js';
import { nb, bedCard, caravanHelpCard, content, layoutShell, money, pageBand, picture } from './components.js';

const SORT_OPTIONS = [
  ['yeni', 'En yeni'],
  ['fiyat-artan', 'Fiyat, düşükten yükseğe'],
  ['fiyat-azalan', 'Fiyat, yüksekten düşüğe'],
];

// Sabit sayfa fotoğrafı (taslaktaki band fotoğrafı).
const bandPhoto = raw(
  '<img data-slot="karavan-saha" src="/assets/img/kk-karavan-saha-4x3-960.webp" srcset="/assets/img/kk-karavan-saha-4x3-480.webp 480w, /assets/img/kk-karavan-saha-4x3-960.webp 960w, /assets/img/kk-karavan-saha-4x3-1440.webp 1440w, /assets/img/kk-karavan-saha-4x3-1920.webp 1920w" sizes="(max-width: 1023px) 420px, 384px" width="960" height="720" alt="Deniz kıyısındaki çimde kapısı açık beyaz çekme karavan" fetchpriority="high" decoding="async" data-source="stand-in" data-subject="karavan-saha">',
);

function specList(c) {
  const s = c.specs;
  const num = (n) => String(n).replace('.', ',');
  const rows = [];
  if (s.yatak) rows.push(['Yatak', String(s.yatak)]);
  if (s.uzunluk_m) rows.push(['Uzunluk', `${num(s.uzunluk_m)}\u00A0m`]);
  if (s.yil) rows.push(['Yıl', String(s.yil)]);
  return rows.length ? html`<dl class="crow__facts">${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>` : '';
}

// data: { caravans, yatak, siralama, bedFilters }
export function render(ctx, { caravans, yatak, siralama, bedFilters }) {
  const total = ctx.nav?.caravanCount ?? caravans.length;
  const sortValue = SORT_OPTIONS.some(([v]) => v === siralama) ? siralama : 'yeni';
  const chips = [
    `${total} karavan`,
    ...bedFilters.map((n) => ({ label: `${n} yataklı`, href: `/karavanlar?yatak=${n}`, current: n === yatak })),
  ];
  const main = html`<div class="filterbar">
<div class="filterbar__row">
<form method="get" action="/karavanlar" aria-label="Karavan sıralama">
${yatak ? html`<input type="hidden" name="yatak" value="${yatak}">` : ''}
<div class="field field--sort"><label for="f-siralama">Sıralama</label>
<select id="f-siralama" name="siralama">${SORT_OPTIONS.map(([v, l]) => html`<option value="${v}"${v === sortValue ? raw(' selected') : ''}>${l}</option>`)}</select></div>
<button class="btn btn--secondary" type="submit">Sırala</button>
</form>
</div>
<div class="result-line" role="status"><p>${caravans.length} karavan${yatak ? html`, ${yatak} yataklı` : ''}</p></div>
</div>
${
  caravans.length
    ? html`<ul class="crows">${caravans.map(
        (c) => html`<li class="crow">
<a class="crow__media m-zoom" href="/karavanlar/${c.slug}" tabindex="-1" aria-hidden="true">${picture(c.images[0], { sizes: '(max-width: 639px) 100vw, 240px', subject: c.slug })}</a>
<div class="crow__body">
<h2 class="crow__name"><a href="/karavanlar/${c.slug}">${nb(c.name)}</a></h2>
${specList(c)}
${c.summary ? html`<p>${nb(c.summary)}</p>` : ''}
</div>
<div class="crow__side">${money(ctx, c.price_minor, c.currency, 'crow__price')}<a class="btn btn--secondary" href="/karavanlar/${c.slug}">Bu karavanı incele<span class="sr-only">: ${nb(c.name)}</span></a></div>
</li>`,
      )}</ul>`
    : html`<div class="empty" data-variant="empty-result"><h2 id="empty-h">Bu filtreyle karavan yok</h2><p>Yatak sayısını değiştirin ya da filtreyi kaldırın.</p><a class="btn btn--secondary" href="/karavanlar">Filtreyi kaldır</a></div>`
}`;
  return layout(ctx, {
    title: 'Karavanlar',
    description: 'Çekme karavanlar: 2, 4 ve 6 yataklı seçenekler.',
    flashInBody: true,
    body: html`
${pageBand({
  crumbs: [{ label: 'Karavanlar' }],
  title: 'Karavanlar',
  lead: 'Fiyatlar sterlin. Karavanı yerinde görebilir, talep bırakırsanız mağaza sizi arar.',
  chips,
  photo: bandPhoto,
  cls: 'band--list',
})}
${content(ctx, layoutShell(main, html`${bedCard(ctx, bedFilters, yatak)}${caravanHelpCard()}`))}`,
  });
}

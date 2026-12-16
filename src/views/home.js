import { html, raw } from '../lib/html.js';
import { layout } from './layout.js';
import { nb, ARROW, money, payLabel, pickupFee, picture, caravanFacts } from './components.js';
import { PAYMENT_LABELS } from '../services/orders.js';

const CARAVAN_SIZES = '(max-width: 639px) 124px, (max-width: 1023px) 33vw, 384px';

// Sabit sayfa fotoğrafı (kit/img): yol sabittir, istekten gelen değer yok.
const heroPhoto = raw(
  '<picture class="hero__bg" id="hero-bg" data-phone-fill data-slot="hero"><source media="(max-width: 639px)" srcset="/assets/img/kk-hero-780x975.webp" sizes="100vw"><img data-slot="hero" src="/assets/img/kk-hero-960.webp" srcset="/assets/img/kk-hero-960.webp 960w, /assets/img/kk-hero-1440.webp 1440w, /assets/img/kk-hero-1920.webp 1920w, /assets/img/kk-hero-2400.webp 2400w" sizes="(max-width: 1023px) 160vw, 100vw" width="1440" height="960" alt="Göl kıyısında, yeşil çimde duran beyaz çekme karavan; tentesi açık, arkada ormanlı tepeler" fetchpriority="high" decoding="async" data-source="stand-in" data-subject="hero"></picture>',
);
const visitPhoto = raw(
  '<figure class="pl-photo pl-photo--end span-6" id="visit-photo" data-moment="picture-develops"><img data-slot="ziyaret" src="/assets/img/kk-ziyaret-4x3-960.webp" srcset="/assets/img/kk-ziyaret-4x3-480.webp 480w, /assets/img/kk-ziyaret-4x3-960.webp 960w, /assets/img/kk-ziyaret-4x3-1440.webp 1440w, /assets/img/kk-ziyaret-4x3-1920.webp 1920w" sizes="(max-width: 639px) 342px, (max-width: 1023px) 100vw, 588px" width="1440" height="1080" alt="Çimde yan yana park etmiş çekme karavanlar" loading="lazy" decoding="async" data-source="stand-in" data-subject="ziyaret"></figure>',
);
const partTall = raw(
  '<figure class="pl-photo pt-tall"><img data-slot="parca-pencere" src="/assets/img/kk-parca-pencere-4x5-960.webp" srcset="/assets/img/kk-parca-pencere-4x5-480.webp 480w, /assets/img/kk-parca-pencere-4x5-960.webp 960w, /assets/img/kk-parca-pencere-4x5-1280.webp 1280w" sizes="(max-width: 639px) 342px, (max-width: 1023px) 100vw, 384px" width="1280" height="1600" alt="Römork arkasında destek ayağı, basamak ve stop lambası yakından" loading="lazy" decoding="async" data-source="stand-in" data-subject="parca-pencere"></figure>',
);
const partSmall = raw(
  '<figure class="pl-photo pt-small"><img data-slot="parca-ocak" src="/assets/img/kk-parca-ocak-1x1-960.webp" srcset="/assets/img/kk-parca-ocak-1x1-480.webp 480w, /assets/img/kk-parca-ocak-1x1-960.webp 960w, /assets/img/kk-parca-ocak-1x1-1440.webp 1440w" sizes="(max-width: 639px) 165px, 180px" width="1440" height="1440" alt="Karavan ocağı kibritle yakılıyor" loading="lazy" decoding="async" data-source="stand-in" data-subject="parca-ocak"></figure>',
);
const adaPhotos = raw(
  '<figure class="pl-photo span-5" id="ada-1"><img data-slot="ada-ic" src="/assets/img/kk-ic-yatak-4x5-960.webp" srcset="/assets/img/kk-ic-yatak-4x5-480.webp 480w, /assets/img/kk-ic-yatak-4x5-960.webp 960w, /assets/img/kk-ic-yatak-4x5-1280.webp 1280w" sizes="(max-width: 639px) 342px, (max-width: 1023px) 58vw, 486px" width="1280" height="1600" alt="Karavan içinde pencere önünde yatak ve açık renk perdeler" loading="lazy" decoding="async" data-source="stand-in" data-subject="ic-yatak"></figure><div class="ada-stack span-4"><figure class="pl-photo" id="ada-2"><img data-slot="ada-veranda" src="/assets/img/kk-ada-veranda-1x1-960.webp" srcset="/assets/img/kk-ada-veranda-1x1-480.webp 480w, /assets/img/kk-ada-veranda-1x1-960.webp 960w, /assets/img/kk-ada-veranda-1x1-1440.webp 1440w" sizes="(max-width: 639px) 342px, (max-width: 1023px) 42vw, 384px" width="1440" height="1440" alt="Orman kenarındaki kamp alanında yan tentesi kurulu gri karavan" loading="lazy" decoding="async" data-source="stand-in" data-subject="ada-veranda"></figure><figure class="pl-photo" id="ada-3"><img data-slot="ada-mutfak" src="/assets/img/kk-ada-mutfak-4x3-960.webp" srcset="/assets/img/kk-ada-mutfak-4x3-480.webp 480w, /assets/img/kk-ada-mutfak-4x3-960.webp 960w, /assets/img/kk-ada-mutfak-4x3-1440.webp 1440w, /assets/img/kk-ada-mutfak-4x3-1920.webp 1920w" sizes="(max-width: 639px) 342px, (max-width: 1023px) 42vw, 384px" width="1440" height="1080" alt="Karavan içinde pencere önünde masa ve karşılıklı oturma köşesi" loading="lazy" decoding="async" data-source="stand-in" data-subject="ada-mutfak"></figure></div>',
);
const closePhoto = raw(
  '<div class="close__media" id="close-media"><img data-slot="kapanis" src="/assets/img/kk-kapanis-960.webp" srcset="/assets/img/kk-kapanis-480.webp 480w, /assets/img/kk-kapanis-960.webp 960w, /assets/img/kk-kapanis-1440.webp 1440w, /assets/img/kk-kapanis-1920.webp 1920w" sizes="(max-width: 639px) 640px, (max-width: 1023px) 100vw, 1200px" width="1440" height="960" alt="Deniz kıyısında, çam ağacının yanında duran beyaz çekme karavan" loading="lazy" decoding="async" data-source="stand-in" data-subject="kapanis"></div>',
);

function specTiles(c) {
  const s = c.specs;
  const num = (n) => String(n).replace('.', ',');
  const rows = [];
  if (s.yatak) rows.push(['Yatak', String(s.yatak)]);
  if (s.uzunluk_m) rows.push(['Uzunluk', `${num(s.uzunluk_m)}\u00A0m`]);
  if (s.yil) rows.push(['Yıl', String(s.yil)]);
  return rows.length ? html`<dl class="specs specs--tile">${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>` : '';
}

function caravanTile(ctx, c) {
  return html`<article class="tile span-4">
<a class="tile__media m-zoom" href="/karavanlar/${c.slug}" tabindex="-1" aria-hidden="true">${picture(c.images[0], { sizes: CARAVAN_SIZES, subject: c.slug })}</a>
<div class="tile__head"><h3 class="t-card"><a href="/karavanlar/${c.slug}">${nb(c.name)}</a></h3>${money(ctx, c.price_minor, c.currency, 'tile__price')}</div>
${specTiles(c)}
<p class="tile__facts">${caravanFacts(c)}</p>
${c.summary ? html`<p>${nb(c.summary)}</p>` : ''}
<a class="link" href="/karavanlar/${c.slug}">Bu karavanı incele<span class="sr-only">: ${nb(c.name)}</span></a>
</article>`;
}

// Parça grubu: gerçek kategori adı, en çok 4 parça, kategori listesine bağlantı.
function partGroup(ctx, group, cls) {
  const label = group.name;
  return html`<div class="span-3 ${cls}">
<h3 class="rows__title">${label} parçaları</h3>
<ul class="rows">
${group.items.map((p) => html`<li><a class="rows__name" href="/parcalar/${p.slug}">${nb(p.name)}</a>${money(ctx, p.price_minor, p.currency, 'rows__value')}${p.summary ? html`<p class="muted">${nb(p.summary)}</p>` : ''}</li>`)}
<li><a class="rows__name" href="/parcalar?kategori=${group.slug}">Tüm ${label.toLocaleLowerCase('tr')} parçaları</a><span class="rows__value" aria-hidden="true">&rarr;</span></li>
</ul>
</div>`;
}

// data: { caravans, partGroups: [{ slug, name, items }] }
export function render(ctx, { caravans, partGroups }) {
  const s = ctx.site;
  const towns = ctx.towns?.length ?? 0;
  const first = s.hours?.rows?.[0];
  const assumedHours = s.hours?.assumed ? raw(' data-assumed="true"') : '';
  const payments = Object.values(PAYMENT_LABELS).map((l, i) => payLabel(i ? l.toLocaleLowerCase('tr') : l)).join(', ');
  const address = html`${s.region}${s.district ? html`, ${s.district}` : ''}${s.street ? html`, ${s.street}` : ''}`;
  const closing = html`<div class="closing__cta close--photo">
<div class="section-head--split">
<div><h2 id="close-h">Karavanı yerinde görün</h2>${first ? html`<p class="t-lead">${first.days} <span${assumedHours}>${first.time}</span> mağazadayız.</p>` : ''}</div>
<a class="btn btn--primary" href="/karavanlar">Karavanları gör${ARROW}</a>
</div>
${closePhoto}
</div>`;
  return layout(ctx, {
    title: `${nb(s.name)}: ${s.region}'ta karavan ve karavan parçaları`,
    description: `Karavanları yerinde görün, parçaları sepetle sipariş edin. ${payments}${towns ? `; teslimat ${towns} ilçeye` : ''}.`,
    view: 'home',
    closing,
    body: html`
<section class="hero hero--place" data-enter aria-labelledby="hero-h">
${heroPhoto}
<div class="wrap"><div class="hero-text">
<div class="hero__text">
<h1 id="hero-h">Kuzey Kıbrıs'ta karavan ve parçaları</h1>
<p class="hero__lead">Parçaları sepetle alın: ${towns ? `${towns} ilçeye teslimat, ` : ''}havale, kapıda ya da mağazada ödeme.</p>
<div class="btn-row"><a class="btn btn--primary" href="/karavanlar">Karavanları gör${ARROW}</a><a class="btn btn--secondary" href="/parcalar">Parçaları gör</a></div>
</div>
</div></div>
</section>

<section class="section" id="visit" data-place="visit" aria-labelledby="visit-h">
<div class="wrap">
<div class="section-head"><h2 id="visit-h">Mağaza ziyareti</h2></div>
<p class="type-moment" id="visit-address">${address}</p>
<div class="grid grid--top">
<div class="visit visit--card span-6">
<div class="visit__col">
<p class="t-label">Çalışma saatleri</p>
<dl class="hours"${assumedHours}>${(s.hours?.rows ?? []).map((r) => html`<dt>${r.days}</dt><dd>${r.time}</dd>`)}</dl>
</div>
<div class="visit__col">
<p class="t-label">Teslim ve ödeme</p>
<p class="visit__line">Mağazadan teslim: ${pickupFee(ctx)}; adrese teslim ${towns ? `${towns} ilçeye` : 'seçili ilçelere'}. ${payments}.</p>
</div>
<a class="link" href="/ziyaret">Ziyaret bilgileri</a>
</div>
${visitPhoto}
</div>
</div>
</section>

<section class="section" id="karavanlar" aria-labelledby="karavanlar-h">
<div class="wrap">
<div class="section-head section-head--split">
<div><h2 id="karavanlar-h">Karavanlar</h2><p>Fiyatlar sterlin. Karavanı yerinde görebilirsiniz.</p></div>
<a class="link" href="/karavanlar">Tüm karavanlar</a>
</div>
${
  caravans.length
    ? html`<div class="grid grid--top rooms">${[...caravans].sort((a, b) => a.price_minor - b.price_minor).map((c) => caravanTile(ctx, c))}</div>`
    : html`<p>Şu anda listelenen karavan yok.</p>`
}
</div>
</section>

<section class="section" id="parcalar" aria-labelledby="parcalar-h">
<div class="wrap">
<div class="section-head section-head--split">
<div><h2 id="parcalar-h">Parçalar</h2><p>Sepetle sipariş edin: havale, kapıda ya da mağazada ödeme.</p></div>
<a class="link" href="/parcalar">Tüm parçalar</a>
</div>
${
  partGroups.length
    ? html`<div class="grid grid--top tall-small">
${partTall}
${partGroups[0] ? partGroup(ctx, partGroups[0], 'pt-g1') : ''}
${partGroups[1] ? partGroup(ctx, partGroups[1], 'pt-g2') : ''}
${partSmall}
</div>`
    : html`<p>Şu anda listelenen parça yok.</p>`
}
</div>
</section>

<section class="section" id="ada" aria-labelledby="ada-h">
<div class="wrap">
<div class="grid grid--top ada-grid">
<div class="section-head span-3">
<h2 id="ada-h">Sahada karavan ve donanımı</h2>
<p>Karavanları ve parçaları aynı yerde görürsünüz.</p>
<a class="link" href="/ziyaret">Ziyaret bilgileri</a>
</div>
${adaPhotos}
</div>
</div>
</section>`,
  });
}

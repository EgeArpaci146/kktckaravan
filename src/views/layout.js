// Tüm sayfaları saran şablon. layout(ctx, { title, description, view: 'home'|'shop'|'admin', head?, body, closing?, flashInBody? })
// Belge iskeleti public/index.html ve design/*.html taslaklarından alınmıştır; kit dosyaları kök-mutlak yollarla bağlanır.
import { html, raw } from '../lib/html.js';
import { ARROW, flashRegion, telHref, whatsappHref } from './components.js';

const KIT_CSS_SHOP = ['/assets/system.css', '/assets/ui/cards.css', '/assets/motion/motion.css', '/assets/layout/layout.css'];
const KIT_CSS_HOME = ['/assets/system.css', '/assets/ui/cards.css', '/assets/motion/motion.css', '/assets/backgrounds/backgrounds.css', '/assets/layout/layout.css', '/assets/icons/icon.css'];
const MODULES_HOME = ['/assets/system.js', '/assets/motion/motion.js', '/assets/layout/layout.js'];
const MODULES_SHOP = ['/assets/system.js', '/assets/motion/motion.js'];
const MODULES_ADMIN = ['/assets/motion/motion.js'];
const MODULEPRELOAD_HOME = ['/assets/moments/moments.js', '/assets/moments/lib.js', '/assets/moments/picture-develops/moment.js'];

const logo = (ctx, href = '/', suffix = '') => html`<a class="nav__logo" href="${href}"><span class="mark" data-mark="arc" aria-hidden="true"></span>${ctx.site.name}${suffix}</a>`;

function navLink(ctx, href, label) {
  const current = ctx.path === href || ctx.path.startsWith(`${href}/`);
  return html`<div class="nav__item"><a class="nav__link" href="${href}"${current ? raw(' aria-current="page"') : ''}>${label}</a></div>`;
}

function cartBadge(ctx) {
  return ctx.cartCount > 0 ? html`<span class="cart-count" data-cart-count>${ctx.cartCount}</span>` : html`<span class="cart-count" data-cart-count hidden>0</span>`;
}

function siteNav(ctx) {
  const cartCurrent = ctx.path === '/sepet' || ctx.path.startsWith('/sepet/');
  return html`<header class="nav nav--split">
<a class="skip-link" href="#top" data-skip>Ana içeriğe geç</a>
<div class="wrap nav__bar">
${logo(ctx)}
<nav class="nav__links" aria-label="Ana menü">
${navLink(ctx, '/karavanlar', 'Karavanlar')}
${navLink(ctx, '/parcalar', 'Parçalar')}
${navLink(ctx, '/ziyaret', 'Ziyaret')}
${navLink(ctx, '/iletisim', 'İletişim')}
</nav>
<div class="nav__actions">
<a class="nav__link nav__cart" href="/sepet"${ctx.cartCount > 0 ? html` aria-label="Sepet: ${ctx.cartCount} ürün"` : ''}${cartCurrent ? raw(' aria-current="page"') : ''}>Sepet${cartBadge(ctx)}</a>
<a class="btn btn--primary" href="/karavanlar">Karavanları gör${ARROW}</a>
</div>
<button class="nav__toggle" type="button" aria-expanded="false" aria-label="Menü"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 13h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>
<div class="sr-only" role="status" aria-live="polite" data-live></div>
</div>
</header>`;
}

function adminNav(ctx) {
  const cur = (href) => (ctx.path === href || (href !== '/yonetim' && ctx.path.startsWith(`${href}/`)) ? raw(' aria-current="page"') : '');
  return html`<header class="nav">
<a class="skip-link" href="#top" data-skip>Ana içeriğe geç</a>
<div class="wrap nav__bar">
${ctx.admin ? logo(ctx, '/yonetim', html` <span class="t-small muted">Yönetim</span>`) : logo(ctx, '/yonetim/giris')}
${
  ctx.admin
    ? html`<nav class="admin-nav" aria-label="Yönetim menüsü">
<a href="/yonetim"${ctx.path === '/yonetim' ? raw(' aria-current="page"') : ''}>Özet</a>
<a href="/yonetim/siparisler"${cur('/yonetim/siparisler')}>Siparişler</a>
<a href="/yonetim/talepler"${cur('/yonetim/talepler')}>Talepler</a>
<a href="/yonetim/urunler"${cur('/yonetim/urunler')}>Ürünler</a>
</nav>
<form method="post" action="/yonetim/cikis"><input type="hidden" name="_csrf" value="${ctx.csrfToken}"><button class="btn btn--secondary btn--sm" type="submit">Çıkış (${ctx.admin.username})</button></form>`
    : ''
}
</div>
</header>`;
}

// Üst şerit (yalnız mağaza sayfalarında): çalışma saatinin ilk satırı, teslimat ilçe sayısı, sipariş takibi.
function topbar(ctx) {
  const h = ctx.site.hours;
  const first = h?.rows?.[0];
  const towns = ctx.towns?.length ?? 0;
  return html`<div class="topbar"><div class="wrap topbar__in">${first ? html`<span>${first.days} <span${h.assumed ? raw(' data-assumed="true"') : ''}>${first.time}</span></span>` : ''}${towns ? html`<span>${towns} ilçeye teslimat</span>` : ''}<a href="/siparis-takip">Sipariş takibi</a></div></div>`;
}

// Telefon eylem çubuğu: sipariş sayfalarında yok; hiçbir düğme bulunulan sayfaya bağlanmaz.
function actionbar(ctx, view) {
  if (ctx.path === '/siparis' || ctx.path.startsWith('/siparis/')) return '';
  const onCaravans = ctx.path === '/karavanlar';
  const primary = onCaravans ? html`<a class="btn btn--primary" href="/parcalar">Parçaları gör</a>` : html`<a class="btn btn--primary" href="/karavanlar">Karavanları gör</a>`;
  if (view === 'home') return html`<nav class="actionbar" aria-label="Hızlı eylem">${primary}</nav>`;
  return html`<nav class="actionbar" aria-label="Hızlı eylemler">${primary}${ctx.path === '/sepet' ? '' : html`<a class="btn btn--secondary" href="/sepet">Sepet${cartBadge(ctx)}</a>`}</nav>`;
}

function footer(ctx, closing) {
  const s = ctx.site;
  const tel = telHref(s.phone);
  const wa = whatsappHref(s.whatsapp);
  return html`<footer class="footer closing${closing ? raw(' ground-brand') : ''}" id="contact"${closing ? raw(' aria-labelledby="close-h"') : ''}>
<div class="wrap">
${closing ?? ''}
<div class="closing__links">
${closing ? '' : html`<h2 class="sr-only">Site bağlantıları</h2>
`}<div class="grid">
<div class="span-4 stack-4">
${logo(ctx)}
<p class="footer__lede">Karavan ve karavan parçaları · ${s.region}${s.district ? html` · ${s.district}` : ''}${s.street ? html` · ${s.street}` : ''}</p>
</div>
<div class="span-2 footer__col"><h3>Alışveriş</h3><ul><li><a href="/karavanlar">Karavanlar</a></li><li><a href="/parcalar">Parçalar</a></li></ul></div>
<div class="span-2 footer__col"><h3>Sipariş</h3><ul><li><a href="/siparis-takip">Sipariş takibi</a></li><li><a href="/sepet">Sepet</a></li></ul></div>
<div class="span-2 footer__col"><h3>Mağaza</h3><ul><li><a href="/ziyaret">Ziyaret</a></li><li><a href="/iletisim">İletişim</a></li>${s.phone ? html`<li>${tel ? html`<a href="${tel}">${s.phone}</a>` : s.phone}</li>` : ''}${wa ? html`<li><a href="${wa}">WhatsApp: ${s.whatsapp}</a></li>` : ''}${s.email ? html`<li>${s.email}</li>` : ''}</ul></div>
<div class="span-2 footer__col"><h3>Yasal</h3><ul><li><a href="/gizlilik">Gizlilik</a></li><li><a href="/kosullar">Teslimat ve ödeme koşulları</a></li></ul></div>
</div>
<div class="footer__legal">
<span>&copy; ${new Date().getFullYear()} ${s.name}</span>
<a class="credits" href="/foto-kaynaklari">Fotoğraflar: Pexels</a>
</div>
</div>
</div>
</footer>`;
}

export function layout(ctx, { title, description, view = 'shop', head, body, closing, flashInBody = false }) {
  const isHome = view === 'home';
  const isAdmin = view === 'admin';
  // Paylaşım etiketleri yalnız herkese açık, dizinlenen sayfalarda (yönetim ve noindex başlıklı sayfalarda yok).
  const share = !isAdmin && !head;
  const origin = ctx.publicOrigin ?? '';
  const fullTitle = isHome ? title : `${title} · ${ctx.site.name}`;
  const cssLinks = (isHome ? KIT_CSS_HOME : KIT_CSS_SHOP).map((href) => html`<link rel="stylesheet" href="${href}">\n`);
  const modules = isHome ? MODULES_HOME : isAdmin ? MODULES_ADMIN : MODULES_SHOP;
  return html`<!doctype html>
<html lang="tr" data-type="place" data-radius="sharp" data-buttons="arrow" data-motion data-view="${view}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${fullTitle}</title>
${description ? html`<meta name="description" content="${description}">` : ''}
${isAdmin ? html`<meta name="robots" content="noindex, nofollow">` : ''}
${share ? html`<meta property="og:type" content="website"><meta property="og:title" content="${fullTitle}">${description ? html`<meta property="og:description" content="${description}">` : ''}<meta property="og:locale" content="tr_TR"><meta property="og:image" content="${origin}/share.jpg">${origin ? html`<meta property="og:url" content="${origin}${ctx.path}">` : ''}<meta property="og:image:width" content="1440"><meta property="og:image:height" content="900"><meta name="twitter:card" content="summary_large_image">` : ''}
${share && origin ? html`<link rel="canonical" href="${origin}${ctx.path}">` : ''}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<meta name="theme-color" content="#f6f0eb">
${isHome ? raw('<meta name="site-kind" content="other"><meta name="page-type" content="place"><meta name="page-kind" content="place">') : ''}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Albert+Sans:wght@400..600&display=swap" rel="stylesheet">
${cssLinks}<link rel="stylesheet" href="/site.css">
<script src="/site.js"></script>
${isHome ? html`<script nonce="${ctx.nonce}">document.documentElement.classList.add('m-enter');setTimeout(()=>document.documentElement.classList.add('m-enter-done'),700)</script>
<script nonce="${ctx.nonce}">document.documentElement.classList.add('mo-js');setTimeout(()=>document.documentElement.classList.add('mo-safe'),2500)</script>
${MODULEPRELOAD_HOME.map((href) => html`<link rel="modulepreload" href="${href}">\n`)}` : ''}
${head}
</head>
<body>
${isAdmin ? adminNav(ctx) : siteNav(ctx)}
${isAdmin || isHome ? '' : topbar(ctx)}
${flashInBody ? '' : html`<div class="wrap">${flashRegion(ctx)}</div>`}
<main id="top">
${body}
</main>
${isAdmin ? '' : footer(ctx, closing)}
${isAdmin ? '' : actionbar(ctx, view)}
${modules.map((src) => html`<script type="module" src="${src}"></script>\n`)}
</body>
</html>`;
}

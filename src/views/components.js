// Ortak görünüm parçaları: form alanları, para, görseller, sayfa bandı. Sınıflar public/site.css ve kitten gelir.
import { html, raw } from '../lib/html.js';
import { formatMoney } from '../lib/money.js';
import { CARAVAN_SPEC_LABELS, IMG_SRC, IMG_WIDTHS, stockLabel } from '../services/catalog.js';
import { PAYMENT_LABELS } from '../services/orders.js';

// Sayı ile birimi (ve "40 × 40" ölçülerini) satır sonunda bölünmeyecek biçimde U+00A0 ile bağlar.
// Düz dizge alır, düz dizge döndürür; çıktı html yardımcısından geçerek kaçışlanır (varlık adı ya da raw yok).
const UNITS = 'mbar|bar|pin|adet|cm|mm|kg|m|g|L|l|V|A|W';
const UNIT_RE = new RegExp(`(\\d) (?=(?:${UNITS})(?![\\p{L}\\d]))`, 'gu');
const SIZE_RE = /(\d) ?× ?(?=\d)/g;
export function nb(text) {
  if (typeof text !== 'string') return text;
  return text.replace(SIZE_RE, '$1\u00A0×\u00A0').replace(UNIT_RE, '$1\u00A0');
}

// Okla biten düğme (kitin m-arrow işareti). Sabit parça.
export const ARROW = raw('<svg class="m-arrow" viewBox="0 0 12 12" aria-hidden="true"><path class="m-arrow__stem" d="M1 6h8"/><path class="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5"/></svg>');

// href yalnızca sabit yol ya da doğrulanmış slug ile kurulur (çağıran sorumlu).
export function linkButton(href, label, { variant = 'primary', arrow = true } = {}) {
  return html`<a class="btn btn--${variant}" href="${href}">${label}${arrow ? ARROW : ''}</a>`;
}

export function hiddenFields(ctx, { spam = false } = {}) {
  return html`<input type="hidden" name="_csrf" value="${ctx.csrfToken}">${
    spam
      ? html`<input type="hidden" name="_ts" value="${ctx.formTs}"><div class="hp" hidden aria-hidden="true"><label>Bu alanı boş bırakın<input type="text" name="website" value="" tabindex="-1" autocomplete="off"></label></div>`
      : ''
  }`;
}

export function formError(errors) {
  return errors?._form ? html`<div class="notice notice--error" role="alert"><p data-form-error>${errors._form}</p></div>` : '';
}

export function fieldError(name, errors) {
  return errors?.[name] ? html`<p class="field__error" id="e-${name}" data-field-error>${errors[name]}</p>` : '';
}

function describedBy(name, errors, hint) {
  const ids = [];
  if (hint) ids.push(`h-${name}`);
  if (errors?.[name]) ids.push(`e-${name}`);
  return ids.length ? html` aria-describedby="${ids.join(' ')}"` : '';
}

// Gönderim sonrası kilit durumu için duyuru alanı (site.js [data-form-status] okur).
export const formStatus = html`<p class="form__status" role="status" data-form-status></p>`;

// type: text|tel|email|number|textarea
export function field({ name, label, type = 'text', value = '', errors, hint, required = false, autocomplete, inputmode, maxlength, rows = 5, min, max, markOptional = true }) {
  const invalid = errors?.[name] ? raw(' aria-invalid="true"') : '';
  const common = html` id="f-${name}" name="${name}"${required ? raw(' required') : ''}${invalid}${describedBy(name, errors, hint)}`;
  const control =
    type === 'textarea'
      ? html`<textarea${common} rows="${rows}"${maxlength ? html` maxlength="${maxlength}"` : ''}>${value}</textarea>`
      : html`<input type="${type}"${common} value="${value}"${autocomplete ? html` autocomplete="${autocomplete}"` : ''}${inputmode ? html` inputmode="${inputmode}"` : ''}${maxlength ? html` maxlength="${maxlength}"` : ''}${min !== undefined ? html` min="${min}"` : ''}${max !== undefined ? html` max="${max}"` : ''}>`;
  return html`<div class="field"><label for="f-${name}">${label}${required || !markOptional ? '' : html` <span class="field__hint">(isteğe bağlı)</span>`}</label>${control}${hint ? html`<p class="field__hint" id="h-${name}" data-hint>${hint}</p>` : ''}${fieldError(name, errors)}</div>`;
}

export function selectField({ name, label, options, value = '', errors, required = true, autocomplete, placeholder }) {
  const invalid = errors?.[name] ? raw(' aria-invalid="true"') : '';
  return html`<div class="field"><label for="f-${name}">${label}</label><select id="f-${name}" name="${name}"${required ? raw(' required') : ''}${invalid}${describedBy(name, errors)}${autocomplete ? html` autocomplete="${autocomplete}"` : ''}>${
    placeholder ? html`<option value="">${placeholder}</option>` : ''
  }${options.map((o) => html`<option value="${o.value}"${o.feeMinor !== undefined ? html` data-fee-minor="${o.feeMinor}"` : ''}${o.value === value ? raw(' selected') : ''}>${o.label}</option>`)}</select>${fieldError(name, errors)}</div>`;
}

// options: [{ value, label, desc? }]
export function radioGroup({ name, legend, options, value = '', errors }) {
  return html`<fieldset id="f-${name}"><legend>${legend}</legend>${options.map(
    (o, i) => html`<label class="choice" for="f-${name}-${i + 1}"><input type="radio" id="f-${name}-${i + 1}" name="${name}" value="${o.value}"${o.feeMinor !== undefined ? html` data-fee-minor="${o.feeMinor}"` : ''}${o.value === value ? raw(' checked') : ''}${errors?.[name] ? raw(' aria-invalid="true"') : ''}${describedBy(name, errors)}><span class="choice__label">${o.label}</span>${o.desc ? html`<span class="choice__desc">${o.desc}</span>` : ''}</label>`,
  )}${fieldError(name, errors)}</fieldset>`;
}

export function consentField({ name = 'consent', label, checked = false, errors }) {
  return html`<div class="field"><label class="consent" for="f-${name}"><input type="checkbox" id="f-${name}" name="${name}" value="1" required aria-required="true"${checked ? raw(' checked') : ''}${errors?.[name] ? raw(' aria-invalid="true"') : ''}${describedBy(name, errors)}><span>${label}</span></label>${fieldError(name, errors)}</div>`;
}

// cls: yalnızca sabit sınıf adı (ör. 'tile__price', 'rows__value').
export function money(ctx, minor, currency, cls) {
  const assumed = ctx.site?.catalog?.assumed ? raw(' data-assumed="true"') : '';
  return html`<span${cls ? html` class="${cls}"` : ''} data-price${assumed}>${formatMoney(minor, currency)}</span>`;
}

// picture(image, { sizes, loading = 'lazy', fetchpriority, subject }): image = catalog.hydrate() çıktısındaki images[i]
// ({ src, alt, width, height, widths }). srcset, src'nin sondaki -<w>.webp kısmı widths ile değiştirilerek türetilir.
// subject: doğrulanmış slug ise data-source/data-subject kancaları eklenir (tasarım denetimi).
export function picture(image, { sizes, loading = 'lazy', fetchpriority, subject } = {}) {
  if (!image || !IMG_SRC.test(image.src)) return '';
  const widths = (image.widths ?? []).filter((w) => IMG_WIDTHS.includes(w));
  const srcset = widths.map((w) => `${image.src.replace(/-\d+\.webp$/, `-${w}.webp`)} ${w}w`).join(', ');
  const hook = typeof subject === 'string' && /^[a-z0-9-]{1,80}$/.test(subject) ? html` data-source="stand-in" data-subject="${subject}"` : '';
  const prio = fetchpriority === 'high' ? raw(' fetchpriority="high"') : '';
  return html`<img src="${image.src}"${srcset ? html` srcset="${srcset}"${sizes ? html` sizes="${sizes}"` : ''}` : ''} alt="${image.alt}" width="${image.width}" height="${image.height}" loading="${loading}"${prio} decoding="async"${hook}>`;
}

// Bildirim bölgesi: sunucu iletileri (flash). Sayfa kendi içeriğine koyarsa layout'a flashInBody: true verir.
export function flashRegion(ctx) {
  return html`<div role="status" aria-live="polite" data-flash>${ctx.flash.map((m) => html`<p class="notice ${m.type === 'error' ? raw('notice--error') : raw('notice--ok')}" data-type="${m.type}">${m.text}</p>`)}</div>`;
}

// crumbs: [{ label, href? }]; sonuncusu href'siz = geçerli sayfa. Ana sayfa başa eklenir.
export function crumbsList(crumbs) {
  return html`<nav aria-label="Sayfa yolu"><ol class="crumbs"><li><a href="/">Ana sayfa</a></li>${crumbs.map((c) => (c.href ? html`<li><a href="${c.href}">${c.label}</a></li>` : html`<li aria-current="page">${c.label}</li>`))}</ol></nav>`;
}

// Sayfa başlığı bandı: kırıntı yolu, tek h1, tek cümle, sayı çipleri. photo: SafeHtml (picture) ya da ''.
export function pageBand({ crumbs, title, lead, chips = [], photo = '', cls = '' }) {
  return html`<section class="page-band ground-brand${cls ? ` ${cls}` : ''}" aria-labelledby="h1"><div class="wrap band__grid">
<div class="band__text">${crumbs?.length ? crumbsList(crumbs) : ''}<h1 id="h1">${title}</h1>${lead ? html`<p class="band__lead">${lead}</p>` : ''}${chips.length ? html`<ul class="chips" aria-label="Özet">${chips.map((c) => (typeof c === 'string' ? html`<li><span class="chip chip--count">${c}</span></li>` : html`<li><a class="chip" href="${c.href}"${c.current ? raw(' aria-current="page"') : ''}>${c.label}</a></li>`))}</ul>` : ''}</div>${photo ? html`<figure class="band__photo">${photo}</figure>` : ''}
</div></section>`;
}

// Hata özeti (422): alanların kendi hata iletileriyle aynı metin, her biri #f-ALAN'a bağlanır.
// errors: formun aldığı hata nesnesi. skip: alanı olmayan anahtarlar (kendi bildirimiyle gösterilir).
// Radyo gruplarının hata bağlantısı ilk radyoya gider (fieldset odaklanamaz).
const RADIO_GROUPS = ['delivery', 'payment'];
export function errorSummary(errors, skip = ['_form', 'order_key', 'product_id']) {
  const keys = Object.keys(errors ?? {}).filter((k) => !skip.includes(k) && /^[a-z_]{1,30}$/.test(k));
  if (!keys.length) return '';
  return html`<div class="notice notice--error" id="hata-ozeti" role="alert" tabindex="-1"><span>${keys.length} alan düzeltilmeli</span><ul>${keys.map((k) => html`<li><a href="#f-${RADIO_GROUPS.includes(k) ? `${k}-1` : k}">${errors[k]}</a></li>`)}</ul></div>`;
}

// Ödeme yöntemleri, cümle içinde: "Havale / EFT, kapıda ödeme, mağazada ödeme".
// "Havale / EFT": eğik çizginin iki yanı bölünmez boşluk.
export const payLabel = (l) => String(l).replace(' / ', '\u00A0/\u00A0');
export const paymentText = () => Object.values(PAYMENT_LABELS).map((l, i) => payLabel(i ? l.toLocaleLowerCase('tr') : l)).join(', ');

// İki sütunlu liste düzeni: ana + yan menü (site.css .layout).
export function layoutShell(main, side) {
  return html`<div class="layout"><div class="layout__main">${main}</div><aside class="layout__side" aria-label="Yan menü">${side}</aside></div>`;
}

// Adet seçici (site.js .stepper input[data-min][data-max] ile düğmeleri ekler). Hata varsa f-qty'ye bağlanır.
export function qtyStepper({ id, value, max, label = 'Adet', errors, name = 'qty' }) {
  const err = errors?.[name];
  return html`<div class="stepper"><input id="${id}" name="${name}" type="text" inputmode="numeric" pattern="[0-9]*" value="${value}" aria-label="${label}" data-min="1" data-max="${max}" autocomplete="off"${err ? html` aria-invalid="true" aria-describedby="e-${name}"` : ''}></div>`;
}

// Stok durumu: Stokta var / Son N adet / Stokta yok (kit .stock durumları).
export function stockBadge(stock) {
  const mod = stock <= 0 ? raw(' stock--out') : stock <= 3 ? raw(' stock--low') : '';
  return html`<span class="stock${mod}">${stockLabel(stock)}</span>`;
}

// Yan menü kartları. counts ctx.nav'dan gelir.
export function categoryCard(ctx, active = '', current = 'page') {
  const nav = ctx.nav ?? { partCount: 0, categories: [] };
  return html`<nav class="sidecard" aria-label="Kategoriler"><h2>Kategoriler</h2><ul class="sidelist"><li><a href="/parcalar"${!active ? html` aria-current="${current}"` : ''}>Tümü<span>${nav.partCount}</span></a></li>${nav.categories.map((c) => html`<li><a href="/parcalar?kategori=${c.slug}"${c.slug === active ? html` aria-current="${current}"` : ''}>${c.name}<span>${c.count}</span></a></li>`)}</ul></nav>`;
}

export function caravanCard(ctx, activeSlug = '') {
  const list = ctx.nav?.caravans ?? [];
  if (!list.length) return '';
  return html`<nav class="sidecard" aria-label="Karavanlar"><h2>Karavanlar</h2><ul class="sidelist">${list.map((c) => html`<li><a href="/karavanlar/${c.slug}"${c.slug === activeSlug ? raw(' aria-current="page"') : ''}>${c.yatak ? `${c.yatak} yataklı` : c.name}<span>${formatMoney(c.price_minor, c.currency)}</span></a></li>`)}</ul></nav>`;
}

export function helpCard(ctx) {
  const towns = ctx.towns ?? [];
  return html`<div class="sidecard sidecard--help"><h2>Teslim ve ödeme</h2><p>${towns.length ? `${towns.length} ilçeye teslimat: ${towns.join(', ')}. ` : ''}Ödeme: ${paymentText()}.</p><a class="link" href="/ziyaret">Ziyaret bilgileri</a></div>`;
}

// Karavan sayfalarında yardım kartı yerine: yalnız talep süreci (teslimat/ödeme metni yok).
export function caravanHelpCard() {
  return html`<div class="sidecard sidecard--help"><h2>Karavan talebi</h2><p>Talep bırakın, mağaza sizi telefonla arar; karavanı yerinde görürsünüz. Karavan fiyatları sterlin (£) olarak verilir.</p><a class="link" href="/ziyaret">Ziyaret bilgileri</a></div>`;
}

// Mağazadan teslim ücreti (config pickup_minor): 0 ise "ücretsiz"; varsayım işareti delivery.assumed'dan.
export function pickupFee(ctx, { capital = false } = {}) {
  const d = ctx.site.delivery;
  const text = d.pickup_minor === 0 ? (capital ? 'Ücretsiz' : 'ücretsiz') : formatMoney(d.pickup_minor, 'TRY');
  return html`<span${d.assumed ? raw(' data-assumed="true"') : ''}>${text}</span>`;
}

// Yan menü: yatak sayısına göre karavan süzgeci (sayılar ctx.nav.caravans'tan; ?yatak= route'un zaten kabul ettiği parametre).
export function bedCard(ctx, bedFilters, active) {
  const list = ctx.nav?.caravans ?? [];
  return html`<nav class="sidecard" aria-label="Yatak sayısı"><h2>Yatak sayısı</h2><ul class="sidelist"><li><a href="/karavanlar"${!active ? raw(' aria-current="true"') : ''}>Tümü<span>${list.length}</span></a></li>${bedFilters.map((n) => html`<li><a href="/karavanlar?yatak=${n}"${n === active ? raw(' aria-current="true"') : ''}>${n} yataklı<span>${list.filter((c) => c.yatak === n).length}</span></a></li>`)}</ul></nav>`;
}

// Sayfalar kartı (ziyaret yan menüsü).
export function pagesCard(ctx) {
  const nav = ctx.nav ?? { caravanCount: 0, partCount: 0 };
  return html`<div class="sidecard"><h2>Sayfalar</h2><ul class="sidelist"><li><a href="/karavanlar">Karavanlar<span>${nav.caravanCount}</span></a></li><li><a href="/parcalar">Parçalar<span>${nav.partCount}</span></a></li><li><a href="/siparis-takip">Sipariş takibi</a></li><li><a href="/iletisim">İletişim</a></li></ul></div>`;
}

// İçerik bölümü: bildirim bölgesi + iç sayfa gövdesi. Layout'a flashInBody: true verilir.
export function content(ctx, inner) {
  return html`<section class="content"><div class="wrap">${flashRegion(ctx)}${inner}</div></section>`;
}

// Yönetim sayfa gövdesi: kırıntı yolu + tek h1 + bildirim bölgesi. heading: SafeHtml ya da metin.
export function adminPage(ctx, { crumbs, heading, inner }) {
  return html`<section aria-labelledby="h1"><div class="wrap"><div class="page-head">${crumbs?.length ? html`<nav aria-label="Sayfa yolu"><ol class="crumbs">${crumbs.map((c) => (c.href ? html`<li><a href="${c.href}">${c.label}</a></li>` : html`<li aria-current="page">${c.label}</li>`))}</ol></nav>` : ''}<h1 id="h1">${heading}</h1></div>${flashRegion(ctx)}${inner}</div></section>`;
}

const NUM = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
const num = (n) => NUM.format(n);

export function caravanFacts(c) {
  const s = c.specs;
  const parts = [];
  if (s.yatak) parts.push(`${s.yatak} yataklı`);
  if (s.uzunluk_m) parts.push(`${num(s.uzunluk_m)}\u00A0m`);
  if (s.yil) parts.push(String(s.yil));
  return parts.join(" · ");
}

export function specRows(product) {
  return Object.entries(product.specs).map(([k, v]) => ({
    label: CARAVAN_SPEC_LABELS[k] ?? k,
    value: nb(typeof v === 'number' && k !== 'yil' ? num(v) : String(v)),
  }));
}

export function telHref(phone) {
  return typeof phone === 'string' && /^\+?[0-9]{7,15}$/.test(phone.replace(/[\s()-]/g, '')) ? `tel:${phone.replace(/[\s()-]/g, '')}` : null;
}

export function whatsappHref(number) {
  const d = typeof number === 'string' ? number.replace(/[^0-9]/g, '') : '';
  return /^[0-9]{7,15}$/.test(d) ? `https://wa.me/${d}` : null;
}

export function formatDateTime(isoStr) {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Nicosia' }).format(d);
}

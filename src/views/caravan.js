import { html } from '../lib/html.js';
import { layout } from './layout.js';
import { nb, caravanCard, consentField, content, errorSummary, field, formError, formStatus, caravanHelpCard, hiddenFields, money, pageBand, picture, specRows } from './components.js';

// Galeri: ilk kare .gallery__main (tam genişlik, eager + fetchpriority high), kalanlar .gallery__side. Görsel yoksa boş.
function gallery(c) {
  if (!c.images.length) return '';
  const [first, ...rest] = c.images;
  return html`<div class="detail-top"><div class="gallery"><figure class="gallery__main">${picture(first, { sizes: '(max-width: 1023px) 100vw, 690px', loading: 'eager', fetchpriority: 'high', subject: c.slug })}</figure>${rest.map((i) => html`<figure class="gallery__side">${picture(i, { sizes: '(max-width: 1023px) 50vw, 220px' })}</figure>`)}</div></div>`;
}

// data: { caravan, form: { values, errors } }
export function render(ctx, { caravan: c, form }) {
  const v = form?.values ?? {};
  const errors = form?.errors ?? {};
  const s = c.specs;
  const num = (n) => String(n).replace('.', ',');
  const chips = [s.yatak ? `${s.yatak} yataklı` : '', s.uzunluk_m ? `${num(s.uzunluk_m)}\u00A0m` : '', s.yil ? String(s.yil) : ''].filter(Boolean);
  const rows = specRows(c);
  return layout(ctx, {
    title: nb(c.name),
    description: nb(c.summary),
    flashInBody: true,
    body: html`
${pageBand({
  crumbs: [{ label: 'Karavanlar', href: '/karavanlar' }, { label: nb(c.name) }],
  title: nb(c.name),
  lead: `${nb(c.summary)} Fiyatı sterlin; satış mağazada, talep bırakınca sizi ararız.`,
  chips,
})}
${content(
  ctx,
  html`<div class="layout layout--detail">
${gallery(c)}
<aside class="side-col" aria-labelledby="talep-h">
<div class="buybox">
${money(ctx, c.price_minor, c.currency, 'buybox__price')}
<h2 id="talep-h" class="h-card">Talep bırakın</h2>
<p>Karavanlar çevrimiçi satılmaz. Bilgilerinizi bırakın, sizi arayalım.</p>
<form class="formbox stack-5" method="post" action="/karavanlar/${c.slug}/talep" data-lock novalidate>
${hiddenFields(ctx, { spam: true })}
${errorSummary(errors)}
${formError(errors)}
${field({ name: 'name', label: 'Ad soyad', value: v.name ?? '', errors, required: true, autocomplete: 'name', maxlength: 80 })}
${field({ name: 'phone', label: 'Telefon', type: 'tel', value: v.phone ?? '', errors, required: true, autocomplete: 'tel', inputmode: 'tel', maxlength: 25 })}
${field({ name: 'email', label: 'E-posta', type: 'email', value: v.email ?? '', errors, autocomplete: 'email', inputmode: 'email', maxlength: 120 })}
${field({ name: 'message', label: 'Mesajınız', type: 'textarea', value: v.message ?? '', errors, maxlength: 1000, rows: 4 })}
${consentField({ label: html`<a href="/gizlilik">Gizlilik bildirimini</a> okudum; bilgilerimin talebim için kullanılmasını kabul ediyorum.`, checked: !!v.consent, errors })}
<div class="form-actions"><button class="btn btn--primary" type="submit" data-busy="Gönderiliyor">Talep gönder</button></div>
${formStatus}
</form>
</div>
</aside>
<div class="detail-rest">
<section aria-labelledby="ozellik-h"><h2 id="ozellik-h" class="h-card">Teknik özellikler</h2>
<dl class="specs">${rows.map((r) => html`<div><dt>${r.label}</dt><dd>${r.value}</dd></div>`)}</dl></section>
${c.description ? html`<div class="prose"><p>${nb(c.description)}</p></div>` : ''}
<div class="side-below">${caravanCard(ctx, c.slug)}${caravanHelpCard()}</div>
</div>
</div>`,
)}`,
  });
}

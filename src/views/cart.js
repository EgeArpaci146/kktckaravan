import { html } from '../lib/html.js';
import { layout } from './layout.js';
import { nb, ARROW, content, formError, hiddenFields, linkButton, money, pageBand } from './components.js';

// data: { cart: { lines, subtotal, count, hasProblem }, errors: { [productId]: msg, _form? } }
export function render(ctx, { cart, errors = {} }) {
  const empty = cart.lines.length === 0;
  const count = cart.count;
  const row = (l) => html`<li class="cartrow">
<div><p class="cartrow__name"><a href="/parcalar/${l.product.slug}">${nb(l.product.name)}</a>${l.product.sku ? html`<span class="cartrow__meta">Ürün kodu ${l.product.sku}</span>` : ''}</p>${l.problem ? html`<p class="field__error" role="alert">${l.problem}</p>` : ''}${errors[l.product.id] ? html`<p class="field__error" role="alert" data-field-error>${errors[l.product.id]}</p>` : ''}</div>
${money(ctx, l.product.price_minor, l.product.currency, 'cartrow__unit')}
<div class="cartrow__qty"><form action="/sepet/guncelle" method="post" data-lock>${hiddenFields(ctx)}<input type="hidden" name="product_id" value="${l.product.id}"><div class="stepper"><input id="q-${l.product.id}" name="qty" type="text" inputmode="numeric" pattern="[0-9]*" value="${l.qty}" aria-label="Adet: ${nb(l.product.name)}" data-min="0" data-max="20" autocomplete="off" required></div><button class="btn btn--secondary btn--sm" type="submit" aria-label="Güncelle: ${nb(l.product.name)}">Güncelle</button></form></div>
${money(ctx, l.lineTotal, l.product.currency, 'cartrow__total')}
<form class="cartrow__remove" action="/sepet/sil" method="post">${hiddenFields(ctx)}<input type="hidden" name="product_id" value="${l.product.id}"><button class="linkbtn" type="submit" aria-label="Kaldır: ${nb(l.product.name)}">Kaldır</button></form>
</li>`;
  return layout(ctx, {
    title: 'Sepet',
    description: 'Sepetinizdeki parçalar, adetler ve toplam.',
    head: html`<meta name="robots" content="noindex">`,
    flashInBody: true,
    body: html`
${pageBand({
  crumbs: [{ label: 'Sepet' }],
  title: 'Sepet',
  lead: empty ? 'Henüz parça eklemediniz.' : 'Teslimat ücreti ödeme adımında ilçeye göre eklenir.',
  chips: empty ? [] : [`${count} ürün`],
})}
${content(
  ctx,
  empty
    ? html`${formError(errors)}<div class="empty" data-variant="empty-cart">
<h2 id="empty-h">Sepetiniz boş</h2>
<p>Parçaları inceleyip sepete ekleyin; karavanlar sepetle değil, talep formuyla alınır.</p>
<div class="btn-row">${linkButton('/parcalar', 'Parçaları gör')}${linkButton('/karavanlar', 'Karavanları gör', { variant: 'secondary', arrow: false })}</div>
</div>`
    : html`<div class="two-col">
<div class="main-col">
${formError(errors)}
<ul class="cartrows">${cart.lines.map(row)}</ul>
<p class="result-line mt-5"><a class="link" href="/parcalar">Tüm parçalar</a></p>
</div>
<aside class="side-col" aria-labelledby="ozet-h">
<div class="summary">
<h2 id="ozet-h">Sepet özeti</h2>
<dl>
<div><dt>Ara toplam</dt><dd>${money(ctx, cart.subtotal, 'TRY')}</dd></div>
<div><dt>Teslimat</dt><dd>Sonraki adımda</dd></div>
</dl>
${
  cart.hasProblem
    ? html`<p class="field__error" role="alert">Sepetinizdeki bazı ürünler için stok değişmiş. Siparişe geçmeden önce düzeltin.</p>`
    : html`<a class="btn btn--primary" href="/siparis">Siparişe geç${ARROW}</a>`
}
<p class="note">Ödeme: havale, kapıda ya da mağazada. Kart bilgisi istenmez.</p>
</div>
</aside>
</div>`,
)}`,
  });
}

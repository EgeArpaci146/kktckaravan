import { html } from '../lib/html.js';
import { layout } from './layout.js';
import { nb, categoryCard, content, errorSummary, formError, hiddenFields, helpCard, money, pageBand, picture, qtyStepper, specRows, stockBadge } from './components.js';
import { categoryName } from '../services/catalog.js';

// data: { part, form: { values, errors } }
export function render(ctx, { part: p, form }) {
  const errors = form?.errors ?? {};
  const qty = form?.values?.qty ?? '1';
  const rows = specRows(p);
  const cat = p.category ? categoryName(p.category) : '';
  const crumbs = [{ label: 'Parçalar', href: '/parcalar' }, ...(cat ? [{ label: cat, href: `/parcalar?kategori=${p.category}` }] : []), { label: nb(p.name) }];
  return layout(ctx, {
    title: nb(p.name),
    description: nb(p.summary),
    flashInBody: true,
    body: html`
${pageBand({
  crumbs,
  title: nb(p.name),
  lead: `${nb(p.summary) ?? ''}${p.sku ? ` Ürün kodu ${p.sku}.` : ''}`.trim(),
  chips: [...(cat ? [{ label: cat, href: `/parcalar?kategori=${p.category}` }] : []), p.stock > 0 ? 'Stokta var' : 'Stokta yok'],
})}
${content(
  ctx,
  html`<div class="layout layout--detail">
${p.images.length ? html`<div class="detail-top">${p.images.map((i) => html`<figure class="detail-photo">${picture(i, { sizes: '(max-width: 1023px) 100vw, 690px' })}</figure>`)}</div>` : ''}
<aside class="side-col" aria-labelledby="buy-h">
<div class="buybox">
<h2 id="buy-h" class="h-card">${p.stock > 0 ? 'Sepete ekle' : 'Stokta yok'}</h2>
${money(ctx, p.price_minor, p.currency, 'buybox__price')}
${
  p.stock > 0
    ? html`<form class="stack-5" method="post" action="/sepet/ekle" data-add novalidate>
${hiddenFields(ctx)}
<input type="hidden" name="product_id" value="${p.id}">
${errorSummary(errors)}
${formError(errors)}
${errors.product_id ? html`<div class="notice notice--error" role="alert"><p>${errors.product_id}</p></div>` : ''}
<div class="field"><label for="f-qty">Adet</label>${qtyStepper({ id: 'f-qty', value: qty, max: Math.min(20, p.stock), label: `Adet: ${p.name}`, errors })}${errors.qty ? html`<p class="field__error" id="e-qty" data-field-error>${errors.qty}</p>` : ''}</div>
<button class="btn btn--primary" type="submit">Sepete ekle</button>
</form>
<p class="addmsg" role="presentation"></p>
<a class="link" href="/sepet">Sepete git</a>`
    : html`<p>Bu ürün şu an stokta yok; stok durumunu mağazadan öğrenebilirsiniz.</p><a class="btn btn--secondary" href="/iletisim">Stok durumunu sor</a>`
}
</div>
</aside>
<div class="detail-rest">
<dl class="specs">
${cat ? html`<div><dt>Kategori</dt><dd>${cat}</dd></div>` : ''}
${p.sku ? html`<div><dt>Ürün kodu</dt><dd>${p.sku}</dd></div>` : ''}
${rows.map((r) => html`<div><dt>${r.label}</dt><dd>${r.value}</dd></div>`)}
<div><dt>Stok</dt><dd data-stock="${p.stock > 0 ? 'in' : 'out'}">${stockBadge(p.stock)}</dd></div>
</dl>
${p.description ? html`<div class="prose"><p>${nb(p.description)}</p></div>` : ''}
<div class="side-below">${categoryCard(ctx, p.category ?? '', 'true')}${helpCard(ctx)}</div>
</div>
</div>`,
)}`,
  });
}

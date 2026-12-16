import { html } from '../../lib/html.js';
import { layout } from '../layout.js';
import { adminPage, consentField, errorSummary, field, formError, formStatus } from '../components.js';

// data: { product, form: { values, errors } }
export function render(ctx, { product: p, form }) {
  const v = form.values;
  const errors = form.errors;
  return layout(ctx, {
    title: p.name,
    view: 'admin',
    flashInBody: true,
    body: adminPage(ctx, {
      crumbs: [{ label: 'Ürünler', href: '/yonetim/urunler' }, { label: p.name }],
      heading: p.name,
      inner: html`<form class="formbox" method="post" action="/yonetim/urunler/${p.id}" data-lock novalidate>
<input type="hidden" name="_csrf" value="${ctx.csrfToken}">
<input type="hidden" name="rev" value="${v.rev}">
${errorSummary(errors)}
${formError(errors)}
${field({ name: 'price', label: `Fiyat (${p.currency === 'GBP' ? 'GBP' : 'TL'})`, value: v.price, errors, required: true, inputmode: 'decimal', maxlength: 20, hint: 'Örnek: 1250 ya da 1.250,50' })}
${field({ name: 'stock', label: 'Stok', type: 'number', value: v.stock, errors, required: true, inputmode: 'numeric', min: 0, max: 100000 })}
${consentField({ name: 'active', label: 'Sitede yayında', checked: v.active === '1', errors })}
<div class="form-actions"><button class="btn btn--primary" type="submit" data-busy="Kaydediliyor">Kaydet</button></div>
${formStatus}
</form>`,
    }),
  });
}

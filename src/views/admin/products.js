import { html } from '../../lib/html.js';
import { layout } from '../layout.js';
import { adminPage, money } from '../components.js';

export function render(ctx, { products }) {
  return layout(ctx, {
    title: 'Ürünler',
    view: 'admin',
    flashInBody: true,
    body: adminPage(ctx, {
      heading: 'Ürünler',
      inner: html`<div class="table-wrap"><table class="table"><caption class="sr-only">Ürünler</caption><thead><tr><th scope="col">Ürün</th><th scope="col">Tür</th><th scope="col">Kod</th><th scope="col" class="num">Fiyat</th><th scope="col" class="num">Stok</th><th scope="col">Yayında</th></tr></thead>
<tbody>${products.map(
        (p) => html`<tr><th scope="row" data-label="Ürün"><a class="rowlink" href="/yonetim/urunler/${p.id}">${p.name}</a></th><td data-label="Tür">${p.kind === 'caravan' ? 'Karavan' : 'Parça'}</td><td data-label="Kod">${p.sku ?? ''}</td><td class="num" data-label="Fiyat">${money(ctx, p.price_minor, p.currency)}</td><td class="num" data-label="Stok">${p.stock}</td><td data-label="Yayında">${p.active ? 'Evet' : 'Hayır'}</td></tr>`,
      )}</tbody></table></div>`,
    }),
  });
}

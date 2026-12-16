import { html } from '../../lib/html.js';
import { layout } from '../layout.js';
import { adminPage } from '../components.js';

export function render(ctx, { stats }) {
  return layout(ctx, {
    title: 'Yönetim özeti',
    view: 'admin',
    flashInBody: true,
    body: adminPage(ctx, {
      heading: 'Özet',
      inner: html`<div class="admin-kpis">
<div class="admin-kpi"><b>${stats.newOrders}</b><span><a class="rowlink" href="/yonetim/siparisler?durum=yeni">Yeni sipariş</a></span></div>
<div class="admin-kpi"><b>${stats.newInquiries}</b><span><a class="rowlink" href="/yonetim/talepler?durum=yeni">Yeni talep</a></span></div>
<div class="admin-kpi"><b>${stats.lowStock.length}</b><span>Düşük stoklu ürün</span></div>
</div>
<h2 class="h-card">Düşük stok</h2>
${
  stats.lowStock.length
    ? html`<div class="table-wrap"><table class="table"><caption class="sr-only">Düşük stoklu ürünler</caption><thead><tr><th scope="col">Ürün</th><th scope="col">Kod</th><th scope="col" class="num">Stok</th></tr></thead><tbody>${stats.lowStock.map(
        (p) => html`<tr><th scope="row" data-label="Ürün"><a class="rowlink" href="/yonetim/urunler/${p.id}">${p.name}</a></th><td data-label="Kod">${p.sku ?? ''}</td><td class="num" data-label="Stok">${p.stock}</td></tr>`,
      )}</tbody></table></div>`
    : html`<p>Düşük stoklu ürün yok.</p>`
}`,
    }),
  });
}

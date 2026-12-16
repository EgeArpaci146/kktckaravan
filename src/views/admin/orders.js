import { html, raw } from '../../lib/html.js';
import { layout } from '../layout.js';
import { payLabel, adminPage, money, formatDateTime } from '../components.js';
import { ORDER_STATUSES, STATUS_LABELS, PAYMENT_LABELS, DELIVERY_LABELS } from '../../services/orders.js';

export function render(ctx, { orders, status }) {
  return layout(ctx, {
    title: 'Siparişler',
    view: 'admin',
    flashInBody: true,
    body: adminPage(ctx, {
      heading: 'Siparişler',
      inner: html`<div class="filterbar"><form method="get" action="/yonetim/siparisler"><div class="field field--sort"><label for="f-durum">Durum</label>
<select id="f-durum" name="durum"><option value="">Hepsi</option>${ORDER_STATUSES.map((s) => html`<option value="${s}"${s === status ? raw(' selected') : ''}>${STATUS_LABELS[s]}</option>`)}</select></div>
<button class="btn btn--secondary" type="submit">Filtrele</button></form></div>
${
  orders.length
    ? html`<div class="table-wrap"><table class="table"><caption class="sr-only">Siparişler, en yenisi üstte</caption><thead><tr><th scope="col">Sipariş</th><th scope="col">Müşteri</th><th scope="col">Durum</th><th scope="col" class="num">Toplam</th><th scope="col">Ödeme</th><th scope="col">Teslimat</th><th scope="col">Tarih</th></tr></thead><tbody>${orders.map(
        (o) => html`<tr><th scope="row" data-label="Sipariş"><a class="rowlink" href="/yonetim/siparisler/${o.id}">${o.public_no}</a></th><td data-label="Müşteri">${o.customer_name}</td><td data-label="Durum"><span class="status" data-s="${o.status}">${STATUS_LABELS[o.status]}</span></td><td class="num" data-label="Toplam">${money(ctx, o.total_minor, o.currency)}</td><td data-label="Ödeme">${payLabel(PAYMENT_LABELS[o.payment_method])}</td><td data-label="Teslimat">${DELIVERY_LABELS[o.delivery_method]}</td><td data-label="Tarih">${formatDateTime(o.created_at)}</td></tr>`,
      )}</tbody></table></div>`
    : html`<p>Sipariş yok.</p>`
}`,
    }),
  });
}

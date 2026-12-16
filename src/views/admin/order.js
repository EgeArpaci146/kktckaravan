import { html } from '../../lib/html.js';
import { layout } from '../layout.js';
import { payLabel, adminPage, formatDateTime, formStatus, money } from '../components.js';
import { STATUS_LABELS, ORDER_TRANSITIONS, PAYMENT_LABELS, DELIVERY_LABELS } from '../../services/orders.js';

export function render(ctx, { order, items, error }) {
  const next = ORDER_TRANSITIONS[order.status];
  return layout(ctx, {
    title: `Sipariş ${order.public_no}`,
    view: 'admin',
    flashInBody: true,
    body: adminPage(ctx, {
      crumbs: [{ label: 'Siparişler', href: '/yonetim/siparisler' }, { label: order.public_no }],
      heading: html`Sipariş ${order.public_no} <span class="status" data-s="${order.status}">${STATUS_LABELS[order.status]}</span>`,
      inner: html`${error ? html`<div class="notice notice--error" role="alert"><p>${error}</p></div>` : ''}
<div class="two-col">
<div class="main-col stack-6">
<p class="muted">${formatDateTime(order.created_at)}</p>
<dl class="dl-grid">
<dt>Müşteri</dt><dd>${order.customer_name}</dd>
<dt>Telefon</dt><dd>${order.phone}</dd>
${order.email ? html`<dt>E-posta</dt><dd>${order.email}</dd>` : ''}
<dt>Teslimat</dt><dd>${DELIVERY_LABELS[order.delivery_method]}${order.town ? html` · ${order.town}` : ''}</dd>
${order.address_line ? html`<dt>Adres</dt><dd>${order.address_line}</dd>` : ''}
<dt>Ödeme</dt><dd>${payLabel(PAYMENT_LABELS[order.payment_method])}</dd>
${order.notes ? html`<dt>Not</dt><dd>${order.notes}</dd>` : ''}
</dl>
<ul class="orderlines">
${items.map((i) => html`<li><span>${i.name_snapshot} × ${i.qty}<br><small>${i.sku_snapshot ?? ''}${i.sku_snapshot ? ' · ' : ''}birim ${money(ctx, i.unit_price_minor, order.currency)}</small></span>${money(ctx, i.line_total_minor, order.currency)}</li>`)}
<li><span>Teslimat</span>${money(ctx, order.delivery_minor, order.currency)}</li>
<li><span><strong>Toplam</strong></span><strong>${money(ctx, order.total_minor, order.currency)}</strong></li>
</ul>
</div>
<aside class="side-col" aria-labelledby="dur-h">
${
  next.length
    ? html`<form class="formbox" method="post" action="/yonetim/siparisler/${order.id}/durum" data-lock><input type="hidden" name="_csrf" value="${ctx.csrfToken}">
<h2 id="dur-h" class="h-card">Durumu değiştir</h2>
<div class="field"><label for="f-status">Yeni durum</label>
<select id="f-status" name="status" required>${next.map((s) => html`<option value="${s}">${STATUS_LABELS[s]}</option>`)}</select></div>
<div class="form-actions"><button class="btn btn--primary" type="submit" data-busy="Kaydediliyor">Durumu değiştir</button></div>
${formStatus}
</form>`
    : html`<h2 id="dur-h" class="h-card">Durum</h2><p>Bu sipariş kapalı; durum değiştirilemez.</p>`
}
</aside>
</div>`,
    }),
  });
}

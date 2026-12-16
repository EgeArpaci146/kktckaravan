import { html } from '../lib/html.js';
import { layout } from './layout.js';
import { nb, payLabel, content, linkButton, money, pageBand } from './components.js';
import { DELIVERY_LABELS, PAYMENT_LABELS, STATUS_LABELS } from '../services/orders.js';

export function paymentInstruction(ctx, order) {
  const bank = ctx.site.bank;
  let text;
  if (order.payment_method === 'havale') {
    text = bank
      ? html`<p>${payLabel('Havale / EFT')} için hesap bilgileri:</p><ul>${bank.holder ? html`<li>Hesap sahibi: ${bank.holder}</li>` : ''}${bank.bank_name ? html`<li>Banka: ${bank.bank_name}</li>` : ''}${bank.iban ? html`<li>IBAN: ${bank.iban}</li>` : ''}<li>Açıklama: ${order.public_no}</li></ul>`
      : html`<p>Hesap bilgileri sipariş onayında iletilir.</p>`;
  } else if (order.payment_method === 'kapida') {
    text = html`<p>Ödemeyi ürünler adresinize teslim edilirken yaparsınız.</p>`;
  } else {
    text = html`<p>Ödemeyi ürünleri mağazadan teslim alırken yaparsınız.</p>`;
  }
  return html`<div class="prose"><h2>Ödeme</h2>${text}</div>`;
}

// Kalem listesi + toplamlar (takip sayfası): çizgili satırlar.
export function orderSummary(ctx, order, items) {
  return html`<ul class="orderlines">
${items.map((i) => html`<li><span>${nb(i.name_snapshot)} × ${i.qty}</span>${money(ctx, i.line_total_minor, order.currency)}</li>`)}
<li><span>Ara toplam</span>${money(ctx, order.subtotal_minor, order.currency)}</li>
<li><span>Teslimat</span>${money(ctx, order.delivery_minor, order.currency)}</li>
<li><span><strong>Toplam</strong></span><strong>${money(ctx, order.total_minor, order.currency)}</strong></li>
</ul>
<p class="muted">${DELIVERY_LABELS[order.delivery_method]}${order.town ? html` · ${order.town}` : ''} · ${payLabel(PAYMENT_LABELS[order.payment_method])}</p>`;
}

function summaryAside(ctx, order, items) {
  return html`<aside class="side-col" aria-labelledby="ozet-h">
<div class="summary">
<h2 id="ozet-h">Sipariş özeti</h2>
<ul class="summary__lines">${items.map((i) => html`<li><span>${nb(i.name_snapshot)} × ${i.qty}</span>${money(ctx, i.line_total_minor, order.currency)}</li>`)}</ul>
<dl>
<div><dt>Ara toplam</dt><dd>${money(ctx, order.subtotal_minor, order.currency)}</dd></div>
<div><dt>Teslimat</dt><dd>${money(ctx, order.delivery_minor, order.currency)}</dd></div>
<div class="summary__total"><dt>Toplam</dt><dd>${money(ctx, order.total_minor, order.currency)}</dd></div>
</dl>
<p class="note">${DELIVERY_LABELS[order.delivery_method]}${order.town ? html` · ${order.town}` : ''} · ${payLabel(PAYMENT_LABELS[order.payment_method])}</p>
</div>
</aside>`;
}

// data: { order, items, code (sipariş sonrası 15 dk içinde), others: [{ order, code }] (kodu hâlâ geçerli diğer siparişler) }
export function render(ctx, { order, items, code, others = [] }) {
  return layout(ctx, {
    title: 'Siparişiniz alındı',
    description: 'Sipariş numaranız, takip kodunuz ve ödeme yönergesi.',
    head: html`<meta name="robots" content="noindex">`,
    flashInBody: true,
    body: html`
${pageBand({ title: 'Siparişiniz alındı', lead: `Durum: ${STATUS_LABELS[order.status]}. Mağaza siparişi onaylayınca durumu takip sayfasından görebilirsiniz.` })}
${content(
  ctx,
  html`<div class="two-col">
<div class="main-col stack-6">
${
  code
    ? html`<div class="notice notice--ok" role="status"><span>Not alın</span><p>Takip kodu güvenliğiniz için yalnızca sipariş sonrası 15 dakika boyunca gösterilir. Siparişinizi sorgulamak için numarayı ve kodu not alın.</p></div>`
    : html`<div class="notice notice--ok" role="status"><p>Takip kodu güvenliğiniz için yalnızca sipariş sonrası 15 dakika boyunca gösterilir.</p></div>`
}
<div class="fields-2">
<div class="codebox"><span class="codebox__label">Sipariş numarası</span><span class="codebox__value"><strong>${order.public_no}</strong></span></div>
${code ? html`<div class="codebox"><span class="codebox__label">Takip kodu</span><span class="codebox__value"><strong>${code}</strong></span></div>` : ''}
</div>
${others.length ? html`<section aria-labelledby="diger-h"><h2 id="diger-h" class="h-card">Diğer siparişleriniz</h2><ul class="orderlines">${others.map((o) => html`<li><span>${o.order.public_no} · takip kodu</span><strong>${o.code}</strong></li>`)}</ul></section>` : ''}
${paymentInstruction(ctx, order)}
<div class="btn-row">${linkButton('/siparis-takip', 'Siparişi takip et')}${linkButton('/parcalar', 'Parçaları gör', { variant: 'secondary', arrow: false })}</div>
</div>
${summaryAside(ctx, order, items)}
</div>`,
)}`,
  });
}

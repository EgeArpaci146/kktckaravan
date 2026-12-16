import { html, raw } from '../lib/html.js';
import { layout } from './layout.js';
import { content, errorSummary, field, formError, formStatus, hiddenFields, pageBand, formatDateTime } from './components.js';
import { orderSummary, paymentInstruction } from './order-done.js';
import { ORDER_STATUSES, STATUS_LABELS } from '../services/orders.js';

const STEPS = ORDER_STATUSES.filter((s) => s !== 'iptal');

function timeline(order) {
  const at = STEPS.indexOf(order.status);
  if (at < 0) return '';
  return html`<ol class="timeline" aria-label="Sipariş durumu">${STEPS.map((s, i) => html`<li${i < at ? raw(' data-done') : ''}${i === at ? raw(' aria-current="step"') : ''}><span><strong>${STATUS_LABELS[s]}</strong>${i === 0 ? html`<small>${formatDateTime(order.created_at)}</small>` : i === at ? html`<small>Şu an bu aşamada</small>` : ''}</span></li>`)}</ol>`;
}

// data: { form: { values, errors }, result: { order, items } | null }
export function render(ctx, { form, result }) {
  const v = form?.values ?? {};
  const errors = form?.errors ?? {};
  const crumbs = [{ label: 'Sipariş takibi' }];
  return layout(ctx, {
    title: 'Sipariş takibi',
    description: 'Sipariş numaranız ve takip kodunuzla siparişinizin durumunu görün.',
    head: html`<meta name="robots" content="noindex">`,
    flashInBody: true,
    body: result
      ? html`${pageBand({ crumbs, title: `Sipariş ${result.order.public_no}`, lead: `Durum: ${STATUS_LABELS[result.order.status]}. Sipariş tarihi: ${formatDateTime(result.order.created_at)}.` })}
${content(
  ctx,
  html`<div class="two-col"><div class="main-col stack-6">
<h2 id="durum-h" class="h-card">Durum <span class="status" data-s="${result.order.status}">${STATUS_LABELS[result.order.status]}</span></h2>
${timeline(result.order)}
${orderSummary(ctx, result.order, result.items)}
${paymentInstruction(ctx, result.order)}
<p><a class="link" href="/siparis-takip">Başka sipariş sorgula</a></p>
</div></div>`,
)}`
      : html`${pageBand({ crumbs, title: 'Sipariş takibi', lead: 'Sipariş numaranızı ve sipariş sonrası gösterilen takip kodunu yazın.' })}
${content(
  ctx,
  html`<div class="two-col"><div class="main-col stack-6">
<form class="formbox" method="post" action="/siparis-takip" data-lock novalidate>
${hiddenFields(ctx, { spam: false })}
${errorSummary(errors)}
${formError(errors)}
<div class="fields-2">
${field({ name: 'order_no', label: 'Sipariş numarası', value: v.order_no ?? '', errors, required: true, autocomplete: 'off', maxlength: 20 })}
${field({ name: 'code', label: 'Takip kodu', value: v.code ?? '', errors, required: true, autocomplete: 'off', maxlength: 20 })}
</div>
<div class="form-actions"><button class="btn btn--primary" type="submit" data-busy="Aranıyor">Durumu gör</button></div>
${formStatus}
</form>
</div></div>`,
)}`,
  });
}

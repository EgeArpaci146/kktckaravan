import { html } from '../lib/html.js';
import { layout } from './layout.js';
import { nb, content, consentField, field, formError, formStatus, errorSummary, hiddenFields, money, pageBand, payLabel, pickupFee, radioGroup, selectField } from './components.js';
import { formatMoney } from '../lib/money.js';
import { DELIVERY_LABELS, PAYMENT_LABELS, deliveryFee } from '../services/orders.js';

const DELIVERY_DESC = {
  magazadan: 'Hazır olunca mağazadan alırsınız.',
  adrese: 'Ücret ilçeye göre eklenir.',
};
const PAYMENT_DESC = {
  havale: 'Hesap bilgileri sipariş onayında iletilir.',
  kapida: 'Yalnız adrese teslimde.',
  magazada: 'Yalnız mağazadan teslimde.',
};

// data: { cart, form: { values, errors }, orderKey, stockProblems? }
export function render(ctx, { cart, form, orderKey, stockProblems = [] }) {
  const v = form?.values ?? {};
  const errors = form?.errors ?? {};
  const fees = ctx.site.delivery.fees_minor;
  const pickupMinor = ctx.site.delivery.pickup_minor ?? 0;
  // Özet: siparişin toplamıyla aynı kaynak (deliveryFee: config pickup_minor / fees_minor).
  const feeMinor = deliveryFee(ctx.site, v.delivery === 'adrese' ? 'adrese' : 'magazadan', v.town);
  return layout(ctx, {
    title: 'Sipariş',
    description: 'Teslimat ve ödeme biçimini seçip siparişi tamamlayın.',
    head: html`<meta name="robots" content="noindex">`,
    flashInBody: true,
    body: html`
${pageBand({
  crumbs: [{ label: 'Sepet', href: '/sepet' }, { label: 'Sipariş' }],
  title: 'Sipariş',
  lead: 'Teslimat ve ödeme biçimini seçip siparişi tamamlayın.',
})}
${content(
  ctx,
  html`<div class="two-col">
<div class="main-col">
${stockProblems.length ? html`<div class="notice notice--error" role="alert"><span>Stok nedeniyle sipariş verilemedi</span><ul>${stockProblems.map((p) => html`<li>${nb(p.name)}: ${p.reason}</li>`)}</ul></div>` : ''}
<form class="formbox mt-6" method="post" action="/siparis" data-checkout data-lock novalidate>
${hiddenFields(ctx, { spam: true })}
<input type="hidden" name="order_key" value="${orderKey}">
${errorSummary(errors)}
${formError(errors)}
${errors.order_key ? html`<div class="notice notice--error" role="alert"><p>${errors.order_key}</p></div>` : ''}
<fieldset>
<legend>İletişim</legend>
${field({ name: 'name', label: 'Ad soyad', value: v.name ?? '', errors, required: true, autocomplete: 'name', maxlength: 80 })}
<div class="fields-2">
${field({ name: 'phone', label: 'Telefon', type: 'tel', value: v.phone ?? '', errors, required: true, autocomplete: 'tel', inputmode: 'tel', maxlength: 25 })}
${field({ name: 'email', label: 'E-posta', type: 'email', value: v.email ?? '', errors, autocomplete: 'email', inputmode: 'email', maxlength: 120 })}
</div>
</fieldset>
${radioGroup({ name: 'delivery', legend: 'Teslimat', value: v.delivery ?? 'magazadan', errors, options: Object.entries(DELIVERY_LABELS).map(([value, label]) => ({ value, label: value === 'adrese' ? `${label} (ücret ilçeye göre)` : html`${label} (${pickupFee(ctx)})`, desc: DELIVERY_DESC[value], ...(value === 'magazadan' ? { feeMinor: pickupMinor } : {}) })) })}
<div class="stack-5" data-delivery-fields>
${field({ name: 'address', label: 'Adres (yalnızca adrese teslimatta gerekli)', type: 'textarea', value: v.address ?? '', errors, maxlength: 200, rows: 3, markOptional: false, autocomplete: 'street-address' })}
${selectField({ name: 'town', label: 'İlçe (yalnızca adrese teslimatta gerekli)', value: v.town ?? '', errors, required: false, placeholder: 'Seçin', autocomplete: 'address-level2', options: Object.entries(fees).map(([town, fee]) => ({ value: town, label: `${town} (${formatMoney(fee, 'TRY')})`, feeMinor: fee })) })}
</div>
${radioGroup({ name: 'payment', legend: 'Ödeme', value: v.payment ?? 'havale', errors, options: Object.entries(PAYMENT_LABELS).map(([value, label]) => ({ value, label: payLabel(label), desc: PAYMENT_DESC[value] })) })}
<p class="note">Sitede kart bilgisi alınmaz. Mağazada ödeme yalnızca mağazadan teslimle, kapıda ödeme yalnızca adrese teslimatla seçilebilir.</p>
${field({ name: 'notes', label: 'Sipariş notu', type: 'textarea', value: v.notes ?? '', errors, maxlength: 500, rows: 3 })}
${consentField({ label: html`<a href="/gizlilik">Gizlilik bildirimini</a> ve <a href="/kosullar">teslimat ve ödeme koşullarını</a> okudum, kabul ediyorum.`, checked: !!v.consent, errors })}
<div class="form-actions"><button class="btn btn--primary" type="submit" data-busy="Sipariş veriliyor">Siparişi ver</button></div>
${formStatus}
</form>
</div>
<aside class="side-col" aria-labelledby="ozet-h">
<div class="summary" data-sum data-subtotal-minor="${cart.subtotal}">
<h2 id="ozet-h">Sipariş özeti</h2>
<ul class="summary__lines">${cart.lines.map((l) => html`<li><span>${nb(l.product.name)} × ${l.qty}</span>${money(ctx, l.lineTotal, l.product.currency)}</li>`)}</ul>
<dl>
<div><dt>Ara toplam</dt><dd>${money(ctx, cart.subtotal, 'TRY')}</dd></div>
<div><dt>Teslimat</dt><dd data-sum-delivery>${feeMinor === null ? 'İlçeye göre' : feeMinor === 0 ? pickupFee(ctx, { capital: true }) : money(ctx, feeMinor, 'TRY')}</dd></div>
<div class="summary__total"><dt>Toplam</dt><dd data-sum-total>${feeMinor === null ? html`${money(ctx, cart.subtotal, 'TRY')} + teslimat` : money(ctx, cart.subtotal + feeMinor, 'TRY')}</dd></div>
</dl>
<p class="note"><a class="link" href="/sepet">Sepeti düzenle</a></p>
</div>
</aside>
</div>`,
)}`,
  });
}

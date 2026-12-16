import { html, raw } from '../lib/html.js';
import { layout } from './layout.js';
import { consentField, content, errorSummary, field, formError, formStatus, hiddenFields, pageBand, telHref, whatsappHref } from './components.js';

// data: { form: { values, errors } }
export function render(ctx, { form }) {
  const v = form?.values ?? {};
  const errors = form?.errors ?? {};
  const s = ctx.site;
  const tel = telHref(s.phone);
  const wa = whatsappHref(s.whatsapp);
  const assumedHours = s.hours?.assumed ? raw(' data-assumed="true"') : '';
  return layout(ctx, {
    title: 'İletişim',
    description: `${s.name} ile iletişime geçin.`,
    flashInBody: true,
    body: html`
${pageBand({
  crumbs: [{ label: 'İletişim' }],
  title: 'İletişim',
  lead: 'Mesajınızı bırakın; mağaza sizi telefonla arar.',
})}
${content(
  ctx,
  html`<div class="two-col">
<div class="main-col">
<form class="formbox" method="post" action="/iletisim" data-lock novalidate>
${hiddenFields(ctx, { spam: true })}
${errorSummary(errors)}
${formError(errors)}
${field({ name: 'name', label: 'Ad soyad', value: v.name ?? '', errors, required: true, autocomplete: 'name', maxlength: 80 })}
<div class="fields-2">
${field({ name: 'phone', label: 'Telefon', type: 'tel', value: v.phone ?? '', errors, required: true, autocomplete: 'tel', inputmode: 'tel', maxlength: 25 })}
${field({ name: 'email', label: 'E-posta', type: 'email', value: v.email ?? '', errors, autocomplete: 'email', inputmode: 'email', maxlength: 120 })}
</div>
${field({ name: 'message', label: 'Mesajınız', type: 'textarea', value: v.message ?? '', errors, required: true, maxlength: 1000, rows: 6 })}
${consentField({ label: html`<a href="/gizlilik">Gizlilik bildirimini</a> okudum; bilgilerimin mesajıma yanıt vermek için kullanılmasını kabul ediyorum.`, checked: !!v.consent, errors })}
<div class="form-actions"><button class="btn btn--primary" type="submit" data-busy="Gönderiliyor">Mesajı gönder</button></div>
${formStatus}
</form>
</div>
<aside class="side-col" aria-label="Mağaza bilgisi">
<div class="visit visit--cols">
<div class="visit__col"><p class="t-label">Konum</p><address class="visit__address">${s.region}${s.district ? html`, ${s.district}` : ''}${s.street ? html`, ${s.street}` : ''}</address>
${s.phone ? html`<p>Telefon: ${tel ? html`<a href="${tel}">${s.phone}</a>` : s.phone}</p>` : ''}${wa ? html`<p>WhatsApp: <a href="${wa}">${s.whatsapp}</a></p>` : ''}${s.email ? html`<p>E-posta: ${s.email}</p>` : ''}</div>
${s.hours?.rows?.length ? html`<div class="visit__col"><p class="t-label">Çalışma saatleri</p><dl class="hours"${assumedHours}>${s.hours.rows.map((r) => html`<dt>${r.days}</dt><dd>${r.time}</dd>`)}</dl></div>` : ''}
</div>
</aside>
</div>`,
)}`,
  });
}

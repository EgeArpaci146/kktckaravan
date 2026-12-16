import { html, raw } from '../../lib/html.js';
import { layout } from '../layout.js';
import { adminPage, formatDateTime } from '../components.js';
import { INQUIRY_STATUSES, INQUIRY_LABELS, INQUIRY_TRANSITIONS, INQUIRY_KINDS } from '../../services/inquiries.js';

export function render(ctx, { inquiries, status, error }) {
  return layout(ctx, {
    title: 'Talepler',
    view: 'admin',
    flashInBody: true,
    body: adminPage(ctx, {
      heading: 'Talepler',
      inner: html`${error ? html`<div class="notice notice--error" role="alert"><p>${error}</p></div>` : ''}
<div class="filterbar"><form method="get" action="/yonetim/talepler"><div class="field field--sort"><label for="f-durum">Durum</label>
<select id="f-durum" name="durum"><option value="">Hepsi</option>${INQUIRY_STATUSES.map((s) => html`<option value="${s}"${s === status ? raw(' selected') : ''}>${INQUIRY_LABELS[s]}</option>`)}</select></div>
<button class="btn btn--secondary" type="submit">Filtrele</button></form></div>
${
  inquiries.length
    ? html`<div class="table-wrap"><table class="table"><caption class="sr-only">Talepler, en yenisi üstte</caption><thead><tr><th scope="col">Tür</th><th scope="col">Kişi</th><th scope="col">Telefon</th><th scope="col">Mesaj</th><th scope="col">Durum</th><th scope="col">Tarih</th><th scope="col">İşlem</th></tr></thead><tbody>${inquiries.map(
        (i) => html`<tr>
<th scope="row" data-label="Tür">${INQUIRY_KINDS[i.kind]}${i.product_name ? html`: ${i.product_name}` : ''}</th>
<td data-label="Kişi">${i.name}${i.email ? html`<br>${i.email}` : ''}</td><td data-label="Telefon">${i.phone}</td><td data-label="Mesaj">${i.message ?? ''}</td><td data-label="Durum"><span class="status" data-s="${i.status}">${INQUIRY_LABELS[i.status]}</span></td><td data-label="Tarih">${formatDateTime(i.created_at)}</td>
<td data-label="İşlem">${INQUIRY_TRANSITIONS[i.status].map(
          (to) => html`<form method="post" action="/yonetim/talepler/${i.id}/durum"><input type="hidden" name="_csrf" value="${ctx.csrfToken}"><input type="hidden" name="status" value="${to}"><button class="btn btn--secondary btn--sm" type="submit" aria-label="${INQUIRY_LABELS[to]} olarak işaretle: ${i.name}">${INQUIRY_LABELS[to]} olarak işaretle</button></form>`,
        )}</td></tr>`,
      )}</tbody></table></div>`
    : html`<p>Talep yok.</p>`
}`,
    }),
  });
}

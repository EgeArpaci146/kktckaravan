import { html, raw } from '../lib/html.js';
import { formatMoney } from '../lib/money.js';
import { layout } from './layout.js';
import { content, layoutShell, pageBand, pagesCard, payLabel, pickupFee } from './components.js';

const bandPhoto = raw(
  '<img data-slot="ziyaret" src="/assets/img/kk-ziyaret-4x3-960.webp" srcset="/assets/img/kk-ziyaret-4x3-480.webp 480w, /assets/img/kk-ziyaret-4x3-960.webp 960w, /assets/img/kk-ziyaret-4x3-1440.webp 1440w, /assets/img/kk-ziyaret-4x3-1920.webp 1920w" sizes="(max-width: 1023px) 420px, 384px" width="1440" height="1080" alt="Çimde yan yana park etmiş çekme karavanlar" fetchpriority="high" decoding="async" data-source="stand-in" data-subject="ziyaret">',
);

// Ödeme yönteminin hangi teslimde seçilebildiği (checkout kuralı ile aynı): sabit metin.
const PAYMENT_NOTES = {
  havale: ['İki teslimde de', 'Hesap bilgileri sipariş onayında iletilir.'],
  kapida: ['Adrese teslimde', 'Teslimat sırasında ödersiniz.'],
  magazada: ['Mağazadan teslimde', 'Parçayı alırken ödersiniz.'],
};

// data: { hours: { assumed, rows: [{ days, time }] },
//         delivery: { assumed, pickupMinor, towns: [{ name, feeMinor }] },
//         payments: [{ value: 'havale'|'kapida'|'magazada', label }] }
export function render(ctx, { hours, delivery, payments }) {
  const s = ctx.site;
  const assumedHours = hours.assumed ? raw(' data-assumed="true"') : '';
  const assumedDelivery = delivery.assumed ? raw(' data-assumed="true"') : '';
  const fee = (minor) => (minor === 0 ? 'ücretsiz' : formatMoney(minor, 'TRY'));
  const towns = delivery.towns.length;
  const main = html`<div class="block"><h2>Çalışma saatleri</h2>
<dl class="hours"${assumedHours}>${hours.rows.map((r) => html`<dt>${r.days}</dt><dd>${r.time}</dd>`)}</dl></div>
<div class="block"><h2>Teslim</h2>
<p>Mağazadan teslim: ${pickupFee(ctx)}. Adrese teslimde ücret ilçeye göre:</p>
<dl class="fees fees--wide"${assumedDelivery}>${delivery.towns.map((t) => html`<div><dt>${t.name}</dt><dd>${fee(t.feeMinor)}</dd></div>`)}</dl></div>
<div class="block"><h2>Ödeme</h2>
<ul class="rows">${payments.map((p) => html`<li><span class="rows__name">${payLabel(p.label)}</span>${PAYMENT_NOTES[p.value] ? html`<span class="rows__value">${PAYMENT_NOTES[p.value][0]}</span><p class="muted">${PAYMENT_NOTES[p.value][1]}</p>` : ''}</li>`)}</ul>
<p class="muted">Sitede kart bilgisi alınmaz.</p></div>
<div class="block"><h2>Sık sorulanlar</h2>
<div class="qa">
<details><summary>Karavanı görmek için ne yapmalıyım?</summary><p>Karavan sayfasındaki formdan talep bırakın; mağaza sizi arar. <a class="link" href="/karavanlar">Tüm karavanlar</a></p></details>
<details><summary>Karavanı sepetle alabilir miyim?</summary><p>Hayır. Karavanlar için talep bırakılır, fiyatlar sterlindir. Parçalar sepetle sipariş edilir.</p></details>
<details><summary>Kartla ödeyebilir miyim?</summary><p>Sitede kart bilgisi alınmaz. Ödeme ${payments.map((p) => payLabel(p.label.toLocaleLowerCase('tr'))).join(', ')} biçiminde yapılır.</p></details>
<details><summary>Siparişimi nasıl takip ederim?</summary><p>Sipariş numaranız ve takip kodunuzla <a class="link" href="/siparis-takip">Sipariş takibi</a> sayfasından durumu görürsünüz.</p></details>
</div></div>`;
  return layout(ctx, {
    title: 'Ziyaret',
    description: `${s.name}: çalışma saatleri, mağazadan teslim, adrese teslimat ve ödeme.`,
    flashInBody: true,
    body: html`
${pageBand({
  crumbs: [{ label: 'Ziyaret' }],
  title: 'Ziyaret bilgileri',
  lead: `${[s.district, s.street].filter(Boolean).map((x) => `${x}. `).join('')}Karavanları mağazada görün; parçaları mağazadan alın${towns ? ` ya da ${towns} ilçeye teslim isteyin` : ''}.`,
  chips: [...(towns ? [`${towns} ilçeye teslimat`] : []), ...payments.map((p) => payLabel(p.label))],
  photo: bandPhoto,
})}
${content(ctx, layoutShell(main, pagesCard(ctx)))}`,
  });
}

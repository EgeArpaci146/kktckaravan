import { html } from '../lib/html.js';
import { layout } from './layout.js';
import { content, pageBand, payLabel, pickupFee } from './components.js';

// sections: [{ id (sabit), title, body }]; içindekiler yan sütunda bağlantı olarak.
function legalPage(ctx, { title, description, crumb, lead, sections }) {
  return layout(ctx, {
    title,
    description,
    flashInBody: true,
    body: html`
${pageBand({ crumbs: [{ label: crumb }], title, lead })}
${content(
  ctx,
  html`<div class="two-col">
<div class="main-col prose">
${sections.map((s) => html`<h2 id="${s.id}">${s.title}</h2>${s.body}`)}
</div>
<aside class="side-col" aria-label="İçindekiler">
<p class="t-label">Bu sayfada</p>
<ul class="prose mt-3">${sections.map((s) => html`<li><a href="#${s.id}">${s.title}</a></li>`)}</ul>
</aside>
</div>`,
)}`,
  });
}

export function renderPrivacy(ctx) {
  const s = ctx.site;
  return legalPage(ctx, {
    title: 'Gizlilik bildirimi',
    description: `${s.name} gizlilik bildirimi.`,
    crumb: 'Gizlilik',
    lead: 'Siteyi kullanırken hangi bilgilerin alındığını burada okuyabilirsiniz.',
    sections: [
      { id: 'alinan', title: 'Hangi bilgiler alınır', body: html`<p>Sipariş verirken ad, telefon, isteğe bağlı e-posta ve yalnızca adrese teslimatta adres alınır. Karavan talebi ve iletişim formunda ad, telefon, isteğe bağlı e-posta ve mesajınız alınır.</p>` },
      { id: 'kullanim', title: 'Ne için kullanılır', body: html`<p>Bilgileriniz yalnızca siparişinizi ya da talebinizi yerine getirmek ve sizinle iletişim kurmak için kullanılır. Reklam, izleme ya da analitik amacıyla kullanılmaz ve üçüncü kişilerle paylaşılmaz.</p>` },
      { id: 'kart', title: 'Kart bilgisi', body: html`<p>Bu sitede kart bilgisi alınmaz, işlenmez ve saklanmaz.</p>` },
      { id: 'cerez', title: 'Çerezler', body: html`<p>Yalnızca zorunlu çerezler kullanılır: sepetinizi ve form güvenliğini sürdüren bir oturum çerezi. Yönetici girişi ayrı bir oturum çerezi kullanır. Reklam ya da izleme çerezi yoktur.</p>` },
      { id: 'ip', title: 'IP adresi', body: html`<p>IP adresiniz saklanmaz; kötüye kullanımı sınırlamak için yalnızca geri çevrilemez bir özeti tutulur.</p>` },
      { id: 'yazi-tipleri', title: 'Yazı tipleri', body: html`<p>Sayfalar, yazı tiplerini Google Fonts hizmetinden yükleyebilir; bu istek tarayıcınızın IP adresini Google'a iletir.</p>` },
      { id: 'haklar', title: 'Haklarınız', body: html`<p>Bilgilerinizin silinmesini ya da düzeltilmesini istemek için ${s.name} ile iletişime geçebilirsiniz: <a href="/iletisim">İletişim</a>.</p>` },
    ],
  });
}

export function renderTerms(ctx) {
  const s = ctx.site;
  return legalPage(ctx, {
    title: 'Teslimat ve ödeme koşulları',
    description: `${s.name} teslimat ve ödeme koşulları.`,
    crumb: 'Koşullar',
    lead: 'Karavan ve parça siparişinde teslimat, ödeme ve iade koşulları.',
    sections: [
      { id: 'karavanlar', title: 'Karavanlar', body: html`<p>Karavanlar çevrimiçi satılmaz. Teklif ya da rezervasyon talebi bırakırsınız; mağaza sizi arar. Karavan fiyatları sterlin (GBP) olarak gösterilir.</p>` },
      { id: 'parcalar', title: 'Parçalar', body: html`<p>Parçalar sepetle sipariş edilir; fiyatlar Türk lirası (TRY) olarak gösterilir. Sipariş verdiğinizde stok sizin için ayrılır. Mağaza siparişi onaylar ve hazırlar.</p>` },
      {
        id: 'odeme',
        title: 'Ödeme',
        body: html`<ul>
<li>${payLabel('Havale / EFT')}: hesap bilgileri sipariş onayında iletilir.</li>
<li>Kapıda ödeme: yalnızca adrese teslimatta seçilebilir.</li>
<li>Mağazada ödeme: yalnızca mağazadan teslimde seçilebilir.</li>
</ul>
<p>Sitede kart bilgisi alınmaz.</p>`,
      },
      {
        id: 'teslimat',
        title: 'Teslimat',
        body: html`<p>Mağazadan teslimde teslimat ücreti: ${pickupFee(ctx)}. Adrese teslimat ücretleri ve ödeme yöntemleri için <a href="/ziyaret">Ziyaret bilgileri</a> sayfasına bakın.</p>`,
      },
      { id: 'iade', title: 'İptal, iade ve değişim', body: html`<p>İptal, iade ve değişim koşulları için mağazayla iletişime geçin: <a href="/iletisim">İletişim</a>. Teslim edilmemiş bir sipariş iptal edildiğinde ürünler stoğa geri döner.</p>` },
    ],
  });
}

// Atıf bağlantısı izin listesi (sabit önek): başka hiçbir adres bağlantı olarak çizilmez.
const CREDIT_URL = /^https:\/\/(?:commons\.wikimedia\.org\/[A-Za-z0-9_%:./()-]{1,300}|www\.pexels\.com\/photo\/[a-z0-9-]{1,200}\/)$/;
const PEXELS_LICENSE_URL = 'https://www.pexels.com/license/';

export function renderPhotoCredits(ctx) {
  const credits = Array.isArray(ctx.site.photo_credits) ? ctx.site.photo_credits : [];
  return layout(ctx, {
    title: 'Fotoğraf kaynakları',
    flashInBody: true,
    body: html`
${pageBand({ crumbs: [{ label: 'Fotoğraf kaynakları' }], title: 'Fotoğraf kaynakları', lead: 'Sitedeki fotoğrafların sahipleri ve lisansı.' })}
${content(
  ctx,
  html`<div class="two-col"><div class="main-col prose">
${
  credits.length
    ? html`<ul>${credits.map(
        (c) => html`<li>${c.title}${c.author ? html`, ${c.author}` : ''}${c.license ? html` · ${c.license}` : ''}${typeof c.url === 'string' && CREDIT_URL.test(c.url) ? html` · <a href="${c.url}" rel="noopener noreferrer">Kaynak</a>` : ''}</li>`,
      )}</ul>
<p>Fotoğraflar <a href="${PEXELS_LICENSE_URL}" rel="noopener noreferrer">Pexels Lisansı</a> kapsamında kullanılmıştır.</p>`
    : html`<p>Şu anda atıf gerektiren fotoğraf yok.</p>`
}
</div></div>`,
)}`,
  });
}

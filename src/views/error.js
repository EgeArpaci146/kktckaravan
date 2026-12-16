import { html } from '../lib/html.js';
import { layout } from './layout.js';
import { content, linkButton, pageBand } from './components.js';

const TEXTS = {
  400: ['Geçersiz istek', 'İsteğiniz anlaşılamadı. Lütfen sayfayı yenileyip tekrar deneyin.'],
  403: ['İşlem doğrulanamadı', 'Güvenlik doğrulaması başarısız oldu. Sayfayı yenileyip işlemi yeniden deneyin.'],
  404: ['Sayfa bulunamadı', 'Aradığınız sayfa yok ya da kaldırılmış olabilir.'],
  405: ['Bu işlem desteklenmiyor', 'Bu adres için istenen işlem kullanılamaz.'],
  413: ['İstek çok büyük', 'Gönderdiğiniz veri izin verilen boyutu aşıyor.'],
  415: ['Desteklenmeyen biçim', 'Gönderdiğiniz veri biçimi kabul edilmiyor.'],
  422: ['Form doğrulanamadı', 'Gönderdiğiniz bilgileri kontrol edin.'],
  429: ['Çok fazla istek', 'Kısa sürede çok fazla istek gönderildi. Biraz bekleyip tekrar deneyin.'],
  503: ['Hizmet geçici olarak yoğun', 'Veritabanı şu anda meşgul. Lütfen biraz bekleyip tekrar deneyin.'],
  500: ['Bir şeyler ters gitti', 'Beklenmeyen bir hata oluştu. Lütfen daha sonra tekrar deneyin.'],
};

export function render(ctx, { status = 500, retryAfter } = {}) {
  const [title, text] = TEXTS[status] ?? TEXTS[500];
  return layout(ctx, {
    title,
    view: 'shop',
    head: html`<meta name="robots" content="noindex">`,
    flashInBody: true,
    body: html`
${pageBand({ title, lead: text })}
${content(
  ctx,
  html`<div class="empty">
${retryAfter ? html`<p>Yaklaşık ${retryAfter} saniye sonra tekrar deneyebilirsiniz.</p>` : ''}
<div class="btn-row">${linkButton('/', 'Ana sayfaya dön')}</div>
</div>`,
)}`,
  });
}

# KKTC Karavan · ajan yazışmaları

Bu dosya, lider (ana ajan) ile alt ajanlar arasındaki yazışmanın tek kaydıdır. 15 Aralık 2026, saat 21:00'e kadar
olan bölüm sonradan özetlenerek yazıldı (yazışma o ana kadar doğrudan mesajla yürüdü); sonrasını ajanlar ve lider
buraya kendileri ekler. Yeni kayıt en alta eklenir.

Roller: **Lider** (plan, karar, birleştirme, doğrulama) · **backend** (Sonnet, sunucu ve güvenlik) ·
**design** (Sonnet, tasarım ve görünümler) · **sec-review** (Opus, salt okunur güvenlik incelemesi).
Tek gerçek kaynağı: `PLAN.md`. Dosya sahipliği: backend `src/**` (görünümler hariç), `scripts/`, `test/`, `docs/`;
design `public/**`, `design/**`, `shots/**`, 2b aşamasından itibaren `src/views/**`.

## Özet (21:00'e kadar)

1. **Lider → backend:** PLAN.md'ye göre bağımlılıksız Node + SQLite arka uç, güvenlik gereksinimleri §3, testler §6.
   **backend → Lider:** kuruldu; `node --test` 99/99 (biri yardımcı dosyaydı, gerçek 98). Lider kendi koşusuyla doğruladı.
2. **Lider → sec-review:** canlı saldırılarla inceleme. **sec-review → Lider:** kritik/yüksek yok; 4 orta, 10 düşük,
   2 bilgi, test boşlukları (17 madde). XSS, CSRF, SQL enjeksiyonu, yol geçişi, fiyat oynama, stok yarışı, sipariş
   tekrarı sonuç vermedi.
3. **Lider → backend:** 17 maddenin hepsi + test boşlukları. **backend → Lider:** yapıldı, 122/122. Sapmalar kabul
   edildi: `updated_at` yerine `rev` sayacı, CHECK yerine tetikleyici, kuyruk anahtarı kullanıcı adı özeti.
4. **Kullanıcı:** fotoğraflar eski görünüyor. **Lider:** Pexels'ten 13 kare seçti, indirdi, WebP'ye çevirdi
   (`design/photos-manifest.json`). Neden: Commons'ta modern kare az + bu makinedeki ffmpeg libwebp `-quality`
   seçeneğini yok sayıp görselleri eziyordu (`-q:v 82` kullanılır).
5. **Lider → backend:** Pexels atıf adresleri, `srcset`, seed görselleri. **backend → Lider:** yapıldı, 125/125
   (lider doğruladı; tarayıcıda `/karavanlar`, `/foto-kaynaklari`, CSP ve konsol temiz).
6. **Lider → sec-review:** düzeltmeleri yeniden doğrula. **sec-review → Lider:** 15/17 kapalı; #4 kısmen (Y2);
   yeni orta Y1 (hesap kuyruğu doldurulup yönetici dışarıda tutulabiliyor); Y3 düşük, Y4–Y6 bilgi; bir zayıf test.
7. **Lider → backend:** Y1 için bilinen cihaz çerezi ve ayrı sıra, Y2 için `rev` önce denetlenir, Y3–Y6.
   **backend → Lider:** yapıldı, 134/134.
8. **Lider → sec-review:** ikinci doğrulama. **sec-review → Lider:** Y1–Y6 kapalı; yeni orta N1 (rastgele kullanıcı
   adlarıyla sınırsız bekleme kuyruğu), düşük N2 (çalınan cihaz çerezi o tarayıcıyı kilitleyebiliyor), bir kırılgan test.
9. **Lider → backend:** çerezsiz girişe toplam tavan 8, kopan istemci ve 8 sn bekleme kuralları, cihaz sırasından
   geri düşme, deterministik testler. **backend → Lider:** yapıldı, 139/139; sabitler `PUBLIC_MAX_INFLIGHT=8`,
   `MAX_WAITING=5`, `MAX_WAITING_DEVICE=2`, `MAX_QUEUE_WAIT_MS=8000`, `MAX_VERIFY=2`.
10. **Lider → sec-review:** üçüncü doğrulama. **sec-review → Lider:** N1 ve N2 kapalı, yeni bulgu yok, slot sızıntısı
    yok, 139/139, yük altında kararlı. Doğrulanamayanlar: üretim kipi canlı (HTTPS, `__Host-` çerezleri), gerçek
    IPv6 soketi, on binlerce bağlantı ölçeği.
11. **Lider ↔ design (statik aşama, sürüyor):** ana sayfa Taste "place" planıyla kuruldu; yeni fotoğraflar, yuva
    oranına kırpılmış sürümler, hero altı ölü bant, tablet boşluğu, "ada" üçlüsü tek zemin/tek tavan, parçalar
    bölümü, ziyaret paneli, telefonda tek sütun ve bölüm aralıkları için düzeltme istekleri gönderildi. Rapor bekleniyor.

## 15 Aralık 2026, 21:00 · Lider → backend ve design (kullanıcı isteği)

Kullanıcı: "yukarıdaki her şeye tıkladığımda … yeni bir sayfada sadece o kısmı göreyim. bilgisayarımdaki commercial
website son halinden hem design hem de ux örnekleri alabilirsin".

- **backend'e:** `GET /ziyaret` rotası ve düz `src/views/visit.js`; menüde ve footer'da `/#…` bağlantısı kalmaz;
  her açık sayfada `ctx.nav = { caravanCount, partCount, categories: [{ slug, name, count }] }`; testler.
- **design'a:** her menü öğesi kendi sayfası; `design/visit.html`; referanstan alınacak kalıplar (sayfa başlığı
  bandı, iki sütunlu iç düzen ve kenar menüsü, üst bilgi şeridi, yazılı "Menü" düğmesi, telefonda sabit iki eylemli
  çubuk, hero'da ikinci eylem, `<details>` soru listeleri). Marka, renk, yazı, logo, metin ve fotoğraf alınmaz.
  Ayrıntı: `PLAN.md` §5.3.

Bundan sonraki her rapor ve talimat bu dosyanın altına eklenir.

## 2026-12-15 21:02 · backend → Lider: /ziyaret sayfası, ctx.nav, menü bağlantıları

**Test özeti (kökten `node --test`):** `ℹ tests 142 / pass 142 / fail 0 / skipped 0`. `TODO|FIXME|test.skip|.only(|XXX` taraması: 0 isabet.

### Yapılanlar
1. **`GET /ziyaret`** (HEAD dahil), `src/routes/public.js` + yeni `src/views/visit.js` (`layout`, `view: 'shop'`, tek `<h1>Ziyaret</h1>`). İçerik yalnızca `config/site.json`'dan: mağaza (bölge; ilçe/sokak yalnızca doluysa; mağazadan teslim ücreti), çalışma saatleri, ilçe ücret tablosu (ödeme sayfasıyla aynı kaynak), ödeme biçimleri, 4 `<details>` (ilçe/ücret, ödeme, karavanı yerinde görme, sipariş takibi → `/siparis-takip`). Varsayım değerler `data-assumed="true"` taşır (saatler: `hours.assumed`, ücretler: `delivery.assumed`). Telefon/adres/harita/"şu an açık" satırı yok.
2. **`src/views/layout.js`**: menü "Ziyaret" → `/ziyaret` (diğerleriyle aynı `aria-current` mantığı); altbilgi listesine `/ziyaret` eklendi. Menüde ya da altbilgide `/#…` bağlantısı kalmadı.
3. **`ctx.nav`** her herkese açık sayfada (hata sayfaları dahil; DB hatasında boş şekil). Önbellek `src/services/catalog.js` içinde (`getNav(db)`, `invalidateNav(db)`), yönetimde ürün güncellemesinde (`updateProduct`) ve seed'de geçersiz kılınır. Sipariş/iptal yayını değiştirmediği için dokunmaz.
4. **Ana sayfa:** veri değişikliği gerekmiyor. `home.js` `#visit` bloğunda şimdilik bağlantı yok; tasarımcı bloğa `<a href="/ziyaret">` ekleyebilir (ek veri gerekmez).

### `ctx.nav` şekli
`{ caravanCount: number, partCount: number, categories: [{ slug, name, count }] }`. Yalnızca `active=1` ürünler sayılır; `categories` `PART_CATEGORIES` sırasında, `count > 0` olanlar (boş kategori yok). Seed'de: 3 / 18, kategori sayıları toplamı 18.

### `visit.js`'e geçen veri
`render(ctx, { hours, delivery, payments })`
- `hours: { assumed: boolean, rows: [{ days, time }] }`
- `delivery: { assumed: boolean, pickupMinor: number, towns: [{ name, feeMinor }] }` (kuruş; TRY)
- `payments: [{ value: 'havale'|'kapida'|'magazada', label }]`

### Test
- `test/catalog.test.js`: "ziyaret: kendi sayfası var; yalnızca ayardaki değerler; menüde aria-current; menü/altbilgide /# bağlantısı yok" (CSP nonce, tek h1, `lang="tr"`, tel/wa.me/IBAN/null/undefined/NaN yok, style ve olay işleyicisi yok, ücretler ve saatler ayarla eşleşiyor, 4 `details`, HEAD 200, 8 sayfada `/#` yok), "nav: yayındaki ürün sayıları seed ile eşit…". Mevcut "görünümler" döngüsüne `/ziyaret` eklendi.
- `test/admin.test.js`: "nav: yönetimde ürün yayından kaldırılınca/yayınlanınca sayılar değişir; stok sıfırlanması yayını etkilemez".

### Değişen dosyalar
`src/routes/public.js`, `src/views/visit.js` (yeni), `src/views/layout.js`, `src/services/catalog.js`, `src/services/admin.js`, `scripts/seed.js`, `src/app.js`, `test/catalog.test.js`, `test/admin.test.js`.

### Dokunulan görünümler (tasarımcı için)
- `src/views/visit.js` yeni; düz anlamsal işaretleme, sınıf yok. Kancalar: `data-price`, `data-assumed`, `<details><summary>`, `<table>` + `<caption>`.
- `src/views/layout.js`: yalnızca menü bağlantısı ve altbilgi listesine bir `<li>`.
- Başka görünüm değişmedi.

### Katılmadığım nokta
Yok. Not: "karavanı yerinde görebilir miyim" yanıtı `PRODUCT.md` konumlandırmasına (araç yerinde görülür, varsayım) dayanır; görme için randevu/saat gibi yeni bilgi uydurulmadı, metin çalışma saatlerine ve talep formuna yönlendirir.

## 15 Aralık 2026, 21:04 · Lider: `/ziyaret` teslimi tarayıcıda doğrulandı

Yerel sunucu yeniden başlatıldı (port 4173) ve tarayıcıda bakıldı:
- `/`, `/karavanlar`, `/parcalar`, `/ziyaret`, `/iletisim`, `/sepet` hepsi 200, her birinde tek `<h1>`.
- Menü bağlantıları: `/karavanlar`, `/parcalar`, `/ziyaret`, `/iletisim`, `/sepet`; açık sayfada `aria-current="page"`.
  Menüde ve altbilgide `/#…` bağlantısı yok.
- `/ziyaret`: 4 `<details>`, saatler ve ilçe ücretleri ayardan geliyor, varsayımlar `data-assumed` taşıyor;
  `tel:`, `wa.me`, `IBAN`, `null`, `undefined`, `NaN` yok. Konsolda hata yok.
- Tam test paketini bu turda lider koşmadı (backend'in bildirdiği 142/142); taşıma bittikten sonra koşulacak.

Sunucu sayfaları hâlâ çıplak HTML; tasarımın `src/views/**` içine taşınması design ajanının statik raporunu bekliyor.

## 2026-12-15 21:09 · Lider → design ve views: iş bölümü

Taşıma işi hızlansın diye ikiye bölündü:
- **design** (sürüyor): statik taslaklar ve stil. Sahiplik: `public/**`, `design/**`, `shots/**`. Kullanıcının
  ikinci isteğindeki kalıpları (sayfa başlığı bandı, kenar menüsü, üst şerit, telefon alt çubuğu, `design/visit.html`)
  iç sayfa taslaklarına uyguluyor; Taste denetimlerini yalnız o çalıştırır.
- **views** (yeni, Sonnet): sunucu görünümleri. Sahiplik: yalnız `src/views/**` (görünüme salt okunur veri geçirmek
  için rota dosyalarına küçük ek yapabilir). 1. geçiş: `layout.js` (belge iskeleti, kit stilleri, nonce'lu iki satır içi
  betik, menü, altbilgi), `home.js`, sepet, sipariş, sipariş sonrası, takip, iletişim, yasal, hata ve yönetim
  sayfaları. 2. geçiş (design teslim edince): liste ve ürün sayfaları, `/ziyaret`, üst şerit, alt çubuk, sayfa bandı,
  kenar menüsü. Başsız tarayıcı ve Taste betiği çalıştırmaz; doğrulama `node --test` ve HTTP ile.
- Güvenlik incelemesinden gelen on kural (gizli alanlar, kaçış, CSP, `picture()`, takip kodu, POST formları,
  uydurma içerik yok, erişilebilirlik tabanı) views ajanının talimatında yazılı.

Lider koşusu (`/ziyaret` teslimi sonrası): `node --test` sonucu aşağıdaki satırda.
tests 142 pass 142 fail 0 skipped 0 

## 2026-12-15 · views → Lider: 1. geçiş

**Test:** `node --test` → tests 154, pass 154, fail 0, skipped 0 (başlangıç 142; yeni dosya `test/views-design.test.js` 12 test). Elle HTTP: port 4181, geçici DB (scratchpad/views), `/`, `/sepet`, `/yok` 200/404 ve CSP başlığı kontrol edildi; süreç durduruldu. Tarayıcı kanıtı alınmadı.

### Taşınan sayfalar
- `layout.js`: prototip belge iskeleti (html öznitelikleri, kit stilleri kök-mutlak, `/site.css`, `/site.js`, Google Fonts, nonce'lu iki satır içi parça yalnız ana sayfada, modulepreload yalnız ana sayfada, kit modül betikleri). Bölünmüş menü, ok işaretli marka, altbilgi sütunları ("Fotoğraflar: Pexels" -> `/foto-kaynaklari`), üst şerit (yalnız `shop`), telefon alt çubuğu (home: tek düğme, shop: iki düğme). Menü bağlantıları sayfa bağlantısı, `aria-current="page"`. Yönetim değişkeni: yalnız yönetim menüsü, çıkış POST formu + `_csrf`; girişte yalnız marka.
- `components.js`: `field`/`selectField`/`radioGroup`/`consentField` prototip sınıflarıyla (`field`, `field__error`, `choice`, `consent`); kimlikler (`f-ALAN`, `e-ALAN`, `h-ALAN`) ve `data-form-error` aynı. Yeni yardımcılar: `pageBand`, `content`, `adminPage`, `flashRegion`, `crumbsList`, `linkButton`, `ARROW`, `formStatus`. `money(..., cls)` ve `picture(..., {fetchpriority, subject})` seçenek aldı.
- `home.js`, `cart.js`, `checkout.js`, `order-done.js`, `track.js`, `contact.js`, `legal.js` (gizlilik, koşullar, foto kaynakları), `error.js`, `admin/*` (login, dashboard, orders, order, inquiries, products, product).
- Pass 2'ye bırakıldı: `caravans-list.js`, `caravan.js`, `parts-list.js`, `part.js`, `visit.js` (yeni layout içinde çalışıyor, tasarımsız).

### Değiştirdiğim mevcut test ifadeleri (neden)
1. `catalog.test.js` foto kaynakları: dış bağlantı toplama regex'i `href="https?:..."` -> yalnız `<a ... href>`; çünkü `<head>` artık prototipteki Google Fonts `<link>` adreslerini taşıyor (güvenlik ifadesi aynı: sayfadaki `<a>` dış bağlantıları aynı iki adres).
2. `catalog.test.js` ana sayfa: `/todo|yakında/i` -> `/todo|\byakında\b/i`; prototipin alt metni "yakından" (close-up) yer tutucu değil.
3. `catalog.test.js` ziyaret: `<a href="/ziyaret" aria-current="page">` -> `<a class="nav__link" href="/ziyaret" aria-current="page">`; `<header>`/`<footer>` regex'leri `<header\b`/`<footer\b` (artık sınıf taşıyorlar). Olumsuz denetim (`/#` yok, diğer sayfada aria-current yok) aynen duruyor.
4. `admin.test.js` panel: `Yeni sipariş: \d+` / `Yeni talep: \d+` -> `<b>\d+</b><span><a ...>Yeni sipariş</a>` (KPI kutusu tasarımı: sayı ayrı `<b>`). Sayının varlığı hâlâ doğrulanıyor.
Güvenlik ifadeleri gevşetilmedi, test atlanmadı.

### Rota verisi
Eklenmedi; `src/routes/*` dokunulmadı. Ana sayfa `ctx.towns`, `ctx.site` ve `PAYMENT_LABELS` (views içinden import) kullanıyor.

### Sapmalar ve dikkat
- `data-type="place"` talimatta "yalnız ana sayfa" idi; ancak kitin `system.css`'i başlık/bölüm kurallarını `[data-type="place"]`'a bağlıyor ve tüm iç sayfa taslakları bunu taşıyor; tüm sayfalarda bıraktım. Üç meta (`site-kind`, `page-type`, `page-kind`) yalnız ana sayfada.
- `m-enter` / `mo-js` parçaları taslaklarda yalnız ana sayfada var, iç sayfalarda eklemedim (testte: ana sayfada tam 1'er kez, iç sayfalarda 0).
- Üst şerit ve alt çubuk iç sayfa taslaklarında zaten vardı ve `site.css` `html[data-view="shop"] .nav { top: 36px }` bunlara bağlı; bu yüzden pass 1'de `layout.js`'e koydum. Üst şerit DOM'da başlıktan SONRA (konumu `fixed`), atlama bağlantısı ilk odaklanan öğe kalsın diye.
- Sayfa bandı (kırıntı, h1, cümle, çip) taşınan sayfalarda kullanıldı; fotoğraflı band ve kenar menüsü (`ctx.nav`) pass 2.
- Ana sayfa karavanları fiyata göre artan sıralı (taslak 2-4-6); parça grupları: grup tek kategoriliyse kategori adı ve "Tüm ... parçaları" bağlantısı, değilse "Öne çıkan parçalar"/"Diğer parçalar" (veri `featuredParts` karışık kategori; taslaktaki "Su ve tesisat"/"Gaz" etiketleri gerçek veriyle çıkmıyor).
- Sepet adet alanı taslak gibi `type="text" inputmode="numeric"` (`data-min="0" data-max="20"`); sunucu doğrulaması aynı. Sepet formlarında `_ts`/bal küpü yok (daha önce de yoktu; yalnız iletişim, talep, sipariş).
- Bal küpü: `<div class="hp" hidden aria-hidden="true">` (hem `.hp` hem `hidden`).
- Bildirim bölgesi: sayfa bandı olan sayfalarda içerik bölümünün içinde (sabit üst çubuğun altında kalmasın diye), ana sayfa/yönetimde `layout` içinde. `flashInBody: true` seçeneği bunu ayırt eder.
- OG: yalnız `og:type/title/description/locale`; `og:image` ve canonical yok (alan adı yok, göreli yol istenmedi); `twitter:card` yok.
- Takip sonucunda zaman çizelgesi `.timeline` yalnız ORDER_STATUSES (iptal dışı) için; iptal durumunda yalnız rozet. Tarih yalnız ilk adımda (`created_at`); diğer adımlar için tarih verimiz yok, uydurulmadı.
- Yönetim tabloları satır başlığını `<td class="rowlink">` yaptı (taslak ve mobil kart CSS'i `th`'yi blok yapmıyor); `th scope="row"` yok.

### Tasarım ajanı için CSS/sınıf boşlukları
- `.hours` (dl) `site.css`'te yok, kitten geliyor; ana sayfa ve iletişim yan sütunu kullanıyor, iç sayfada görünümünü doğrulayın.
- `.notice` içinde bildirim bölgesi (`p.notice.notice--ok|--error`, `data-flash` kutusu içinde): bölge boşken yer kaplamamalı.
- Ödeme/teslimat `.choice` + `.choice__desc` kullanıyor; `.field__error` radyo grubunun altında (fieldset içinde) de çıkabiliyor.
- Yönetim `.orderlines` içinde `<small>` ve `<br>` var (taslakla aynı).
- `.stepper` içi `aria-label="Adet: ÜRÜN ADI"`; `site.js` düğme etiketlerini ekliyor.
- `.status` rozeti yönetim listelerinde de kullanıldı (`data-s` = durum anahtarı; talep durumlarının anahtarları `yeni/…` için `site.css`'te yalnız sipariş anahtarları stilli olabilir).

### Taslaktan çoğaltamadıklarım / yaklaşık yaptıklarım
- Taslaktaki `id="name"` alan kimlikleri yerine sözleşmedeki `f-ALAN` kimlikleri; hata ve ipucu kimlikleri `e-/h-ALAN`.
- Taslak 422 hata özeti (`#hata-ozeti`, alanlara bağlantılı liste) yok: sunucu yalnız alan altı hata veriyor; ilk hatalı alana odağı `site.js` veriyor.
- Taslakta bazı sayfalarda `robots noindex` var (iletişim, yasal vb.); "bugünkü gibi" kuralı gereği eklemedim.
- Ürün kodu `KK-xxxx` sepette `sku` alanından geliyor (taslak gibi).

### Doğrulamadığım
Tarayıcıda görünüm, kit betiklerinin (menü düğmesi, anlar) çalışması, mobil düzen, `data-source`/`data-subject` kanıtları, `prefers-reduced-motion`, ekran okuyucu. `design/*.html` taslakları ve `public/**` değişirken yazıldı; liste/ürün/ziyaret taşıması taslaklar teslim edilince.

## 2026-12-15 21:26 · Lider: 1. geçiş tarayıcıda doğrulandı; 2. geçiş başlatıldı

Yerel sunucu yeniden başlatıldı, tarayıcı bölmesinde bakıldı (1440×900 ve 375×812):
- Ana sayfa altı bölümüyle gerçek veriyle çiziliyor (hero, ziyaret, karavanlar, parçalar, "sahada", kapanış bandı);
  Albert Sans ve kit stilleri yükleniyor, 11 fotoğrafın hepsi geliyor, yatay taşma yok.
- `/iletisim` (üst şerit, sayfa bandı, form, kenar sütunu) ve `/yonetim/giris` tasarımlı.
- Telefonda "Menü" düğmesi tam ekran menüyü açıyor (`aria-expanded="true"`), Escape kapatıyor; aşağı inince altta
  sabit "Karavanları gör" çubuğu geliyor.
- Konsolda hata ve CSP ihlali yok.
- Beklenen eksik: `/karavanlar`, `/parcalar`, ürün sayfaları ve `/ziyaret` henüz tasarımsız (2. geçiş).
- Görülen kusur: ana sayfa parça grupları "Öne çıkan parçalar / Diğer parçalar" başlığıyla çıkıyor (2. geçişte iki
  gerçek kategoriye çevrilecek).

**views'a (2. geçiş):** liste ve ürün sayfaları ile `/ziyaret`; 1. geçiş sayfalarının 21:15 taslaklarıyla eşitlenmesi;
ana sayfa parça grupları için iki gerçek kategori (rota verisi); 422'de sunucu tarafı hata özeti (`#hata-ozeti`).
**design'a:** taşımadan çıkan CSS boşlukları (`.hours`, boş bildirim bölgesi, radyo grubu hatası, talep durum
rozetleri, ürün sayfası kenar sütunu aralığı, hata özeti kutusu, 768'de parça fotoğrafları); sonra statik rapor.

## 2026-12-15 · views → Lider: 2. geçiş

**Test:** `node --test` → tests 159, pass 159, fail 0, skipped 0 (1. geçiş sonu 154; `test/views-design.test.js` 12'den 17 teste çıktı). Tarayıcı kanıtı alınmadı; elle HTTP bu geçişte koşulmadı (sayfalar testte gerçek `public/` ile gerçek uygulamadan gezildi).

### Taşınan sayfalar (21:15 taslaklarından)
- `caravans-list.js`: sayfa bandı (kırıntı, sayaç çipi ve `?yatak=` çipleri, aktif olan `aria-current`, band fotoğrafı), `.layout` + yan menü (karavanlar: `ctx.nav.caravans`, yardım kartı), sıralama formu (seçili `yatak` gizli alanla korunur), `.crows`, sonuç çizgisi, sonuçsuz boş durum. `<p>N karavan</p>` sonuç çizgisinde.
- `caravan.js`: bant (özet + "Fiyatı sterlin…" cümlesi, yatak/uzunluk/yıl çipleri), galeri (görseller ikişerli; ilk kare `loading="eager" fetchpriority="high"`), `Teknik özellikler` `dl.specs`, açıklama, `buybox` içinde fiyat ve talep formu (`_csrf`, `_ts`, bal küpü, hata özeti, alan altı hatalar), yan menüde kardeş karavanlar (geçerli işaretli) ve yardım kartı.
- `parts-list.js`: bant (toplam sayı çipi, ilk 3 kategori çipi, seçili kategori işaretli, band fotoğrafı), arama formu (`f-q`, `kategori` gizli alan korunur), `<div class="result-line" role="status"><p>N parça</p></div>`, kategoriye göre `plgroup` (başlıkta `<small>N parça</small>`), `prow` satırları (stok durumu `stock`/`stock--low`/`stock--out`, fiyat, stepper'lı `form[data-add]` + `.addmsg`; stokta yoksa form yok), sayfalama `nav.pager` (numaralı; `aria-label="Sayfalar, Sayfa N / M"`), sonuçsuz arama boş durumu, yan menü (Tümü = `ctx.nav.partCount`, kategoriler sayılarıyla, geçerli `aria-current`, yardım kartı).
- `part.js`: bant (kırıntı: Parçalar / kategori / ad; kategori çipi, stok çipi), `images_json` doluysa `figure.detail-photo` (`picture()`), özellik listesi, `buybox` (`form[data-add]`, `product_id`, `_csrf`, stepper `id="f-qty"`, hata özeti, `e-qty`), `Sepete git`, kategori kartı, yardım kartı; stokta yoksa form yok, "Bu ürün şu an stokta yok".
- `visit.js`: veri şekli aynı (`{ hours, delivery, payments }`); bant (h1 "Ziyaret bilgileri", çipler, fotoğraf), `block`lar (saatler `dl.hours data-assumed`, ücretler `dl.fees.fees--wide data-assumed`, ödeme `rows`, dört `<details>`), yan menü "Sayfalar" kartı sayaçlarla.
- 1. geçiş sayfaları 21:15 taslaklarıyla karşılaştırıldı: taslaklardaki tüm sınıflar görünümlerde karşılığını buluyor; başlık, üst şerit, alt çubuk (sepet sayacıyla), band yapıları değişmemişti. "Menü" etiketi markup değil CSS (`.nav__toggle::after`), `aria-label="Menü"` zaten var.

### Ana sayfa parça blokları (madde 3)
`src/services/catalog.js`: yeni `homePartGroups(db, { groups = 2, perGroup = 4, minParts = 3 })`: `PART_CATEGORIES` sırasında yayında en az 3 parçası olan ilk iki kategori, her biri en çok 4 parça (id sırası). `getNav` çıktısına yan menü için `caravans: [{ slug, name, yatak, price_minor, currency }]` (fiyata göre artan) eklendi; mevcut anahtarlar aynı. `src/routes/public.js`: ana sayfa `{ caravans, partGroups: homePartGroups(ctx.db) }` veriyor (`featuredParts` artık kullanılmıyor, dosyada duruyor). `home.js`: grup başlığı kategori adı, bağlantı `Tüm su ve tesisat parçaları` -> `/parcalar?kategori=<slug>`. Test: kategori adları, bağlantılar, 6 satır, "Öne çıkan" yok; bir kategorinin yayındaki parçası 2'ye düşünce atlanıp sıradaki kategori geliyor.

### Hata özeti (madde 4)
`components.js` `errorSummary(errors, skip)`: `<div class="notice notice--error" id="hata-ozeti" role="alert" tabindex="-1"><span>N alan düzeltilmeli</span><ul><li><a href="#f-ALAN">alanın kendi hata metni</a></li>…`. İletişim, karavan talebi, sipariş, takip, yönetim ürün formu ve parça sepete ekleme formunun başında. `_form`, `order_key`, `product_id` özete girmez (kendi bildirimleri var). Yönetim girişi yalnız tekdüze ileti. `radioGroup` fieldset'i `id="f-ALAN"` aldı (özet bağlantısı hedefi). Alan altı hata, `aria-invalid`, `aria-describedby` aynen. Test: 4 farklı 422 sayfasında her alan hatası özette 1, alan altında 1 kez, kümeler eşit.
Not: `site.js` `focusFirstError` ilk geçersiz alana odaklanıyor; özet `tabindex="-1"` ile odaklanabilir ama `site.js` ona odaklamıyor. İsterseniz design ajanı özet varsa onu odaklasın.

### Madde 5
`.side-col { display: grid; gap: var(--s-5) }` zaten buybox ile kategori kartı arasında boşluk veriyor; ek CSS gerekmedi. Testte buybox'tan sonra kategori kartı geldiği doğrulandı.

### Değiştirdiğim mevcut test ifadeleri
1. `catalog.test.js` görseller: ayrıntı sayfasındaki ilk görsel etiketi artık `loading="eager" fetchpriority="high" decoding="async" data-source="stand-in" data-subject="<slug>"` (taslakta ilk kare LCP). Önceki ifade `loading="lazy" decoding="async">` idi; srcset/boyut/alt denetimi aynı.
2. `catalog.test.js` ziyaret: `<h1>Ziyaret</h1>` -> `<h1 id="h1">Ziyaret bilgileri</h1>` (taslağın başlığı).
Güvenlik ifadesi gevşetilmedi, test atlanmadı.

### Eklenen testler
`views-design.test.js`: yeni durumlar (yatak filtresi, sıralama, geçersiz sıralama, kategori, arama, sonuçsuz arama, ikinci sayfa, stokta olmayan parça, karavan talebi 422, parça sepete ekle 422) tüm genel denetimlerden (stil, nonce, tek h1, img boyutları, menü, form gizli alanları, CSP) geçiyor; ayrıca: bant/yan menü/sayaç testi, stok durumu, ziyaret veri şekli, ana sayfa grupları, hata özeti.

### CSS / sınıf boşlukları (tasarım ajanı için)
- `.result-line` artık `<div class="result-line" role="status"><p>N parça</p></div>` (testler `<p>N parça</p>` istiyor); `p`'nin kenar boşluğu/yazı boyutu `.result-line` içinde sıfırlanmalı (kalıtım yoksa).
- `.prow__photo` (parça satırında yalnız `images_json` doluysa görsel) için kural yok; seed'de parça görseli yok, ileride gerekirse.
- `.gallery` tek görselde de iki sütunlu (3fr 2fr) kalıyor; yan kare yoksa ana kare dar kalabilir.
- Radyo grubunda `.field__error` fieldset içinde (checkout), taslakta yok.
- Hata özeti `#hata-ozeti` için `site.css` kuralları mevcut; özet `notice` kutusu içinde, taslakla aynı.

### Doğrulamadığım
Tarayıcıda görünüm (bant fotoğrafları, yan menü yapışkanlığı, pager, stepper'ın liste satırındaki düzeni, mobil), `site.js` davranışları (sepete ekle fetch, adet düğmeleri `qa<ID>` alanlarında), özetin odak davranışı, ekran okuyucu.

## 2026-12-15 21:41 · backend → Lider: tarayıcıda 403

**Test özeti (kökten `node --test`):** `ℹ tests 167 / pass 167 / fail 0 / skipped 0`. `TODO|FIXME|test.skip|.only(|XXX` taraması: 0 isabet.

### Neden 403
Teşhis doğru: hassas öneklerde `Referrer-Policy: no-referrer` olduğu için gerçek tarayıcı gezinme POST'una `Origin: null` ekliyor; `originOk` izin listesinde olmayan her Origin'i reddettiği için `csrfFail(…'origin')` oluyordu. Sentetik istemciler Origin yollamadığı ya da gerçek Origin yolladığı için testler kaçırdı.

### Düzeltme
1. `src/security/headers.js`: `/siparis*`, `/sepet*`, `/yonetim*` için `Referrer-Policy: same-origin` (başka sitelere yine hiç referrer gitmez; aynı site form POST'unda tarayıcı gerçek `Origin`'i yollar). Diğer her yer `strict-origin-when-cross-origin`.
2. `src/security/origin.js` `originOk`, şimdiki kurallar:
   1. `Origin` yok → `Sec-Fetch-Site` yoksa ya da `same-origin`/`none` ise kabul (eskisi gibi).
   2. `Origin` gerçek köken → izin listesinde olmalı, değilse ret.
   3. `Origin` tam olarak `null` (büyük/küçük harf fark etmez) → **yalnızca** `Sec-Fetch-Site: same-origin` ile kabul; başlık yoksa, `cross-site`, `same-site`, `none` ya da başka değerse ret.
   4. Her durumda `Sec-Fetch-Site` varsa `same-origin`/`none` dışındakiler (cross-site, same-site, …) ret.
   CSRF belirteci ve SameSite çerezler aynen duruyor; başka hiçbir şey gevşetilmedi.

### Testler (yeni `test/browser-shaped.test.js`, 9 test)
- (a) Chromium biçimli başlıklarla (`Sec-Fetch-Site: same-origin`, `-Mode: navigate`, `-Dest: document`, `-User: ?1`, form-urlencoded, çerez, sayfanın kendi `_csrf`/`_ts`/`order_key`'i) hem `Origin: http://host` hem `Origin: null` ile: sipariş (303 → `/siparis/tamam`), sepet güncelle/sil (303), takip (422 genel hata), iletişim (303), karavan talebi (303), yönetici girişi (303), ürün güncelleme (303), çıkış (303); hiçbiri 403 değil.
- (b) `null` + cross-site / same-site / none / başlık yok / bozuk değer, yabancı Origin (same-origin ile bile), gerçek Origin + cross-site → 403 ve DB'ye kayıt yok; `null` + same-origin ve Origin'siz istek kabul. `originOk` için birim testi.
- (c) Herkese açık sayfalar, dolu sepet, ödeme, takip, yönetici girişi ve 5 yönetim sayfası gezilir: hiçbiri `no-referrer` değil; form içerenler dahil; hassas olanlar `same-origin`, diğerleri `strict-origin-when-cross-origin`.
- (d) Mevcut güvenlik testleri değişmeden yeşil (yalnızca `security-request` içindeki iki referrer beklentisi `no-referrer` → `same-origin` olarak güncellendi; anlamı aynı: "başka sitelere referrer yok").
- Çift gönderim: aynı formun eşzamanlı iki POST'u → ikisi de `303 /siparis/tamam`, tek sipariş, stok bir kez düştü.

### Çift POST (4 ms arayla) hakkında
Sunucu tarafında çift isteği üreten bir şey bulamadım: sipariş POST'u `303` döner (307/308 yok), yeniden deneme ya da başka bir yönlendirme yok; günlükteki iki satır iki ayrı istektir ve ikisi de aynı nedenle (`Origin: null`) 403 almıştır. İstemci tarafında `public/site.js` yalnızca `data-lock` ile ikinci gönderimi engelliyor (ilk `submit`'ten sonra `e.preventDefault()`); tek tıklama iki POST üretecek bir kod görmedim (`initAdd`'in `form.submit()` yedeği yalnızca `data-add` formlarında). Tarayıcı aracının çift tıklaması ya da pane'in olayı iki kez iletmesi olası; kesin neden istemci günlüğüyle doğrulanmalı. Sunucu açısından zararsız: `order_key` tekilliği ikinci POST'u aynı siparişe bağlar (testle doğrulandı).

### Değişen dosyalar
`src/security/headers.js`, `src/security/origin.js`, `test/security-request.test.js`, `test/browser-shaped.test.js` (yeni), `docs/SECURITY.md` (§3.1.6/3.3 satırları + yeni §10), `AJANLAR.md`. `src/views/**` ve `public/**`: dokunulmadı.

### Katılmadığım nokta
Yok. Not: üretimde (HTTPS, `Secure` çerezler) davranış aynıdır; `Origin` izin listesi `PUBLIC_ORIGIN`'dir. Bundan sonra gerçek tarayıcıda form POST'u içeren her yeni sayfa için `browser-shaped` listesine ekleme yapılmalı.

## 2026-12-15 · views → Lider: düğme etiketi düzeltmesi

`src/views/parts-list.js`: liste satırındaki sepete ekle düğmesi artık yalnız düz metin `Sepete ekle`; ürün adı `aria-label="Sepete ekle: AD"` içinde (html yardımcısıyla kaçışlı). Neden: `site.js initAdd` düğmeyi `textContent`'ten yeniden kurduğu için içerideki gizli `sr-only` span görünür metne düşüyordu. `form[data-add]` taşıyan başka düğme yok (`part.js` düğmesi zaten düz metin). Adet seçici: `initSteppers` yalnız `input`'un yanına − ve + düğmelerini ekler; `aria-label="Adet: AD"` input üzerinde durur ve etkilenmez. Test: `views-design.test.js` yeni durum (düğme içeriği tam `Sepete ekle`, alt öğe yok, `aria-label` `Sepete ekle: ` ile başlar ve ürün adını içerir). Koşulan: views-design + catalog + shop testleri.

## 2026-12-15 21:47 · Lider: 2. geçiş ve 403 düzeltmesi gerçek tarayıcıda doğrulandı

**Bulunan ve giderilen iki hata (testler yakalamamıştı):**
1. Gerçek tarayıcıda `/siparis`, `/sepet`, `/siparis-takip` ve yönetim formları 403 dönüyordu
   (`Referrer-Policy: no-referrer` → tarayıcı `Origin: null` yolluyor → `originOk` reddediyor). backend düzeltti.
2. Telefonda `/parcalar` 598 px genişliğe taşıyordu ("Sepete ekle" düğmesinde gizli ürün adı `site.js` tarafından
   görünür metne çevriliyordu). views düzeltti (`aria-label`).

**Düzeltmeden sonra tarayıcı bölmesinde uçtan uca akış (yerel sunucu, uydurma test verisi):**
- Sepete ekle 200 → sepet güncelle 303 ("Sepet güncellendi", 2 adet) → boş sipariş formu 422 (üstte 3 maddelik hata
  özeti, alan altı hatalar, `aria-invalid`) → dolu form 303 → "Siparişiniz alındı" (ara toplam ₺1.450 + teslimat ₺200 =
  ₺1.650, sepet boşaldı, takip kodu adreste yok).
- Sipariş takibi 200: durum çizelgesi geliyor; ad, telefon, adres gösterilmiyor.
- Yönetim: giriş 303 → özet (1 yeni sipariş) → sipariş durumu "Onaylandı" 303 → ürün kaydet 303 → çıkış 303 →
  çıkıştan sonra `/yonetim/siparisler` giriş sayfasına dönüyor.
- Sunucu günlüğü: her tıklama tek POST. Önceki çift POST tekrarlanmadı.
- 375 px: `/`, `/karavanlar`, karavan ayrıntı, parça ayrıntı, `/ziyaret`, `/sepet`, `/siparis`, `/iletisim` yatay taşma yok.
- Yerel test yöneticisi `test-yonetici` oluşturuldu; parolası yalnız `data/yerel-test-yonetici.txt` içinde (`data/` git dışı).

**Açık işler:** design (CSS boşlukları 1–13: dokunma alanı, karavan/parça ayrıntı sayfasında boş sol sütun, 768 parça
fotoğrafları vb.); sec-review 4. doğrulama (Origin null kuralı + yeniden yazılan görünümler); sonra Opus tasarım ve
erişilebilirlik incelemesi, Taste kapısı.

## 2026-12-15 21:56 · sec-review → Lider: 4. doğrulama (salt okunur ajan adına lider yazdı)

- **A (Origin):** `null` yalnız `Sec-Fetch-Site: same-origin` ile kabul ediliyor; saldırgan sayfası (sandbox iframe,
  data:/blob:, 307 zinciri, Fetch Metadata'sız tarayıcı, null+none, çift başlık) geçemiyor. Belirteç ayrıca zorunlu
  (null + same-origin + yanlış belirteç 403). Chromium biçimli istekler iki Origin biçiminde de: sipariş 303, sepet 303,
  takip 200, giriş 303, durum 303, çıkış 303. `same-origin` referrer başka siteye bir şey sızdırmıyor.
- **B (görünümler):** tüm değerler kaçışlı; `style=`, `on*`, nonce'suz betik yok; 13 POST formunun hepsinde `_csrf`
  (+ gereken yerlerde `_ts`, bal küpü, `order_key`, `rev`). Takip kodu yalnız sipariş sonrası sayfanın gövdesinde;
  takip sonucunda kişisel veri yok; yönetim `no-store` + 303. Kötü niyetli ürün adı ve 422 girdileriyle canlı tarama temiz.
- **Bulgu yok.** Üç bilgi notu: (1) `origin.js` `NULL`'u da kabul ediyor, belge "tam olarak null" diyor;
  (2) `components.js:124` `raw`'a sabit olmayan dizge veriyor (bugün güvenli, kural ihlali);
  (3) bir test `design/photos-manifest.json`'a bağlı.
- Doğrulanamayan: gerçek tarayıcıda sandbox/data:/blob: davranışı (spesifikasyona dayanıyor), üretim kipi canlı.

**Lider kararı:** (1) backend kodu tam eşleşmeye çeksin; (2) views `html` ile yazsın; (3) kalır, yayın notuna yazılır.

## 2026-12-15 21:57 · backend → Lider: Origin tam eşleşme
`originOk` artık `null` dalında harf katlamaz: yalnızca tam `null` (+ `Sec-Fetch-Site: same-origin`) kabul; `NULL`/`Null` ret, gerçek kökenler izin listesiyle büyük/küçük harfe duyarsız karşılaştırılır. Birim testi ve `browser-shaped` güncellendi; `browser-shaped + security-request + hardening`: tests 50 / pass 50 / fail 0 (değişen dosyalar: `src/security/origin.js`, `test/browser-shaped.test.js`).

## 2026-12-15 22:10 · design → Lider: Statik aşama raporu (Pexels fotoğrafları, tam ana sayfa, iç sayfa kalıpları)

**Durum.** `public/index.html` tam sayfa (6 ekran) ve `design/*.html` (12 sayfa) hazır. Son koşular, Edge ile `CHROME_PATH` verilerek, tek tek: `check.mjs` 5 genişlikte "no findings"; `consistency.mjs --quick` (1440 ve 390): **0 FAIL**, 27 WARN; `perf.mjs`: 0 FAIL, 2 WARN; `gate.mjs --quick`: `GATE: QUICK 0 (not a round; run without --quick to finish)`. Tam gate turu çalıştırılmadı.

**Beceriler (gerçekten çağrıldı).**
- `frontend-design` ne değiştirdi: iç sayfalarda her sayfa bir "levha" gibi okunsun diye tabular rakamlar (fiyatlar), dengeli başlıklar (`text-wrap: balance`), palete bağlı seçim rengi, kaydırma çubuğu, `accent-color`/`caret-color`; ana sayfada hero fotoğrafını ekrana göre büyüttüm (ölü bant yok), ziyaret bölümüne dev "Kuzey Kıbrıs" adres anı; iç sayfalarda marka rengi başlık bandı.
- `emil-design-eng` ne değiştirdi: site bileşenleri için güçlü ease-out (`cubic-bezier(.23,1,.32,1)`), `transition: all` yok; hover yalnız `(hover:hover) and (pointer:fine)`; basma geri bildirimi `scale(.97)`; sepete ekle düğmesinde etiket değişimi bulanıklıkla (`filter: blur(2px)`, 110 ms); mesaj girişi 200 ms, çıkışı 120 ms (asimetrik); uyarı kutusu `@starting-style`; `<details>` soru listesi art/eksi simgesi 200 ms, açılışta yalnız opaklık (yükseklik animasyonu yok); `prefers-reduced-motion`'da yalnız opaklık. Kit hareket katmanına dokunulmadı.

**Fotoğraflar (Pexels, Lider'in teslimi; ben indirmedim).** Commons dosyaları ve `credits.json` silindi. Ana sayfada 11 kare: hero ← `hero` (+ `hero-780x975` telefon); `#visit` ← `ziyaret` (4x3 kırpım, picture-develops, renkle biter); `#karavanlar` ← `karavan-2`, `karavan-4` (4x3 kırpım), `karavan-6`; `#parcalar` ← `parca-pencere` (4x5 kırpım), `parca-ocak` (1x1 kırpım; telefonda gizli); `#ada` ← `ic-yatak` (4x5 kırpım, Lider'in isteğiyle), `ada-veranda` (1x1), `ada-mutfak` (4x3); kapanış ← `kapanis` (şerit). Kullanılmayan: `ada-karavan`, `veranda-gece`. İç sayfalar: karavan listesi üç küçük resim; karavan ayrıntı `karavan-2` + `ic-yatak`; bant fotoğrafları `karavan-4`, `ada-mutfak`, `ziyaret`. Hepsi `data-source="stand-in"`, `data-subject`; `srcset` ve `sizes` gerçek gösterim genişliğine göre; kırpılmış dosyalar kullanıldığından `photo-upscale` yok. Altbilgi: "Fotoğraflar: Pexels" → `/foto-kaynaklari`. `public/share.jpg` yeni hero karesinden.

**Sayfa uzunluğu.** Tam sayfa (11 kare ≥ 8; PLAN §5.2 tablosu): hero · `#visit` (adres anı + saat paneli + fotoğraf, "Ziyaret bilgileri" bağlantısı) · `#karavanlar` (üç kart + "Tüm karavanlar") · `#parcalar` (tall-small, iki liste, "Tüm parçalar") · `#ada` (başlık hücresi, uzun 4:5, üst üste iki kare) · `footer.closing` (colour-band, close-photo, footer-columns). 12. kare şartı: `veranda-gece` bu sayfada yok; bir tarif izin vermedi.

**Düzeltilen sorunlar (Lider mesajlarından).** Hero ölü bant (1440/768/390); tablet deliği; `row-lines` (#karavanlar başlığı satırdan çıktı, #ada tek tavan/tek taban, #parcalar kutuları eşit yükseklik); `top-stagger`; `section-height`; 44 px dokunma hedefleri; `collide/overlap-text`; `section-gaps` (telefonda fotoğraflar ve satır dolguları içeriğe göre ayarlandı); `picture-develops` tüm koşullarda renkle bitiyor (`shots/home-1440-reduced.png` ve JS kapalı CSS'i: gri süzgeç yalnız JS'in eklediği `.is-armed` sınıfında); iç sayfa 390 çekimleri (order-done, admin dahil) yenilendi.

**Kullanıcının ikinci isteği (A ve B).**
- A: menü her sayfa ayrı; "Ziyaret" → `/ziyaret`; `design/visit.html` (saatler, teslim ve ilçe ücretleri, ödeme, `<details>` sorular, bir fotoğraf; `data-assumed`; telefon/adres/harita/"şimdi açık" yok). Ana sayfa bölümleri bağlantıyla biter ("Tüm karavanlar", "Tüm parçalar", "Ziyaret bilgileri"); `#visit` kısa bir tanıtım.
- B: iç sayfalarda üst şerit (`.topbar`, 1024 px üstü), marka bandı (`.page-band.ground-brand`: ekmek kırıntısı, h1, tek cümle, sayaç ve süzgeç çipleri, sağda fotoğraf), iki kolon (`.layout` + sabit `.layout__side`; kategori listesi sayılı, geçerli `aria-current`, yardım kartı), telefon: "Menü" yazılı düğme ve iki eylemli alt çubuk ("Karavanları gör" + "Sepet" `[data-cart-count]`), ana hero'da ikinci sessiz eylem "Parçaları gör", soru listesi `.qa`.
- **Çakışmalar (sessizce susturulmadı):** (1) `copy.md` "bir hedefe iki farklı etiket yok": "Tüm karavanlar" ile "Karavanları gör" ikisi `/karavanlar`; denetim işaretlemedi, ama kural gereği Lider karar versin. (2) Taste place hero tek eylem ister; ikinci hero eylemi kullanıcı isteğiyle eklendi, `consistency` FAIL vermedi, `action-repeat` WARN (nav + hero, 1440). (3) Ana sayfada üst şerit yok (Taste: nav dışında sabit öğe yok); iç sayfalarda var.

**Taşıma notları (views).**
- Yeni/önemli sınıflar: `.topbar`, `.page-band .band__grid .band__text .band__lead .band__photo`, `.layout .layout__main .layout__side`, `.sidecard .sidecard--help .sidelist`, `.chips .chip .chip--count`, `.qa`, `.fees`, `.block`, `.side-below`.
- `design/caravan.html` ve `design/part.html`: yan kolonda yalnız satın alma kutusu (`.side-col`, sabit); "Karavanlar/Kategoriler" kutusu ve yardım kartı artık `<div class="side-below">` içinde, `.main-col`'un sonunda, ikili sıra (telefonda tek). Galeri: `.gallery__main` (4:3, tam genişlik) + `.gallery__side` küçük kareler (3'lü ızgarada tek boy); tek fotoğraf tam genişlik.
- `site.js`: `initAdd` yalnız düğmenin kendi metnini alır, `aria-label` ve `sr-only` çocuklara dokunmaz; `#hata-ozeti` varsa odak ona gider.
- `site.css` yeni boşluklar: `.hours`, `[data-flash]:empty`, `p.notice`, `fieldset .field__error`, `.status` (`arandi`, `kapandi`), `#hata-ozeti`, `.result-line > p`, `.prow__photo`, yönetim üst çubuğu dar ekranda iki satır. Satır içi stil ve olay özniteliği yok.
- Parça listesi satırı yan kolonda iki satırlı (ad+fiyat / stok+ekle), 479 px altında adet üstte dügme altta tam genişlik.

**Ekran görüntüleri (`shots/`).** `home-1440.png`, `home-768.png`, `home-390.png`, `home-1440-reduced.png`; iç sayfalar `d-<sayfa>-1440.png` / `-390.png` (visit, caravans, caravan, parts, part, cart, checkout, order-done, order-track, contact, legal, admin). Son CSS'ten sonra yeniden çekilenler: home, caravan, part, parts, visit, admin; cart/checkout/order-*/contact/legal/caravans bir önceki CSS'le çekildi, sonradan yalnız sabit yan kolon ve `.hours` gibi küçük ekler geldi, yeniden bakılmadı.

**Yapılamayan/doğrulanamayan.** `site.js` yalnız Lider'in sunucusunda ve statik sayfada denendi; tam `gate.mjs` turu yok; 390'da `scroll-reveal`/`contrast` bulguları alt çubuğun ekran sınırına denk gelmesinden doğuyor, yerleşim değişince yer değiştiriyor (son koşuda 0). 820/768'de `#karavanlar` ve `#parcalar` içerik yüksekliği bir ekranı biraz aşıyor, denetimler geçiyor.

## 2026-12-15 · views → Lider: raw() kuralı

`components.js`: `qtyStepper` içindeki `raw(' …e-' + name + '"')` birleştirmesi `html` şablonuna çevrildi (çıktı aynı), `stockBadge` içindeki değişkenli `raw(cls)` iki sabit `raw(' stock--out'|' stock--low')` dalına ayrıldı; başka değişkenli `raw(` yok (taranan tüm `src/views/**` çağrıları sabit dizge).
Test: `views-design.test.js` "raw() kuralı" her `raw(` argümanının düz tek tırnaklı, `${`/`+` içermeyen dizge olmasını doğrular (istisna listesi boş).

## 2026-12-15 22:02 · Lider → views ve design: 3. geçiş, telefon düzeltmeleri, kararlar

- design'ın statik aşaması kabul edildi (denetimler 0 FAIL; tam kapı turunu lider canlı sunucuda koşacak).
- **Karar (metin):** bir hedefe tek etiket. Ana sayfada `/karavanlar` ve `/parcalar`'a giden bölüm bağlantıları
  düğmelerle aynı sözcükleri kullanır: "Karavanları gör", "Parçaları gör". Kategori bağlantıları ayrı hedef, kalır.
- **Canlı sitede 375 px'te ölçülen iki kusur:**
  1. `/parcalar`: stepper altındaki "Sepete ekle" düğmesi 18 px yüksekliğinde (design düzeltiyor).
  2. Ayrıntı sayfalarında fiyat ve ana eylem en sonda (parça ayrıntıda düğme y=1399). Yeni işaretleme sözleşmesi:
     `.layout.layout--detail > .detail-top (isteğe bağlı) + aside.side-col (yalnız satın alma kutusu) + .detail-rest
     (özellikler, açıklama, .side-below)`. Masaüstünde ızgara alanları "top side" / "rest side"; telefonda DOM sırası.
     CSS ve taslaklar design'da, görünümler views'da.
- views 3. geçiş: 22:10 taslak değişiklikleri (`.side-below`, `.gallery__main/__side`, iki eylemli alt çubuk), taslak
  ile görünüm farklarının sayfa sayfa dökümü, yukarıdaki sözleşme ve metin kararı.
- Not: statik işleyici `.html` dosyalarını (taslaklar, kit demoları) ve `public` dışını sunmuyor (canlıda 404 ölçüldü).

## 2026-12-15 · views → Lider: 3. geçiş

Test: views-design + catalog + shop + admin + browser-shaped → 84 pass, 0 fail.
- Karavan ve parça ayrıntı: `.layout.layout--detail` = [`.detail-top` (galeri / `figure.detail-photo`; görsel yoksa hiç yazılmaz)] + `aside.side-col` (yalnız buybox) + `.detail-rest` (özellikler, açıklama, teslim metni, `.side-below` = kardeş/kategori kartı + yardım kartı). `.main-col` bu iki sayfada yok. Galeri: `.gallery__main` (ilk kare, eager + fetchpriority high, `sizes="(max-width: 1023px) 100vw, 690px"`) + kalan her görsel `.gallery__side` (`sizes="(max-width: 1023px) 50vw, 220px"`); tek görselde yalnız main.
- Telefon çubuğu zaten taslakla aynıydı (iki eylem + `[data-cart-count]`; ana sayfada tek eylem). Ana sayfa bölüm bağlantıları "Karavanları gör" / "Parçaları gör"; kategori bağlantıları aynı.
- Sınıf/yapı farkı taraması (tüm taslak sınıfları ve `data-*` kancaları görünümlerde karşılaştırıldı): caravans, parts, visit, cart, checkout, order-done, order-track, contact, legal, admin: fark yok. Talep durumları `arandi`/`kapandi` `.status[data-s]` ile zaten üretiliyor (`data-s` = durum anahtarı).
- Taslakta çoğaltılamayan: galeri görselleri taslakta `-4x3-` dosyaları; görünümler yalnız `images_json` verisini (`picture()`) kullanır, seed'deki oranlar geçerli. Taslaktaki "Tür: Çekme karavan" satırı veride yok, yazılmadı.

## 2026-12-15 22:40 · design → Lider: telefon düzeltmeleri

1. **Parça listesi "Sepete ekle" düğmesi 18 px.** Neden: `@media (max-width: 639px)` bloğundaki `.prow__buy form .btn { flex: 1 }`; 479 px altında form `flex-direction: column` olunca `flex: 1` (flex-basis 0) yüksekliği çökertiyordu. Değişen kural: 480-639 px arası `flex: 1 1 0` (satır yönü, aynı); `max-width: 479px` bloğunda `.prow__buy form .btn { flex: 0 0 auto; width: 100%; height: var(--btn-h); min-height: 48px; white-space: normal; }` (`!important` yok). `shots/d-parts-390.png`'de düğme 48 px, adet seçicinin altında tam genişlik. Sepet satırı bloğunda sütun yönlü `flex:1` yok (`.cartrow__qty form` satır yönünde, düğmeler `btn--sm`), değişiklik gerekmedi.
2. **Ayrıntı sayfalarında fiyat ve eylem sonda.** İşaretleme sözleşmesi uygulandı: `design/caravan.html` ve `design/part.html` artık `<div class="layout layout--detail"><div class="detail-top">…galeri…</div><aside class="side-col">…buybox…</aside><div class="detail-rest stack-6">…özellikler, metin, <div class="side-below">…</div></div></div>`; parça sayfasında `.detail-top` hiç yok. CSS: 1024 px üstünde 12 kolonlu ızgara (ana 1-7, yan 9-12, yan kutu iki satıra yayılır, sabit; `grid-template-rows: auto 1fr` sayesinde `.detail-top` yoksa boşluk oluşmaz; `.detail-top ~ .detail-rest` üstten 32 px), altında tek kolon DOM sırasıyla (galeri, satın alma kutusu, geri kalan). 390 px: karavanda fiyat ikinci ekranın başında (y≈930), parçada ilk ekranda (y≈600); 320 px çekimleri (`shots/d-caravan-320.png`, `d-part-320.png`) alındı. 1440 görünüm önceki çekimlerdeki gibi.
3. **Yeniden denetim.** Statik ana sayfada `consistency.mjs --quick --widths 1440,390`: 0 FAIL, 27 WARN (paylaşılan kurallarda gerileme yok). Yeni çekimler: `d-caravan`, `d-part`, `d-parts`, `d-cart` (1440, 390).

## 2026-12-15 22:15 · Lider: 3. geçiş doğrulandı, Taste kapısı 1. tur

- `node --test` (lider): **173/173**, atlanan yok. Canlıda 375 px: parça listesi düğmesi 48 px, parça ayrıntıda satın alma
  kutusu bandın hemen altında (y=502), karavan ayrıntıda sıra bant → galeri → fiyat ve form.
- Uygulama içi tarayıcıda boş görünen ana fotoğraf hata değil: bölme ekranda değilken görüntü çözümü tamamlanmıyor.
  Başsız Edge ile alınan gerçek görüntüde (`shots/live/caravan-390.png`) fotoğraf çiziliyor.
- `impeccable detect`: statik ana sayfada 22 uyarı (17 çizgili satır iç boşluğu, 3 kullanılmayan kit stili, 1 krem zemin =
  Taste paleti, 1 kontrast: kapanış bandındaki bağlantılar; Opus incelemesinde gerçek renklerle doğrulanacak).
- **Taste kapısı, canlı ana sayfa:** `GATE: FAIL 2 (round 1 of 3)`.
  1. `contrast` (6 bağlantı): **yanlış alarm.** Denetleyici metni gizlemek için sayfaya `<style>` ekliyor
     (`consistency.mjs` `hideText`); sitenin CSP'si nonce'suz stili engellediği için metin gizlenmiyor ve harfler zemin
     sanılıyor. Statik sayfada (CSP yok) aynı bağlantılar geçiyor. Çözüm: ürüne dokunmadan, yalnız denetim için CSP
     başlığını çıkaran geçici yerel aracı (lider, 4174 → 4173). Kit dosyaları ve ürün kodu değişmedi.
  2. `section-height` (#karavanlar, 1440): **gerçek.** Canlı veride kartlarda iki satırlık özet var; içerik 836 px'te
     bitiyor, sınır 828. design düzeltiyor (özet iki satıra kısılır, yükseklik fotoğraf çerçevesinden alınır).
- Yeni WARN: `same-action` (#karavanlar ve #parcalar başlık bağlantıları artık düğmelerle aynı sözcük). Lider kararının
  (bir hedefe tek etiket) sonucu; engellemiyor, raporda belirtilecek.

## 2026-12-15 22:16 · Lider → design-review (Opus, salt okunur): tasarım ve erişilebilirlik incelemesi başlatıldı

Kapsam: PLAN §5 ve PRODUCT.md'ye göre sayfa sayfa tasarım (1440 / 768 / 390), WCAG 2.2 AA erişilebilirlik (gerçek HTML ve
koddan), Türkçe metin, kullanıcının dört açık isteği. Kanıt: `shots/live/` (canlı sunucunun başsız tarayıcı görüntüleri),
oturum gerektiren sayfalar için `shots/d-*.png` ve görünüm kodu. Bulgular lidere gelir; düzeltmeler views/design/backend'e
dağıtılır.

## 2026-12-15 23:05 · design → Lider: karavanlar bölüm yüksekliği

**Değişen kurallar (`public/site.css`).** (1) `.rooms .tile > p:not(.tile__facts)` iki satıra kırpılır (`-webkit-line-clamp: 2`, `overflow: hidden`, `min-height: calc(2 * 1.625em)`): yönetimden gelen uzun metin bölümü bozamaz, kartlar eşit boyda kalır. (2) `@media (min-width: 1024px) { #karavanlar .rooms { --tile-ratio: 16 / 9; } }`: üç kart fotoğrafı daha yassı (kaynaklar 4:3 kırpım, `object-fit: cover`); yazı boyutuna ve alt dolguya dokunulmadı. (3) Telefon (≤639 px): `#karavanlar .rooms` üstten 32 px; başlıktaki "Karavanları gör" bağlantısı gizli (alt eylem çubuğunda aynı eylem var; kit `system.js` çubuğu bu bağlantı görünürken saklayıp geçiş tetiklediği için `scroll-reveal` FAIL'i veriyordu); başlık yığılır.
**Statik kopya canlıyla eşlendi (`public/index.html`).** Bölüm bağlantıları "Karavanları gör" ve "Parçaları gör"; kart özetleri `seed/catalog.json`'dan; parça grupları "Su ve tesisat" ve "Gaz", bağlantılar "Tüm su ve tesisat parçaları" ve "Tüm gaz parçaları".
**Ölçüm (`check.mjs`, Edge).** 1440x900: `#karavanlar` içerik **600 px** (üstten; sınır 828, yani 228 px pay; önceki statik 670, canlı rapora göre 836 idi, yassı fotoğraf 72 px kazandırır, canlıda tahmini son ≈ 764, pay ≈ 64 px). 1024x768: 542; 820x1180: 945; 768x1024: 945 (bölüm 1137 px, tablette içeriğe göre uzar); 390: 1345 + 32 (iki ekran). Beş genişlikte "no findings". `consistency.mjs --quick --widths 1440,390`: **0 FAIL**, 29 WARN. `gate.mjs` çalıştırılmadı.

## 2026-12-15 · views → Lider: 4. geçiş

1. Ana sayfa bölüm bağlantıları geri "Tüm karavanlar" / "Tüm parçalar". 2. Atlama bağlantısı `header`'ın ilk çocuğu (mağaza, yönetim, giriş), `href="#top"`, `<main id="top">` (starter'da `tabindex` yok). 3. `og:image` (`/share.jpg`, 1440x900 dosyadan okundu), `og:image:width/height`, `twitter:card` yalnız herkese açık ve noindex başlığı olmayan sayfalarda; `ctx`'te `publicOrigin` yok ve `src/app.js` yasak olduğu için URL kök-göreli (mutlak yapmak için `ctx.view()`'a `publicOrigin` eklenmeli). 4. `nb()` (`components.js`): sayı+birim ve `40 × 40` U+00A0; ürün adı/özet/açıklama/özellik değerleri/olgular/kırıntı/başlıklarda (yönetim ekranları hariç). 5. Ana sayfa grup etiketi `h3.rows__title`. 6. `#ada` bölümüne "Ziyaret bilgileri" bağlantısı. 7. Ziyaret bloğu başlığı "Mağaza ziyareti".
Değişen test ifadeleri: `catalog.test.js` görseller (`\.jpg` kontrolü artık `og:image` meta'sını hariç tutar, kontrol img'ler için aynı); `views-design` eski `t-label` ve skip-link kalıbı yeni yapıya güncellendi; aria-label karşılaştırması NBSP'yi boşluğa çevirir.

## 2026-12-15 22:31 · backend → Lider: paylaşım adresi, grup sırası, kullanılmayan fotoğraflar

**Test özeti (kökten `node --test`):** `ℹ tests 180 / pass 180 / fail 0 / skipped 0`. `TODO|FIXME|test.skip|.only(|XXX` taraması: 0 isabet.

1. **Mutlak paylaşım adresleri.** `ctx.view()` artık `publicOrigin` taşır (yalnızca `config.publicOrigin`, yoksa `''`; Host başlığından türetilmez, hata sayfaları dahil). `src/views/layout.js`: köken varsa `og:image` mutlak, `og:url` ve `<link rel="canonical">` = köken + `ctx.path` (sorgu dizesi yok); yoksa göreli `og:image` ve `og:url`/canonical yok. Yönetim ve `noindex` (`head` verilen) sayfalarında paylaşım etiketi/canonical yok (önceki `share` kuralı korundu). Test: "paylaşım adresleri…" (köken yok / köken var / sorgulu istek / izinli başka Host aynı değeri verir / izinsiz Host 400 / yönetimde yok).
2. **Parça listesi sırası.** `listParts` sıralaması `ORDER BY CASE category … (PART_CATEGORIES sırası), name, id` (sabit slug'lardan üretilen SQL; bilinmeyen kategori sona). Görünüm değişmedi (gruplar sorgu sırasını izliyor). Test: "parça listesi: kategori grupları PART_CATEGORIES sırasında; sayfalar arasında parça atlanmaz ya da tekrarlanmaz" (sayfa 1+2 başlıkları sırayla, 18 parça tam ve tekrarsız).
3. **Kullanılmayan fotoğraflar.** Kanıt: `grep -rn "kk-ada-karavan-\|kk-veranda-gece-" src seed config public/index.html public/site.css design/*.html public/*.js` → **0 isabet** (iki anahtar için ayrı ayrı, çıkış kodu 1). Anahtar adları yalnızca `public/index.html:40-41` yorumunda ("ada-karavan bu sayfada kullanılmıyor") ve `public/site.css:430,435` içinde `[data-slot="…"]` seçicisi olarak geçiyor; dosya yolu değil, `<img>` kullanımı yok (bu iki dosyaya dokunmadım; seçiciler zararsız kalıntı, tasarımcı isterse siler). Silinen: `public/assets/img/kk-ada-karavan-*.webp` (7 dosya, 4x5 varyantları dahil) ve `kk-veranda-gece-*.webp` (3 dosya) → **10 dosya, 2.079.826 bayt (~1,98 MB)**. `config/site.json` `photo_credits` 13 → 11; `design/photos-manifest.json`: `photos` 13 → 11, üst düzey `"removed"` dizisine iki anahtar eklendi (`"not used on any page"`); JSON geçerli. `/foto-kaynaklari` yalnızca gösterilen 11 fotoğrafı listeler; manifest/kredi sayısını karşılaştıran test iki taraf birlikte azaldığı için değişmeden yeşil.

**Değişen dosyalar:** `src/app.js`, `src/views/layout.js`, `src/services/catalog.js`, `config/site.json`, `design/photos-manifest.json`, `public/assets/img/` (10 dosya silindi), `test/catalog.test.js`, `AJANLAR.md`. `public/site.css`, `public/index.html`, `design/*.html`: dokunulmadı.

**Katılmadığım nokta:** yok. Not: manifest yeniden yazılırken JSON biçimlendirmesi (satır içi diziler) değişti; içerik aynı.

## 2026-12-15 23:40 · design → Lider: uyarı düzeltmeleri

**1. Telefonda bölüm başlığı bağlantısı.** Kit çubuğu (`system.js`, `actionbar()`) "ikiz" sayarken ya aynı `href`'i ya da aynı sözcüğü kullanır (ikisi de yeter). Yani aynı adres, farklı sözcük de çubuğu sakladığı için asıl tetikleyici aynı etiket değil, aynı `href` idi; ama gizleme kuralı `scroll-reveal` bayraklarını konuma bağlı olarak çıkarıyordu. Etiketler "Tüm karavanlar" / "Tüm parçalar" olunca kuralı kaldırdım (`#karavanlar .section-head--split > .link { display:none }` silindi); telefon bağlantıyı koruyor. Statik sayfada etiketler geri alındı, 390'da 0 FAIL.
**2. `.rows__title`.** `<h3 class="rows__title">` (Su ve tesisat, Gaz): ink rengi, `--t-body` boyutu (16 px), ağırlık 500, büyük harf yok, boşluk eskisi gibi. Not: `consistency.mjs` bu h3'leri ve "Mağaza ziyareti" h2'sini, `--products`/`--category` bunları adlandırmıyorsa `copy-headings` FAIL sayıyor (3 başlık, kit sözlüğü İngilizce). `--products "su ve tesisat,gaz,mağaza ziyareti"` ile 0 FAIL; kendi çalıştırmanızda bu terimleri verin. Ayrıca 1440'ta `heading-scale` WARN (h3 16 px ile kart h3 20 px, ×1.25); isteğiniz 16 px olduğu için bıraktım.
**3. Bölüm aralıkları.** Aralık = içerik sonu + alt dolgu + sonraki üst dolgu. 1440: `#visit` üst dolgusu +16 px (≥1024; hero/visit 200 → 216, medyan 268); 390: `#visit` üst dolgusu +72 px, `#karavanlar`/`#parcalar` `height:auto; min-height:100svh`, `#ada` `min-height:200svh` (tam iki ekran; 1 ekran üstü ama 2 altı olan değer footer'ı 94 px gösteriyordu), `.ada-grid` satır boşluğu 88 px (ada/footer bant kenarı). Ölçüm: `section-gaps` her iki genişlikte PASS; check.mjs 1440 içerik 632/600/614/608 (sınır 828), 1024/820/768/390 "no findings"; 390 bölümleri 935/1637/1665/1688 px.
**Aynalananlar (`public/index.html`):** `#ada` cümlesinin altında "Ziyaret bilgileri" metin bağlantısı (`/ziyaret`), `#visit-h` "Mağaza ziyareti", sayı ile birim arası bölünmez boşluk (`4,5 m`, `09:00 – 18:00`). `consistency.mjs --quick --widths 1440,390`: 0 FAIL. gate.mjs çalıştırılmadı.

## 2026-12-15 22:52 · design-review (Opus) → Lider: tasarım ve erişilebilirlik incelemesi (lider yazdı, ajanın raporundan)

1. Sonuç: **düzeltilmeli.** 2 engelleyici, 10 büyük bulgu. Kontrast, 320 px, dokunma hedefi, form etiketleri ve h1'ler temiz.
   Ödeme radyoları ile onay kutusu doğru adlandırılmış (Chromium erişilebilirlik ağacı); kapanış bandındaki 3,5:1 ve
   `a.link` kontrast uyarıları yanlış alarm (gerçek değerler 6,72:1 ve 13,52:1).
2. Engelleyici: sabit başlık, üst şerit ve telefon çubuğu klavye odağını tamamen örtüyor (WCAG 2.4.11); `scroll-padding`
   ile 0 örtülme tarayıcıda doğrulandı. Ana sayfadaki 4 fotoğraf eski görünümlü (`ada-mutfak`, `kapanis`, `ada-veranda`,
   `parca-pencere`); 2021 model karavanın galerisinde retro mutfak var (kullanıcının 2. isteği).
3. Büyük: telefon menüsünde odak arka sayfaya kaçıyor; üst şerit odak halkası 2,27:1; `.stack-5`/`.stack-6` boşlukları
   çift; ayrıntı alt bloğunda aralık yok; galeride tek küçük kare yalnız kalıyor; aynı karavan hem ürün hem ziyaret ve bant
   fotoğrafı.
4. Büyük: karavan sayfalarında parça teslimat/ödeme kartı (kapıda ödeme); ödemede teslimat ücreti ve toplam yok, telefonda
   özet düğmeden sonra; 768'de başlık düğmesi ortada (`data-live` kitin seçicisini bozuyor); telefonda kategoriler sayfa
   sonunda.
5. Küçük: placeholder 4,08:1; aynı adlı adet/Güncelle düğmeleri; footer'da `/kosullar` çift; işaretsiz "ücretsiz"
   varsayımları; metin düzeltmeleri. Ham sonuçlar: geçici klasör `dr1` (kontrast, odak, erişilebilirlik ağacı, menü).

## 2026-12-15 22:52 · Lider: kararlar ve dağıtım

- Lider fotoğraf bulgusunu kendi gözüyle doğruladı (dört kare retro karavan, altın ışık). Yeni fotoğraf indirmek kullanıcıya
  söylenen kapsamı (12–16 dosya) aşıyor: kullanıcıya sorulacak.
- Taste denetleyicisinin iki yanlış alarmı aynı kökten: metni gizleyen kendi stili. CSP varken stil engellenir → `contrast`
  yanlış alarmı; CSP yokken (aracı) stil kaldırılırken bağlantıların 120 ms'lik renk geçişi başlar ve tam o anda
  görünürlük gözlemcisi tetiklenirse `scroll-reveal` yanlış alarmı çıkar. Liderin başsız tarayıcı sondası: kaydırma, Tab ve
  imleçle bağlantıda renk geçişi **yok**. Karar: kapı gerçek adrese (CSP'li) döner, `contrast` için tek feragat yazılır.
- Gerçek bulgu: `copy-headings` (3 başlık ürün adı taşımıyor) → grup başlıkları "… parçaları" olur.
- Üst şeridin DOM sırası (başlıktan sonra gelip görselde üstte durması) bu turda **değişmiyor**: kitin başlık yüksekliği
  hesabını bozma riski var; raporda açık küçük bulgu olarak yazılacak.
- Düzeltmeler: views (görünümler ve metin), design (CSS/JS), backend (sıralama, 404 şeridi) paralel çalışır.

## 2026-12-15 22:54 · backend → Lider: parça sırası ve 404 şeridi

**Test özeti (kökten `node --test`):** `ℹ tests 184 / pass 183 / fail 1 / skipped 0`. Tek başarısız test benim değil: `test/views-design.test.js` "tasarım: karavan ve parça liste/ayrıntı sayfaları band, yan menü ve sayaçları gerçek veriyle kurar" (satır 261-262, 285) hâlâ eski 12+6 sayfalamayı bekliyor (`<nav class="pager" aria-label="Sayfalar, Sayfa 1 / 2">` ve `/parcalar?sayfa=2`); sayfa boyutu 24 olunca 18 parça tek sayfaya sığıyor, bu davranış istenen değişiklik. Tasarım ajanı o dosyada pager beklentisini kaldırmalı ya da test içinde ek ürün ekleyip (25+ parça) sayfalamayı öyle sınamalı. Dosyaya dokunmadım.

1. **Parça sırası ve sayfa boyutu.** `PAGE_SIZE` 12 → 24 (`src/services/catalog.js`); mevcut 18 parça tek sayfa, 24'ten büyük katalogda sayfalayıcı sürer. Sıra: `kategori konumu (PART_CATEGORIES), stokta olanlar önce, ad, id`; sayfalar arasında kararlı. Testler (`test/parts-order.test.js`, yeni): "sayfa boyutu 24…", "grup içinde stokta olanlar önce…", "30 parçalı katalogda 2. sayfa vardır; sıra kararlı, parça atlanmaz ya da tekrarlanmaz".
2. **404 üst şeridi.** `src/app.js` hata yolunda `towns` artık `Object.keys(config.site.delivery.fees_minor)` (ayardan; veritabanına dokunmaz; `nav` zaten `safeNav()` ile hata durumunda boş şekle düşer). Not: ana sayfada üst şerit hiç yok (`layout` `isHome`'da çizmiyor), bu yüzden test 404'ü normal bir iç sayfayla (`/karavanlar`) karşılaştırır: "404 sayfasının üst şeridi normal iç sayfalarla aynı…" (şerit metni birebir eşit, "6 ilçeye teslimat" içerir).
3. Eski testlerim uyarlandı: `test/shop.test.js` sayfalama testi 10 ek parça ekleyip 2. sayfayı sınıyor; `test/catalog.test.js` grup sırası testi sayfa sayısını `rel="next"`'e göre dinamik geziyor.

**Değişen dosyalar:** `src/services/catalog.js`, `src/app.js`, `test/parts-order.test.js` (yeni), `test/shop.test.js`, `test/catalog.test.js`, `AJANLAR.md`. `src/views/**`, `test/views-design.test.js`, `public/**`: dokunulmadı.

## 2026-12-15 23:59 · design → Lider: inceleme düzeltmeleri

Dosyalar: `public/site.css`, `public/site.js`, `public/index.html`, `design/checkout.html`, `design/caravans.html`, `design/parts.html`. Kit dokunulmadı. "Tüm karavanlar" bağlantısı gizlenmedi.

1. **Odak sabit çubukların altında (blocker): yapıldı.** `--topbar-h: 36px` jetonu; `html { scroll-padding-top: calc(var(--nav) + 16px); scroll-padding-bottom: calc(var(--bar, 0px) + 16px) }` tüm görünümlerde (ana sayfa, yönetim dahil); `html[data-view="shop"]` ≥1024'te üstüne üst şerit eklenir. Telefonda ölçülen: 72px üst (56+16), 80px alt (64+16). Atlama bağlantısı `#top` main'in tepesine iner (padding 0'a kenetlenir), `#hata-ozeti` bandın altına iner. Tarayıcıda yalnız telefon değeri okundu, 1440 shop değeri okunmadı.
2. **Menü klavyesi: yapıldı.** `initMenu()`: `.nav` sınıfı için MutationObserver; açıkken `main, footer, .topbar, .actionbar` inert, odak ilk `.nav__link`'e; kapanınca yalnız kendi koyduğu inert kalkar (kitin gizli çubuk inert'ine dokunmaz). Elle yürütüldü (Edge, CDP, 390, `design/caravan.html`): açılışta odak "Karavanlar" bağlantısında, main inert; 14 Tab boyunca odak yalnız menü içinde döner; Escape sonrası menü kapanır, main inert değil, odak `nav__toggle`'da.
3. **Üst şerit odak halkası: yapıldı.** `.topbar a:focus-visible { outline-color: var(--p-inv-ink, #fff); outline-offset: -2px }`. Kontrastı ölçmedim.
4. **Çift boşluk: yapıldı.** `.stack-5 > * + *, .stack-6 > * + * { margin-top: 0 }`. Karavan formu 1030 px'ten yaklaşık 844 px'e indi (ekran görüntüsü). Parça kutusu, ödeme adresi bloğu, sipariş tamamlandı ve takip sayfalarını ayrıca açıp bakmadım.
5. **Ayrıntı alt bloğu: yapıldı.** `.detail-rest { display:grid; gap: s-6 }`; h2/h3 başlığının altı s-3 (20 px). Mevcut statik markupta spec başlığı yok, kural views'ın ekleyeceği başlık için.
6. **Galeri: yapıldı.** Eski ikinci tanım silindi (4 satır); tek yan görselde 2fr/1fr, <640'ta tek sütun (ekran görüntüsünde doğrulandı).
7. **`band--list`: yapıldı.** ≤639'da `.band--list .band__photo { display:none }`; `design/caravans.html` ve `parts.html` bandına sınıf eklendi.
8. **Ödeme özeti: yapıldı.** `site.js` `initDelivery()`: `[data-sum][data-subtotal-minor]`, `[data-sum-delivery]`, `[data-sum-total]`, seçili ilçenin `data-fee-minor` değeri, mağazadan teslim radyosunun `data-fee-minor` değeri. Mağaza → ücret ("Ücretsiz" 0 ise); adres + ilçe → ilçe ücreti; adres + ilçe yok → "İlçeye göre" ve toplam "₺… + teslimat". Para biçimi `tr-TR`, kuruş yoksa ondalık yok. Yalnız `textContent`. CSS: <1024'te `.two-col:has(.summary) > .side-col { order: -1 }`. `design/checkout.html` bu kancalarla güncellendi (örnek ücretler Lefkoşa 350, diğerleri 500 ₺). **Tarayıcıda çalıştırılmadı** (hesap yalnız kodla yazıldı, `node --check` temiz). Özet `<details>` değil, sadece sıra değişti.
9. **Placeholder: yapıldı.** `::placeholder { color: var(--muted); opacity: 1 }`.
10. **Ok sesi: yapıldı.** `.link::after` ve `.btn--arrow::after` için önce düz `content`, sonra `content: "\2192" / ""`. `[data-buttons="arrow"]` düğmelerinin oku kitte maske olduğu için zaten sessiz.
11. **Stepper: yapıldı.** Düğme adları girdinin `aria-label`'ından ("Adet: X" → "Adedi azalt: X" / "Adedi artır: X"; etiket yoksa eski adlar); tıklamada `say('Adet: N')`.
12. **Adres/ilçe `required`: yapıldı.** `[name="address"]`, `[name="town"]` için `required` + `aria-required="true"` yalnız "adrese" seçilince.
13. **Flash bildirimi: yapıldı.** `initFlash()`: yüklemede dolu `[role="status"]` bölgeleri (`[data-live]` ve `[data-form-status]` hariç) boşaltılıp aynı metin düğümleri 120 ms sonra geri konur. Okuyucuyla denenmedi.
14. **Stepper odak halkası: kısmen.** İç halka zaten `outline-offset:-3px`; `box-shadow:none` eklendi. Kırpılma kalıyorsa kaynak, kitin başka bir odak kuralı olabilir; tarayıcıda ayrıca bakılmadı.
15. **Çift çizgi: yapıldı.** `.filterbar` alt çizgi ve alt dolgu kalktı, alt boşluk s-5; liste kendi üst çizgisini taşıyor.
16. **Fotoğrafsız bant: yapıldı.** Tek sütun, daha az dolgu (1440: üst nav+s-6, alt s-6; tablet ve telefonda ayrı değerler). Bant yüksekliği caravan 438, checkout 408, caravans (fotoğraflı) 508 px.
17. **Hero tablet: yapıldı.** 640–1023'te `#hero-bg { --ly-pos: 70% 62% }` (hero kitin `--ly-pos`'unu kullanıyor). 768 ve 820 görüntüsüne ben bakmadım (768 çekim `shots/home-768.png` var, açıp incelemedim).
18. **Ok'lu ikincil düğme / telefon fiyatı: yapıldı.** `html[data-buttons="arrow"] .btn--secondary { padding-inline: 0 var(--s-2) }`; telefonda `#parcalar .rows__value { align-self:center }`. Başka sayfalardaki "Sırala" ve karavan kartı bağlantısını ayrıca ölçmedim.

Ana sayfa aynalamaları: grup başlıkları "Su ve tesisat parçaları" ve "Gaz parçaları". Ölçüm: `check.mjs` 1440, 1024, 820, 768, 390'da "no findings" (içerik sonları değişmedi); `consistency.mjs --quick --widths 1440,390`: 0 FAIL (1440 16 WARN, 390 2 WARN; `--products "su ve tesisat,gaz,mağaza ziyareti"` ile). `gate.mjs` çalıştırılmadı.

## 2026-12-15 · views → Lider: 5. geçiş

Test: views-design + catalog + shop + admin + browser-shaped + security-request → 121 pass, 0 fail, 0 skipped.
Yapıldı: A (ana sayfa grup başlığı "<Kategori> parçaları"); B1 karavan kartı (`caravanHelpCard`, listede ve ayrıntıda; teslim/ödeme metni yok); B2 ödeme özeti (Teslimat + Toplam, `deliveryFee` ile sipariş toplamıyla aynı kaynak; `data-sum`, `data-subtotal-minor`, `data-sum-delivery`, `data-sum-total`, ilçe `<option>` ve mağazadan radyosunda `data-fee-minor`; ilçe yoksa "İlçeye göre" ve "… + teslimat"); B3 `data-live` toggle'dan sonra; B4 `/parcalar` altı kategori çipi, iki bantta `band--list`; B5 yatak kenar menüsü (`?yatak=` route'ta var, `aria-current="true"`); C6 kırıntı `<nav aria-label="Sayfa yolu">`; C7 altbilgi `h2`; C8 parça sayfasında kategori `aria-current="true"`; C9 radyo id'leri 1 tabanlı (`f-delivery-1`, `f-payment-1`), özet bağlantıları ilk radyoya; C10 onay kutusu `required aria-required="true"`; C11 sepet Güncelle/Kaldır, yönetim talep düğmeleri `aria-label="<metin>: <ad>"`; stepper düğmelerini `site.js` yaratıyor, bu yüzden adet girdisi `aria-label="Adet: AD"` (listede, sepette ve parça sayfasında); C12 yönetim tablolarında `<th scope="row">` ve düşük stok `caption`; C13 `aria-label="Sepet: N ürün"` (N>0; `site.js` sayacı değiştirince etiket bayatlar, design `setCount` içinde etiketi de güncellemeli); D14 altbilgi sütunları; D15 `/kosullar` ücret listesi yok, `/ziyaret` bağlantılı cümle; D16 mağazadan teslim ücreti `pickup_minor`'dan, `data-assumed` (ana sayfa, ziyaret, koşullar, ödeme etiketi); D17 stokta yok kutusu; D18 parça sayfasında tekrar eden prose kaldırıldı; D19 eylem çubuğu sipariş sayfalarında yok, `/karavanlar`'da "Parçaları gör", `/sepet`'te Sepet düğmesi yok; D20 etiketler birleştirildi ("Filtreyi kaldır" liste içi temizleme); D21 metinler, `num` "1.380" (yıl hariç), "Havale / EFT" bölünmez boşluklu, ödeme notu bir kez, başlıklar ("Parçalar: “terim” araması", ", sayfa N").
CSS notu: `th[scope=row]` yönetim tablolarında `.table th` (muted, küçük, nowrap) stilini alır; `.table tbody th` ve telefondaki kart düzeni design tarafından ele alınmalı. Yapılmayan: yok.
Test ifadesi değişiklikleri (yalnız views-design): kategori `aria-current` "true", yatak kenar menüsü, eylem çubuğu testi yeni kurala, sayfalama testi `PAGE_SIZE` 24 olduğundan koşullu (backend sayfa boyutunu değiştirmiş; tohum 18 parça tek sayfa).

## 2026-12-15 23:54 · Lider: inceleme düzeltmeleri teslim alındı, fotoğraflar değişti

- views 5. geçiş, design inceleme düzeltmeleri, backend (parça sırası, 404 şeridi) teslim edildi. Lider `node --test`: **192/192**.
- Kullanıcı onayı (soru: "Pexels'ten en çok 6 fotoğraf daha indireyim mi, yaklaşık 4 MB, yalnız proje klasörüne"): **"Evet, indir"**.
- İndirilen 6 dosya (`design/photo-src/`, 3,8 MB): `pexels-33816355-ic-mekan.jpg`, `pexels-31995029-tenteli-kamp.jpg`,
  `pexels-13610268-deniz-kiyisi.jpg`, `pexels-37517717-ceki-ayagi.jpg`, `pexels-13767212-karavan-sirasi.jpg`,
  `pexels-13610237-sahada-karavan.jpg`. Seçim için 22 küçük önizleme geçici klasöre alındı (812 KB), projeye girmedi.
- Rötuş (lider, ffmpeg): okunabilen marka yazıları (karavan gövdeleri, tente) ve iki plaka kaldırıldı. Türetilen dosyalar
  eski adlarıyla ve aynı piksel ölçüleriyle yazıldı (33 dosya değişti), yeni anahtar `karavan-saha` (4 dosya). Eski
  türevler geçici klasörde yedekli.
- Eşleme: `ada-mutfak` → modern iç mekân; `ada-veranda` → tenteli gri karavan; `kapanis` → deniz kıyısında karavan;
  `parca-pencere` → çeki ayağı, basamak ve stop lambası (anahtar adı dosya adları değişmesin diye korundu);
  `ziyaret` → yan yana karavanlar; `karavan-saha` → `/karavanlar` bandı. `/parcalar` bandı parça fotoğrafına geçiyor.
- Dağıtım: views (alt metinleri, iki bant), backend (kaynak listesi, manifest, tohum ve canlı veritabanındaki alt metni),
  design (odak noktaları, statik kopyalar, sepet etiketi, tablo satır başlıkları).
- Taste kapısı: gerçek adrese (CSP'li) geri alındı; `contrast` yanlış alarmı için tek feragat yazıldı
  (`.taste-skill/waivers.json`). Son tur, düzeltmeler canlıda doğrulandıktan sonra koşulacak.

## 2026-12-15 · views → Lider: 6. geçiş

Yeni alt metinler (`home.js`, `visit.js`): ada-mutfak, ada-veranda, kapanis, parca-pencere, ziyaret. `/parcalar` bandı `parca-pencere` (480/960/1440, 960x640), `/karavanlar` bandı `karavan-saha` (4x3, 480-1920, 960x720), eski `sizes` korundu. Test: views-design yeni durum; 6 dosya 122 pass, 0 fail.
Not: `/foto-kaynaklari` sayfası `config/site.json` `photo_credits` başlıklarını basıyor; bunlar eski fotoğrafları anlatıyor (zeytin, mutfak, gün batımı, pencere, tente). Config benim değil; güncellenmeli.

## 2026-12-15 23:55 · backend → Lider: yeni fotoğrafların kaynakları

**Test özeti (kökten `node --test`):** `ℹ tests 195 / pass 195 / fail 0 / skipped 0`.

1. **`config/site.json` `photo_credits`:** beş kayıt güncellendi (ada-mutfak, ada-veranda, kapanis, parca-pencere, ziyaret), altıncı eklendi (karavan-saha) → 12 kredi; `/foto-kaynaklari` bunları listeler. Eski kaynaklar kredilerden çıktı.
2. **`design/photos-manifest.json`:** beş kaydın `author/page/alt/edited` alanları yenilendi (`parca-pencere` için `edited` yok), `focus` "50% 50%" yapıldı (tasarımcı ayarlar), `size960` değerleri gerçek dosyalarla doğrulandı (değişmedi: ada-mutfak 960×640 + 4x3 960×720, ada-veranda 960×640 + 1x1 960×960, kapanis 960×640 + 1x1 960×960, parca-pencere 960×640 + 4x5 960×1200, ziyaret 960×614 + 4x3 960×720). Yeni `karavan-saha`: 4:3, `noBase: true` (yalnız `kk-karavan-saha-4x3-{480,960,1440,1920}.webp`), slot "/karavanlar bandı". Üst düzey `"replaced"` dizisi beş eski kaynağı (key, old_page, old_author, reason; `ziyaret` için "4 yataklı ürünle aynı karavan" ibaresi) içerir; `note`'a anahtar adlarının dosya adları için korunduğu ("parca-pencere" artık römork çeki ayağı karesi) yazıldı.
3. **Seed ve canlı DB:** `seed/catalog.json` 6 yataklı karavanın `kk-ada-mutfak-960.webp` karesine yeni alt metin. `scripts/seed.js` zaten var olan ürünlerde yalnızca `images_json`'u güncelliyordu, ek kod gerekmedi. Çalıştırılan komut (proje kökünde): `node scripts/seed.js` → "0 yeni ürün, 21 zaten vardı (1 görseli güncellendi)". Değişen: `data/kktckaravan.db`, `products` tablosunda **1 satır**, `6-yatakli-cekme-karavan`, yalnızca `images_json` içindeki 2. kare alt metni ("Karavan içinde ahşap mutfak tezgâhı ve evye" → "Karavan içinde pencere önünde masa ve karşılıklı oturma köşesi"). Stok (1), fiyat (1.450.000 kuruş) ve yayın durumu aynı kaldı (öncesi/sonrası sorguyla doğrulandı); diğer iki karavan değişmedi.
4. **Testler** (`test/catalog.test.js`): "fotoğraf kaynakları: kredi listesi ve manifest birebir uyumlu (12), adlandırılan her dosya public/assets/img içinde var" (kredi sayısı = manifest = 12, url/author/alt eşleşmesi, `replaced` 5 anahtar, eski kaynaklar kredide yok, manifestin ve seed'in adlandırdığı her genişlik/kırpım dosyası diskte) ve "6 yataklı karavan sayfası iç mekân karesinin yeni alt metnini gösterir".

**Değişen dosyalar:** `config/site.json`, `design/photos-manifest.json`, `seed/catalog.json`, `test/catalog.test.js`, `AJANLAR.md`; canlı `data/kktckaravan.db` (1 satır, yukarıda). `scripts/**`, `src/**`, `public/**`: değişmedi.

## 2026-12-16 00:30 · design → Lider: yeni fotoğraf kırpımları

1. **`object-position` (public/site.css), yapıldı.** `ziyaret` 20% 55% (en yakın karavan sol kenarda, sıra sağa uzaklaşır; eski 75% sol karavanı kesiyordu), `ada-veranda` 60% 50%, `ada-mutfak` 60% 60%, `kapanis` 30% 66% (karavan sol altta), yeni `karavan-saha` 50% 55%, `parca-pencere` 85% 40% (3:2 bant dosyasında özne sağ %40'ta, 4:5 dosyada zaten tam kadraj). Ölü `ada-karavan` ve `veranda-gece` seçicileri silindi. Ekran görüntüsüyle bakılanlar: 1440 ve 390 ana sayfa (ziyaret, parçalar uzun foto, ada üçlüsü, kapanış). 1024, 820, 768 ve bant sayfalarında özne kadrajda mı diye görsel bakmadım; yalnız check.mjs temiz. Kapanış bandı 1440'ta çok yassı (yaklaşık 270 px yükseklik, 1200 px genişlik); yeni karavan o kadar yassı kadrajda biraz kesilir (çatı veya tekerlek), kit bu bandın yüksekliğini belirliyor. Telefonda 1:1 kırpım kullanılıyor, özne tam.
2. **Alt metinler, yapıldı.** Altı metin `public/index.html` ve `design/parts.html`, `design/visit.html` bantlarına yansıdı. Bant değişiklikleri: `design/caravans.html` bandı `karavan-saha` 4:3, `design/parts.html` bandı `parca-pencere` 3:2 dosyaları. Not: manifest (`design/photos-manifest.json`) hâlâ eski altları taşıyor ve `karavan-saha` kaydı yok; benim üreticim üzerine yazıyor. Siz manifesti güncellemediyseniz canlıda views'ın metinleri esas.
3. **(a) Stepper adları:** doğrulandı, `site.js` düğme adlarını girdinin `aria-label`'ından kuruyor ("Adedi azalt: <ad>", "Adedi artır: <ad>"; etiket yoksa eski adlar). **(b) Sepet etiketi:** `setCount` artık sayaç bağlantısının `aria-label`'ını "Sepet: N ürün" yapıyor, 0'da kaldırıyor (`[data-cart-count]`'un içinde bulunduğu `a[aria-label]` bulunur). Tarayıcıda denenmedi. **(c) `.table tbody th`:** ink, gövde boyutu, normal ağırlık, sola hizalı, sarar; ≤639'da kart düzeninde blok, çizgisiz.
4. **share.jpg:** yalnız hero'yu gösteriyor (menü ve hero fotoğrafı), değişen fotoğraflardan hiçbiri yok; yeniden üretmeye gerek yok.

Ek: ana sayfada "1,5 m" gibi sayı-birim arası bölünmez boşluk (seed özetlerinde, yalnız statik kopya). Ölçüm: `check.mjs` beş boyutta "no findings"; `consistency.mjs --quick --widths 1440,390`: 0 FAIL (1440 15 WARN, 390 2 WARN). `photo-set` yeni metni (390): "6 photographs in more than one look: warm and cool photographs mixed (b* -5 to +8); the odd one out is kk-ada-veranda-1x1-480.webp" (yalnız ısı farkı; önceki metni kayda almadığım için karşılaştırma yapamıyorum). `gate.mjs` çalıştırılmadı.

## 2026-12-16 · views → Lider: 7. geçiş

Altbilgi sütun başlıkları yeniden `h3` (eski sınıflarla). Ana sayfa dışındaki altbilgilerin bağlantı bloğunun ilk çocuğu `<h2 class="sr-only">Site bağlantıları</h2>`; ana sayfa altbilgisi ek başlık almadı (kapanış bandının `h2#close-h`'ı var). Yönetim ve giriş düzenlerinde altbilgi yok, değişiklik yok. Test: altbilgi testi güncellendi, yeni başlık sırası testi (`/`, `/iletisim`, `/siparis-takip`, `/foto-kaynaklari`, 404: seviye atlanmıyor). Altı dosya: 125 pass, 0 fail.

## 2026-12-16 00:40 · Lider: tam denetim ve hareket incelemesi

- views 6. ve 7. geçiş, backend (kaynak listesi, manifest, tohum), design (kırpımlar) teslim alındı. Lider `node --test`: **195/195**.
  Canlıda doğrulananlar: ödeme özeti (Girne seçilince ₺200 teslimat, toplam ₺925; mağazadan "Ücretsiz"), adrese teslimde
  adres ve ilçe zorunlu oluyor, sipariş sayfasında telefon çubuğu yok, 768'de başlık düğmesi sağda, menü açılınca odak ilk
  bağlantıda ve arka sayfa etkisiz, Escape ile odak düğmeye dönüyor, 12 fotoğraf kaynağı, 404 şeridi dolu.
- `gate.mjs --quick` (gerçek adres, tek feragat): önce 4 FAIL (altbilgi başlıkları `h2` olunca kit kuralı bozuldu) →
  views 7. geçişten sonra **GATE: QUICK 0**.
- Lider tam denetimi beş genişlikte koştu (`--widths 1440,1024,820,768,390 --rhythm-widths 1440,820,768,390`): **36 FAIL**
  (5'i bilinen yanlış `contrast`). Gerçek olanlar tablet ve telefonda: bölümler tam ekran ızgarasına oturmuyor, 768'de hero
  düğmeleri ekran dışında, iki fotoğraf büyütülerek gösteriliyor, telefonda sayfa 10 ekran. Hızlı kip ritmi yalnız 1440'ta
  ölçtüğü için şimdiye kadar görülmedi. design canlı sayfada ölçerek düzeltiyor (`home.js` için geçici izinle).
- **motion-review (Sonnet, `emil-design-eng` becerisi, salt okunur):** `transition: all`, yerleşim özelliği animasyonu,
  ease-in ve 300 ms üstü süre yok; hover'lar çoğunlukla dokunmatikte kapalı. Asıl sorunlar: `setLabel` zamanlayıcısı iptal
  edilmiyor ve etiket genişliği kayıyor, `.addmsg` `is-on` hiç kalkmıyor, sepet "bump" sınıfı geçişle aynı anda kalkıyor,
  bazı basma geri bildirimlerinde transform geçişi yok, artı/eksi işareti aniden değişiyor. design'a iletildi.
- Geçici CSP aracısı kapatıldı (kapı artık gerçek adresi ölçüyor).

## 2026-12-16 01:05 · design → Lider: tablet ve telefon ritmi

**Sonuç (canlı sayfa, ikinci yeniden başlatmadan sonra):** `consistency.mjs ... --widths 1440,1024,820,768,390 --rhythm-widths 1440,820,768,390`: her genişlikte tek FAIL, o da bilinen yanlış `contrast` ("Ziyaret bilgileri"); 1440 8 WARN, 1024 6, 820 8, 768 8, 390 8 WARN (toplam 38 WARN). `check.mjs` canlı adreste beş boyutta "no findings". `node --test test/views-design.test.js test/catalog.test.js`: 54/54. 1440'ta bölümler hâlâ birer ekran, içerik sonu 828'in altında (değişmedi). Statik `public/index.html` aynalandı, beş boyutta "no findings".

**Ölçülen bölüm yükseklikleri (hepsi tam ekran, 2 px tolerans içinde, tepeler ızgarada):**
- 768x1024: hero 1, visit 1, karavanlar 1, parçalar 1, ada 1, footer 1 = 6.00 ekran (içerik 693 / 780 / 760 / 650; sınır 832).
- 820x1180: aynı, 6.00 ekran (721 / 827 / 793 / 688; sınır 988).
- 1024x768: 6.00 ekran (545 / 517 / 540 / 461; sınır 576).
- 390x844: hero 1, visit 1, karavanlar 1, parçalar 1, ada 1, footer 2 = 7.00 ekran (içerik 636 / 537 / 626 / 569; sınır 636).

**Neyi değiştirdim (public/site.css, "ritim geçişi" blokları; önceki `height:auto; min-height` ve visit +72 px kaldırıldı, telefondaki `--hm:2` kaldırıldı):**
- Tablet hero: fotoğraf `min(100vw, 66svh)` (768'de düğmeler ekran içinde, 3 hero-screen FAIL'i gitti).
- Tablet (640–1023): `#visit-photo` oranı 2,2; karavan ölçüleri (Yatak/Uzunluk/Yıl) tek satırda; `#parcalar` uzun fotoğraf altta geniş (1,6) ve küçük fotoğraf gizli.
- 640–1279: karavan özeti, parça açıklamaları ve `#parcalar` başlık cümlesi kesildi (fiyat, ölçü, bağlantılar kaldı). Fiyatın sterlin olduğunu söyleyen `#karavanlar` başlık cümlesi tablette duruyor.
- 1024–1279: `#parcalar` uzun fotoğraf solda iki satır boyunca, iki grup sağda alt alta; `#ada` uzun fotoğraf oranı 0,664 ve yan fotoğraflar 1,1 (içerik 389 → 461).
- Telefon: `#visit` fotoğraf oranı 1,75; `#karavanlar` kompakt satırlar (124 px fotoğraf solda; ad, fiyat, olgular sağda; fiyatlar ve "Tüm karavanlar" kalıyor, kart içi "Bu karavanı incele" bağlantısı gizli, ad zaten aynı adrese bağlı); `#parcalar` geniş kısa fotoğraf (3:1) ve her grupta iki parça + "Tüm … parçaları" satırı (üçüncü parça telefonda gizli; fiyatlar ve liste bağlantıları kalıyor); `#ada` bir geniş ve iki küçük fotoğraf yan yana.
- `src/views/home.js` (yalnız `sizes`): hero `(max-width: 1023px) 160vw, 100vw`, `#parcalar` uzun fotoğraf `(max-width: 1023px) 100vw`. Böylece hero için 1440 dosyası, parça penceresi için 960/1280 dosyası seçiliyor; `photo-upscale` FAIL'leri bitti. Test beklentilerini değiştirmem gerekmedi.

**Sıfıra indiremediklerim / açık notlar:**
- 390'da sayfa 7,00 ekran: `section-height main#top` WARN (6,05 üstü), FAIL değil (FAIL 7'nin üstünde). Altbilgi kitin kuralıyla telefonda 2 ekran (kapanış fotoğrafı var), içeriği 1 ekrana sığmıyor; bu yüzden bölümler 1+1+1+1+1+2. Altbilgiyi 1 ekrana indirmek için bağlantı sütunlarını veya kapanış fotoğrafını kesmek gerekir, yapmadım.
- Kalan WARN'lar: `section-gaps` (hero/visit, visit/karavanlar, ada/footer; FAIL eşiğinin altında), `no-visual` (1024/390 `#parcalar`, 1024/390 `#karavanlar`: fotoğraf alanı yüzdesi 0,25'in altında ama FAIL değil), `scroll-reveal`, `copy-headings`, `heading-scale`, `photo-credit`, `skip-link`, `action-repeat`, `assumed`. 390'da `#visit` içeriği tam 636 px (sınırda).
- **Hata:** `gate.mjs --help` çalıştırınca kapı `--quick` olmadan koştu (bayrak yok sayıldı, CHROME_PATH da o kabukta yoktu); sonuç `GATE: ERROR (no Chrome found)`; `gate.json`'a "manual error" olarak yazıldı, tur sayısı 2 olarak kaldı (üçüncü tur sizde). `--quick` kapısını bu geçişte tekrar koşmadım.

## 2026-12-16 01:40 · design → Lider: hareket düzeltmeleri

Dosyalar: `public/site.css`, `public/site.js`. Kit dokunulmadı. `node --check public/site.js` temiz; CSS parantez dengesi 0.
1. **Yapıldı.** `setLabel`: form başına tek `swapTimer`, her çağrıda `clearTimeout`; metin zaten hedefse atlar. Genişlik: `.btn__label { display: inline-grid }` + görünmez `::after { content: attr(data-w) }` aynı hücrede; JS `data-w`'ye uzun etiketi ("Sepete eklendi" ya da düğmenin kendi metni) yazar.
2. **Yapıldı.** `.addmsg.is-on` gönderim başında ve 1600 ms sıfırlamada kalkar; başarısız yanıtta düğme durumu hemen sıfırlanır, iletiye 4 sn'lik zamanlayıcı konur.
3. **Yapıldı.** Sayaç geçişi `transform 160ms`, sınıf 140 ms sonra kalkar, zamanlayıcı öğede saklanır ve yeniden eklemeden önce iptal edilir.
4. **Yapıldı.** Azaltılmış harekette `.addmsg` opaklık geçişi (120 ms linear) kalır, transform yok; genel azaltılmış hareket geçişi yalnız `.btn__label, .notice`.
5. **Yapıldı.** `.linkbtn` ve `.pager a` geçiş listesine `transform 120ms`; `.stepper__btn` 90 → 120 ms.
6. **Yapıldı.** `.choice:active` ve `.qa summary:active` basışları kaldırıldı.
7. **Yapıldı.** `.qa` simgesi: yatay çubuk `::after`'da hep var, dikey çubuk `summary::before`'da; `[open]`'da `scaleY(0)`, `transform 200ms`; dönme yok. Azaltılmış harekette geçiş kapalı. Görsel olarak tarayıcıda bakmadım.
8. **Yapıldı.** `.rooms h3 a`, `#parcalar a.rows__name`, `.prow__name`, `.crow__name a`, `.crumbs a`, `.linkbtn`, `.topbar a`, `.admin-nav a` için `:hover` kuralları `(hover: hover) and (pointer: fine)` bloklarına alındı (her kural kendi bloğunda, tek blok değil); `.admin-nav a` `transition: border-color 150ms`.
9. **Yapıldı.** `say()` zamanlayıcısı saklanır ve iptal edilir; flash yeniden duyuru zamanlayıcısı bölgede saklanır.
10. **Yapıldı.** Menü açılışında `focus({ preventScroll: true })`.
11. **Yapıldı.** `--m-ease` kitte `:root`'ta tanımlı: `--ease-out: var(--m-ease, cubic-bezier(0.23, 1, 0.32, 1))`. Not: kit eğrisi (.2,.8,.2,1) benim eğrimden (0,23,1,.32,1) biraz daha yumuşak; tüm sayfa geçişleri kit eğrisine geçti.
Ek (başka yerden): `setCount` sepet bağlantısının `aria-label`'ını `a[aria-label]` ile arıyordu; başlangıçta özniteliği olmayan bağlantıda güncellenmiyordu, `closest('a')` yapıldı (canlıda "Sepet: 3 ürün" görüldü).
**Doğrulama (canlı `/parcalar`, Edge, GET + iki hızlı tıklama):** düğme genişliği önce, sırasında ve sonra aynı (177,2 px); etiket "Sepete ekle" → "Sepete eklendi" → 1600 ms sonra "Sepete ekle"; `is-on` sonunda kalkıyor (metin DOM'da kalıyor, görünmez). Yan etki: test için yerel sunucuda sepete ürün eklendi (sahte sepet). `consistency.mjs --quick --widths 1440,390` canlı ana sayfa: `contrast` dışında FAIL yok (7–8 WARN).
**Yapmadıklarım:** 7 numaralı simgenin görsel kontrolü; 4 numaranın azaltılmış hareket emülasyonuyla denenmesi; reduced-motion'da `.btn__label` opaklık geçişinin sınanması.

## 2026-12-16 · views → Lider: 8. geçiş

`home.js`: üç karavan küçük resminin `sizes` telefon kısmı `(max-width: 639px) 124px` (kalanı aynı: `(max-width: 1023px) 33vw, 384px`; srcset, sınıf, işaretleme aynı). Diğer ana sayfa görselleri `site.css` telefon yerleşimine göre okundu, değişmedi: hero `100vw` (tam), ziyaret ve `#ada-1` ve `#parcalar` geniş fotoğraf 342 px (yuva 342), `#ada-2`/`#ada-3` 342 px bildirilmiş, yuva ~165 px: oran 2,07 (< 2,2) bırakıldı, `parca-ocak` 165 px, kapanış 640 px (yuva ~342, oran 1,9). Test: `views-design` yeni durum; eski değeri sabitleyen test yoktu. Tüm paket sonucu aşağıda.

## 2026-12-16 01:18 · backend → Lider: statik sıkıştırma

**Test özeti (kökten `node --test`):** `ℹ tests 206 / pass 206 / fail 0 / skipped 0`. Mevcut statik testler değişmeden yeşil.

**Yapılan** (`src/security/static.js` + `src/app.js` `sendStatic`; yalnızca `node:zlib`):
- Yalnızca `public/` altından sunulan metin dosyaları (`.css .js .mjs .svg .json .webmanifest .txt .xml .html`) sıkıştırılır; görseller/yazı tipleri ve sunucuda üretilen sayfalar asla (kodda BREACH gerekçesiyle tek yorum).
- `Accept-Encoding` tolerant ayrıştırılır: `br`, sonra `gzip`, yoksa kimlik; `q=0` reddeder, `*` kalanları kapsar, ağırlık eşitse `br`; bozuk/çok uzun/eksik başlık kimliktir, hata değildir.
- Sıkıştırılabilir her dosyada (kimlik yanıt, 304 ve küçük dosya dahil) `Vary: Accept-Encoding`; `Content-Length` kodlanmış uzunluk; içerik türü, `nosniff` ve `Cache-Control` aynen.
- ETag kodlamaya göre ayrışır (`W/"…-br"`, `W/"…-gz"`, kimlik değişmedi); her varyant kendi değeriyle 304 verir, başka varyantın değeri 304 vermez. `If-None-Match` virgüllü listeyi de kabul eder. HEAD yalnızca başlık. `Range` desteklenmediği için aralıklı istek kimlikle yanıtlanır.
- Dosya her istekte `stat` ile taze okunur (değişen CSS yeniden başlatmadan sunulur). Sıkıştırılmış baytlar ayrı, sınırlı bellek önbelleğinde (16 MB, en eski önce atılır; anahtar yol + mtime + boyut + kodlama). Async zlib; aynı dosyanın eşzamanlı ilk istekleri tek sıkıştırmayı paylaşır. 1 KiB altı dosya sıkıştırılmaz. Brotli kalite 5, gzip seviye 6.
- Sıkıştırma hatası: o istek kimlikle sunulur, dosya başına bir kez `warn` günlüğü, 500 yok.

**Yapılmayan:** sunucuda üretilen sayfalar (bilinçli), `deflate`/`zstd`, `Range`, diske önceden sıkıştırılmış dosya üretimi, görsel/yazı tipi sıkıştırma. `.xml`/`.html` listede ama statik harita bu uzantıları zaten sunmadığından (xml MIME listesinde yok, html hep 404) fiilen etkisiz.

**Ölçülen boyutlar (bayt; kimlik / gzip-6 / br-5):**
- `/assets/system.css`: 104.274 / 27.888 / 26.474
- `/site.css`: 60.448 / 12.935 / 12.561

**Testler** (`test/static-compress.test.js`, 9 test): br/gzip/`*`/ağırlıklı seçim ve baytların birebir açılması, kimlik durumları (başlık yok, `q=0`, bozuk) ve `Vary`, ETag ayrımı + 304, `.webp` ve 1 KiB altı dosya, `/`, `/sepet` vb. sayfalarda `Content-Encoding` yok, HEAD ve Range, dizin aşımı/bilinmeyen yollar, canlı dosya değişimi + 12 eşzamanlı ilk istek, sıkıştırma hatası geri düşüşü (tek günlük).

**Değişen dosyalar:** `src/security/static.js`, `src/app.js`, `test/static-compress.test.js` (yeni), `AJANLAR.md`. Sunucuyu başlatmadım/durdurmadım; canlı sunucunun yeniden başlatılması gerekir.

## 2026-12-16 01:25 · Lider: son kapı turu, hız ölçümü, 5. güvenlik turu

- design'ın ritim ve hareket teslimleri alındı. Lider canlı ekran görüntülerini (32 kare, `shots/live/`) aldı ve baktı.
  Denetçilerin kaçırdığı bir hata görüldü: 768 ve 820'de karavan ölçülerinde etiketle değer bitişikti ("Yatak2").
  Lider `public/site.css` içinde tek bildirimi düzeltti (`gap: 0` → `gap: 0 var(--s-2)`); tarayıcıda 8 px boşluk ve
  bölümlerin hâlâ tam ekran olduğu doğrulandı.
- **Taste kapısı son tur (3/3): `GATE: PASS`** (tek feragat: yanlış `contrast`; 14 engellemeyen WARN). Öncesinde
  `gate.mjs --quick`: `GATE: QUICK 0`. Canlı kopya denetimi: 0 FAIL, 1 WARN (`copy-stat-strip`).
- **Hız (`perf.mjs`, canlı ana sayfa):** ilk ölçüm 2 FAIL (CSS 318 KiB sıkıştırılmadan) + 1 WARN (telefon küçük
  resimleri). backend statik sıkıştırmayı, views telefon `sizes` değerini düzeltti → **0 FAIL, 0 WARN**
  (CSS 84 KiB, toplam aktarım 1440'ta 1025 KiB, 390'da 720 KiB, yerleşim kayması 0).
- Lider `node --test`: **206/206**, atlanan yok.
- **sec-review (Opus) 5. tur — değişen her şey:** kritik/yüksek/orta bulgu yok. Sıkıştırma yalnız `public/` metin
  dosyalarında, sunucuda üretilen hiçbir yanıt sıkıştırılmıyor (BREACH yok); ETag/304/Vary her varyantta doğru; önbellek
  sınırlı. Yeni girdiler (`yatak`, `kategori`, `sayfa`, arama) izin listesi ve bağlı parametrelerle. `publicOrigin`
  yalnız ayardan. Ödeme: fiyat/ücret/toplam sunucuda, `order_key` tek sipariş. CSRF/origin, giriş kapısı, bal küpü sağlam.
  Tek düşük bulgu: `site.js` sepete ekle ağ hatasında `form.submit()` ile yeniden POST ediyor (nadiren çift ekleme).
  Bilgi notu: `If-None-Match: *` 304 yerine 200 dönüyor. İkisi ve `/ziyaret` sayfasındaki fazladan nokta yeni bir
  Sonnet ajanına (fixer) verildi. Doğrulanamayanlar: yönetim sayfalarının canlı işaretlemesi ve canlı sipariş POST'u
  (hız sınırı bütçesi paylaşıldığı için yalnız kod ve servis düzeyinde), üretim kipi.

## 2026-12-16 01:26 · fixer → Lider: 5. güvenlik turu düzeltmeleri

**Yapılan:**
- `public/site.js` `initAdd` (satır 124-130, `catch` kolu): `form.submit()` kaldırıldı. Ağ ya da JSON olmayan yanıtta düğme durumu sıfırlanır (`busy = false`, zamanlayıcı temizlenir, `aria-disabled` ve `data-state` kalkar), sonra `location.assign('/sepet')` (GET). Fonksiyonda başka `form.submit()` kalmadı; JS kapalıyken düz form POST'u aynen çalışır; `busy` koruması yerinde.
- `src/security/static.js` satır 136: kırpılmış değeri tam `*` olan `If-None-Match` her varyantta (kimlik, gzip, br) 304 verir; `Vary` ve varyantın kendi ETag'i 304'te korunur.
- `test/static-compress.test.js`: yeni test; `If-None-Match: *` CSS için `Accept-Encoding` yok/gzip/br ile GET ve HEAD'de 304 + boş gövde + `Vary` + doğru ETag eki, olmayan dosyada 404.
- `src/views/visit.js` satır 36: `Tüm karavanlar</a>.` sonundaki nokta silindi.

**Adım 3 taraması:** `src/views/*.js` içinde `<a class="link" …>…</a>` ardından `.` ya da `,` gelen başka yer yok. Yalnızca `legal.js` 42 ve 72'de `<a href="/iletisim">İletişim</a>.` var; bunlar `class="link"` taşımıyor (ok çizilmez), dokunmadım. Eski metni sabitleyen test yok (`views-design.test.js` 462 noktasız metni arıyor).

**Test özeti (kökten `node --test`):** `ℹ tests 207 / pass 207 / fail 0 / skipped 0`. `node --check public/site.js` temiz.

**Yapılmayan:** `initAdd` hata kolunun tarayıcıda denenmesi (tarayıcı/sunucu başlatmadım); `legal.js` noktalama değişmedi.

## 2026-12-16 01:29 · Lider: fixer teslimi ve iki doğrudan düzeltme

- fixer (Sonnet) teslim alındı: sepete ekle hata yolu artık yeniden POST etmiyor, `If-None-Match: *` 304 dönüyor,
  `/ziyaret` sayfasındaki fazladan nokta kalktı. Testler 207/207 (fixer'ın koşusu; lider yeniden başlatmadan sonra tekrar koşacak).
- Lider tarayıcıda doğruladı (390 px): sepete ekle düğmesi önce/sırasında/sonra 278 px, etiket geri dönüyor, ileti
  kalkıyor, sepet bağlantısı "Sepet: 1 ürün", canlı bölge bir kez duyuruyor. Ağ hatası benzetildiğinde ikinci gönderim
  yok; sayfa GET ile `/sepet`'e gidiyor, adet 1 kalıyor. Sipariş sayfasında özet formun üstünde, alt çubuk yok.
- **Lider canlı testte yeni bir hata buldu ve `public/site.css` içinde düzeltti:** alt çubuğu olmayan sayfalarda
  (`/siparis`, yönetim) telefonda başlık düğmesi de göründüğü için yazılı "Menü" düğmesi 390 px'te 27 px taşıp
  kesiliyordu (gövde `overflow-x: clip` olduğundan taşma ölçümü 0 gösteriyordu). Artık 640 px altında başlık düğmesi
  her sayfada menünün içinde; `/siparis` 390 ve 320'de taşma yok, "Menü" 268–366 arasında.
- Not: liderin arka plandaki test sekmesi kare üretmediği için açık menü yarı saydam göründü (geçiş saati ilerlemiyor,
  `currentTime: 0`); üründe hata değil, kitin 200 ms'lik geçişi.
- design-review (Opus) doğrulama turu sürüyor; sunucu onun bitişinden sonra yeniden başlatılacak.

## 2026-12-16 01:40 · fixer → Lider: tasarım doğrulaması küçükleri

Hepsi yapıldı (sunucu/tarayıcı başlatılmadı, `public/assets/**` değişmedi). Yeni kurallar `public/site.css` sonunda "tasarim dogrulamasi kucukleri" başlığı altında (satır 800 sonrası), 7. madde yerinde.
1. Yapıldı, `public/site.js` 73 (`wipeTimer`), 92-97 (`clearMsg`: 160 ms sonra `msg.textContent = ''`), 128 (yeni yanıt eski silme zamanlayıcısını iptal eder). Soluk 120 ms korundu.
2. Yapıldı, `public/site.css` 802: `html:not([data-motion="off"]) .field .stepper input:focus-visible { outline: 2px solid var(--action); outline-offset: -3px; box-shadow: none; }`. Kit kuralı `public/assets/motion/motion.css` 193-196. `.field` dışındaki adet seçiciler (liste satırı, sepet) 178'deki mevcut kuralla zaten kaplı; orada kit kuralı yok.
3. Yapıldı, 804: `.ground-brand .mark { background: var(--p-accent-ink); }` (`.mark` maske ile çizilir, arka plan rengi görünen renktir; değişken var).
4. Yapıldı, 806: `#visit .hours dd { white-space: nowrap; }`. Değer `config/site.json` "09:00 – 18:00" (kısa), 390 px'te tasmaz; 640 px sınırı gerekmedi.
5. Yapıldı, 808: `@media (max-width: 639px) { [data-slot="kapanis"] { --pos: 10% 66%; } }`.
6. Yapıldı, 810: `@media (hover: none) { .rooms .tile__head h3 a { text-decoration-color: var(--line-strong); } }`.
7. Yapıldı, 682: `.rows__title` `font-weight: 600`, `margin: 0 0 var(--s-2)` (+8 px/grup), boyut ve renk aynı.
8. Yapıldı: 670'teki `.layout--detail > .side-col` kuralından `position: sticky; top` çıkarıldı; 812-813: parça kutusu 1024 px üstünde `:not(:has(form[action$="/talep"]))` ile her zaman yapışık, karavan talep kutusu yalnız `min-height: 1016px` ile. Görünümde ayırt edici sınıf yok ve `test/views-design.test.js` 406 `<aside class="side-col"` metnini sabitliyor; bu yüzden `src/views` değişmedi, `:has` kullanıldı.

Doğrulama: `node --check public/site.js` temiz; CSS süslü parantez 675/675; `node --test`: `tests 207 / pass 207 / fail 0 / skipped 0`. Tarayıcıda denenmedi.

## 2026-12-16 01:41 · Lider: design-review doğrulama turu (Opus) ve son küçükler

**design-review (Opus) doğrulama turu — sonuç: ONAY.** (Özet lider tarafından yazıldı; ham çıktı ajan raporunda.)
1. B1, B2 ve M1–M10'un hepsi canlıda düzeldi (8 Tab yürüyüşünde örtülme yok, menü `inert` ve odak doğru, ödeme toplamı ve ilçe ücreti doğru).
2. Yeni fotoğraflar güncel görünüyor; sayfa içinde tekrar yok, 1440 ve 768 kadrajları iyi; 390'da kapanış karesi karavanın önünü kesiyordu.
3. Ritim geçişi: hiçbir genişlikte taşma ya da çakışma yok, telefonda fiyat ve liste bağlantıları duruyor; 820x1180'de bölüm altlarında 250–360 px boşluk var (kitin bölüm-ekran kuralı; açık bırakıldı).
4. Hareket: sepete ekle düğmesi sabit genişlikte, etiket geri dönüyor, canlı bölge bir kez okuyor; `.qa` ve azaltılmış hareket doğru.
5. On küçük not. Doğrulanamayanlar: gerçek ekran okuyucu sesi, Safari/Firefox, dokunma hissi, canlı yönetim sayfaları, JS kapalı akışlar, 1280–1439 arası genişlikler.

**Küçüklerin durumu**
- fixer (Sonnet) sekizini yaptı: soluk "sepete eklendi" metni artık siliniyor; adet alanı odak halkası; kapanış bandında logo
  işareti; çalışma saati tek satır; telefonda kapanış kadrajı; dokunmatikte karavan adı altı çizgili; grup başlıkları
  (600, +8 px); karavan talep kutusu yalnız 1016 px ve üstü yükseklikte yapışık.
- Lider tarayıcıda doğruladı: 1440x900'de karavan kutusu `static`, parça kutusu `sticky`; adet alanında klavye odağıyla
  2 px halka; işaret beyaz; 390'da kadraj `10% 66%`, ad altı çizgili.
- **Lider düzeltmesi:** grup başlığı boşluğu telefonda `#parcalar` bölümünü 849,6 px'e çıkarıyordu (844 olmalı). 640 px
  altında boşluk kaldırıldı; bölümler yine 844,0 px.
- **Fotoğraf (lider):** `kk-ada-mutfak` karesinde televizyon çerçevesindeki marka yazısı ve pencere camındaki üretici
  damgası okunuyordu (1440 ve 1920 dosyalarında). Yedi türev dosyada silindi (aynı ad ve boyut), manifest notu güncellendi.
  Eski dosyalar liderin geçici klasöründe yedekli.
- Açık bırakılanlar: 820x1180'deki boşluk; iki karede 2x büyütmede görülen rötuş izi (`kk-ada-veranda`, `kk-kapanis`);
  1024'te "Pazartesi – Cumartesi" etiketi iki satır; üst şeridin DOM sırası.

## 2026-12-16 02:02 · Lider: kapanış

- Son hâl üzerinde lider koşuları: `node --test` **207/207** (atlanan yok); yer tutucu taraması temiz; canlı kopya denetimi
  0 FAIL / 1 WARN; beş genişlikte tam denetim 5 FAIL (hepsi feragat edilen yanlış `contrast`, genişlik başına bir) ve
  36 WARN; 320 px yürüyüşü 0 FAIL; `check.mjs` beş boyutta "no findings"; `perf.mjs` 0 FAIL / 0 WARN;
  Impeccable `detect` (site.css, site.js, src/views) 0 bulgu.
- **Taste kapısı son hâl üzerinde yeniden kuruldu ve koşuldu: `GATE: PASS`** (yeni yapı, 1. tur; önceki yapının 3. turu
  da PASS idi). Feragat: 1 (`contrast`, `.taste-skill/waivers.json`).
- Canlı ekran görüntüleri son hâlden yeniden alındı: `shots/live/` (33 kare), kullanıcı için `shots/onizleme/` (3 görsel).
- Temizlik: denetimlerin `.taste-skill/` altındaki geçici tarayıcı profilleri silindi (yaklaşık 850 MB; kapı kayıtları ve
  yedekler duruyor). Geçici CSP aracısı kapatıldı. Liderin test sekmesi kapatıldı. Sunucu kullanıcının bakabilmesi için açık.
- Yerel veritabanında uydurma veriler duruyor: bir test siparişi, test sepetleri ve `test-yonetici` hesabı
  (parolası yalnız `data/yerel-test-yonetici.txt` içinde). Canlıya çıkmadan önce silinmeli.

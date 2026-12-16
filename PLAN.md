# KKTC Karavan — Uygulama Planı

Bu belge tek doğruluk kaynağıdır. Uygulayan ajanlar buradaki sözleşmelere uyar; inceleyen ajan
işi bu belgeye göre denetler. Ürün gerçeği için `PRODUCT.md` okunur. Plandan sapmak gerekiyorsa
sapma ve nedeni teslim raporuna yazılır, sessizce yapılmaz.

## 0. Kararlar (kullanıcı onaylı)

| Konu | Karar |
|---|---|
| Satış modeli | Parçalar sepetle sipariş edilir: havale/EFT, kapıda ödeme, mağazadan teslimde ödeme. Karavanlar için teklif/rezervasyon talebi. **Sitede kart verisi yok.** |
| Barındırma | Bize bırakıldı: bağımlılıksız Node.js + yerleşik SQLite. |
| İçerik | Müşteriden gerçek içerik yok: örnek katalog + yer tutucu iş bilgileri (tek ayar dosyası). |
| Fotoğraf | **Güncellendi (kullanıcı isteği: ilk kareler eski görünümlüydü).** Kaynak Pexels (Pexels Lisansı, kullanıcı onaylı). 13 fotoğrafı ana ajan seçip indirdi; kayıt `design/photos-manifest.json`, dosyalar `public/assets/img/kk-*.webp`. Commons kareleri kaldırılır. Başka hiçbir dosya indirilmez (yazı tipi dosyası dahil). Not: bu makinedeki ilk `ffmpeg`, libwebp `-quality` seçeneğini yok sayıp görselleri eziyor; `photos.mjs fetch` çıktısı kullanılmaz, yeniden kodlamada `-q:v 82` kullanılır. |
| Süreç | Planı ana ajan yazar → Sonnet 5.5 uygular → Opus 5.5 plana göre inceler ve bulguları ana ajana raporlar. |

Kapsam dışı (bu sürüm): çevrimiçi kart ödemesi, e-posta/SMS bildirimi, yönetim panelinden dosya
yükleme, çok dil. Bunlar için kod, uç nokta ya da "yakında" metni **yazılmaz**.

## 1. Mimari

- Çalışma zamanı: Node.js ≥ 24 (geliştirme makinesi 26.13). **Sıfır npm bağımlılığı**:
  `node:http`, `node:sqlite` (`DatabaseSync`), `node:crypto`, `node:test`. ESM (`"type": "module"`).
- Sunucuda üretilen HTML. JavaScript kapalıyken tüm akışlar (sepet, sipariş, formlar) çalışır;
  tarayıcı JS'i yalnızca aşamalı geliştirmedir.
- Tek süreç, tek SQLite dosyası (`data/kktckaravan.db`, WAL, `foreign_keys=ON`, `STRICT` tablolar).
- Geliştirme adresi: `http://localhost:4173` (`PORT=4173`, `HOST=127.0.0.1`).

### 1.1 Dosya düzeni ve sahiplik

```
kktckaravan/
  server.js                    A   giriş: ayar, DB, HTTP sunucusu, zaman aşımları, kapanış
  package.json  .env.example  .gitignore  README.md          A
  config/site.json             A   iş bilgileri (yer tutucular), teslimat, saatler
  seed/catalog.json            A   örnek karavanlar + parçalar ("demo": true)
  scripts/seed.js  scripts/create-admin.js                   A
  src/app.js                   A   createApp({db, config}) → (req,res) işleyici (dinlemeden test edilir)
  src/router.js  src/config.js  src/db.js                    A
  src/lib/{html,validate,money,ids}.js                       A
  src/security/{headers,csrf,session,ratelimit,body,static,password,audit,origin}.js   A
  src/services/{catalog,cart,orders,inquiries,admin}.js      A
  src/routes/{public,cart,checkout,inquiry,admin}.js         A
  src/views/**                 A yazar (işlevsel, sade) → B devralır ve tasarımı uygular
  test/**                      A
  docs/SECURITY.md             A
  public/**                    B   Taste kiti (public/assets, değiştirilmez), site.css, site.js, görseller
  design/**                    B   statik prototipler (yayınlanmaz)
  .taste-skill/**              B
  .claude/launch.json          B   önizleme sunucusu tanımı (node server.js, port 4173)
```

A = arka uç ajanı, B = tasarım ajanı. Bir ajan diğerinin dosyasına yazmaz; ihtiyaç varsa raporda ister.
`src/views/**` 2. aşamada B'ye geçer; B form sözleşmelerini (§4) bozmaz, testler yeşil kalır.

### 1.2 Görünüm sözleşmesi (A tanımlar, B kullanır)

```js
// src/lib/html.js
html`<p>${x}</p>`   // SafeHtml döner. Her ara değer kaçışlanır (& < > " ').
                    // SafeHtml ve SafeHtml dizileri olduğu gibi eklenir; null/undefined/false → "".
raw(str)            // güvenilir SABİT parçalar için. İstekten/DB'den gelen veriyle ASLA çağrılmaz.
```

Her görünüm `render(ctx, data) → SafeHtml` biçimindedir. `ctx`:
`{ nonce, csrfToken, formTs, cartCount, site, path, flash, admin }`.
`layout(ctx, { title, description, view: 'home'|'shop'|'admin', head?, body })` tüm sayfaları sarar.
Kurallar: öznitelik değerleri hep tırnaklı; istek/DB verisi `<script>`, `<style>`, olay özniteliği
ya da URL şemasına girmez; bağlantılar yalnızca `^[a-z0-9-]{1,80}$` ile doğrulanmış slug'lardan
kurulur; `style=""` özniteliği yazılmaz (CSP, §3.3).

## 2. Veri modeli

Tutarlar **kuruş/peni cinsinden tamsayı** (`*_minor`). Zamanlar UTC ISO-8601 metin.

- `products(id, kind 'caravan'|'part', slug UNIQUE, name, summary, description, category, sku UNIQUE NULL,
  price_minor ≥0, currency 'TRY'|'GBP', stock ≥0, active 0|1, specs_json, images_json, created_at, updated_at)`
- `carts(id_hash PK, created_at, updated_at, expires_at)` · `cart_items(cart_id, product_id, qty 1..20, PK(cart_id, product_id))`
- `orders(id, public_no UNIQUE, code_hash, status, customer_name, phone, email NULL, delivery_method,
  address_line NULL, town NULL, notes NULL, payment_method, subtotal_minor, delivery_minor, total_minor,
  currency 'TRY', idempotency_key UNIQUE, ip_hash, created_at, updated_at)`
- `order_items(order_id, product_id, name_snapshot, sku_snapshot, unit_price_minor, qty, line_total_minor)`
- `inquiries(id, kind 'karavan'|'iletisim', product_id NULL, name, phone, email NULL, message NULL, status, ip_hash, created_at)`
- `admins(id, username UNIQUE, password_hash, failed_count, locked_until NULL, created_at)`
- `admin_sessions(id_hash PK, admin_id, ua_hash, ip_hash, created_at, last_seen_at, expires_at)`
- `visitor_state(visitor_hash PK, last_order_id NULL, flash_json NULL, updated_at)` (sipariş sonrası sayfa ve flash için)
- `audit_log(id, at, actor, action, target, detail_json, ip_hash)`

Tüm kısıtlar `CHECK` ile DB'de de zorlanır. Şema `src/db.js` içinde sürümlü göçlerle (`PRAGMA user_version`) kurulur.
Sipariş durumları: `yeni → onaylandi → hazirlaniyor → teslim_edildi`; `yeni|onaylandi|hazirlaniyor → iptal`.
Talep durumları: `yeni → arandi → kapandi`.

Örnek katalog (`seed/catalog.json`): 3 karavan (GBP; marka adı yok, tür/yıl/yatak sayısıyla adlandırılır:
2, 4 ve 6 yataklı çekme karavan) ve 6 kategoride ~18 parça (TRY; marka adı yok; SKU `KK-0001`…):
Su ve tesisat · Gaz · Elektrik · Tente ve dış donanım · Çeki ve şasi · Havalandırma ve iklim.
Uydurma marka, bayilik, yorum, satış adedi yazılmaz.

## 3. Güvenlik gereksinimleri

Her madde uygulanır **ve** §6'daki testle kanıtlanır. Tehdit modeli ve kontrol listesi `docs/SECURITY.md`'ye yazılır.

### 3.1 İstek sınırı (`src/app.js`, `security/body.js`, `security/origin.js`)

1. Yöntem izin listesi: `GET`, `HEAD`, `POST`; diğerleri `405` + `Allow`.
2. `Host` izin listesi: `PUBLIC_ORIGIN`'in host'u (+ geliştirmede `localhost:PORT`, `127.0.0.1:PORT`); uymayan `400`.
   Yönlendirme adresleri hiçbir zaman `Host` başlığından kurulmaz. Açık yönlendirme yok: `next`/`return` parametresi yok.
3. URL ≤ 2048 karakter. Yol bir kez çözülür; `%00`, ters eğik çizgi, `..` parçası, çift kodlama → `400`.
4. Gövde: yalnızca `application/x-www-form-urlencoded` (aksi `415`); en çok 16 KB (aşım `413`, bağlantı kesilir);
   en çok 40 alan; **yinelenen anahtar `400`** (parametre kirliliği); `\n \r \t` dışındaki denetim karakterleri `400`;
   değerler NFC normalize + kırpılır; alan başına uzunluk sınırı (§4).
5. Sunucu zaman aşımları: `headersTimeout` 10 sn, `requestTimeout` 30 sn, `keepAliveTimeout` 5 sn,
   `maxRequestsPerSocket` 100; başlık boyutu Node varsayılanı. (Slowloris)
6. Durum değiştiren her istek (`POST`) üç katmanla korunur:
   a) `Origin` varsa site kökenine eşit olmalı; `Sec-Fetch-Site: cross-site` reddedilir;
   b) çerezler `SameSite=Lax` (yönetim `Strict`);
   c) CSRF belirteci (`_csrf` alanı): ziyaretçi için `HMAC(SECRET, "csrf|"+visitorId)`, yönetim için
      `HMAC(SECRET, "admin-csrf|"+sessionToken)`; sabit zamanlı karşılaştırma. Başarısızlık `403` + denetim kaydı.
7. `GET` hiçbir durumu değiştirmez.

### 3.2 Oturum ve kimlik (`security/session.js`, `security/password.js`)

- **Ziyaretçi çerezi**: rastgele 128 bit kimlik + HMAC imzası. `HttpOnly; SameSite=Lax; Path=/`;
  üretimde `Secure` ve `__Host-` öneki. Sepet satırı ilk "sepete ekle"de oluşur (anonim gezinti DB'ye yazmaz).
  DB'de kimliğin kendisi değil SHA-256 özeti tutulur.
- **Yönetici**: yalnızca `scripts/create-admin.js` ile oluşturulur. **Varsayılan hesap/parola yok.**
  Parola ≥ 12 karakter, kullanıcı adına eşit olamaz. Özet: `scrypt` (N=2^15, r=8, p=3, 16 bayt tuz,
  parametreler özet dizgisinde saklanır), `timingSafeEqual`. Bilinmeyen kullanıcı için de sahte özet
  hesaplanır (zamanlama eşitleme); hata iletisi tekdüzedir.
- Giriş kilidi (güvenlik incelemesinden sonra güncellendi): giriş denemeleri **hesap başına sıraya alınır**
  (aynı anda tek doğrulama, en çok 5 bekleyen; fazlası `429`), böylece paralel denemeler kilidi aşamaz.
  Kilit **(hesap, istemci IP anahtarı)** çiftine bağlıdır: bir IP anahtarından 5 hatalı deneme o çifti 15 dk
  kilitler (her kilitte iki katına, en çok 24 saat); kilitli çiftten doğru parola da reddedilir, başka IP'den
  gelen gerçek yönetici girebilir (hesap kilidiyle hizmet engelleme yapılamaz). Başarılı giriş yalnız kendi
  çiftini sıfırlar. Ayrıca IP başına hız sınırı. Kalan risk (dağıtık tahmin) sıra ve parola gücüyle sınırlıdır.
  **İkinci incelemeden sonra eklendi (Y1):** hesap sırası çok sayıda IP'den doldurulup gerçek yönetici dışarıda
  tutulabiliyordu. Çözüm: başarılı girişte imzalı **bilinen cihaz çerezi** (`__Host-kk_dev`, 180 gün, parola
  değişince geçersiz). Bu çerezi taşıyan giriş ayrı bir sırada işlenir, kilidi (hesap, cihaz) çiftine bağlıdır;
  çerezsiz kimse bu sırayı dolduramaz ya da kilitleyemez. Aynı anda en çok 2 parola doğrulaması çalışır, biri
  cihaz sırasına ayrılmıştır. Kalan risk: saldırı sürerken yeni bir cihazdan ilk giriş reddedilebilir.
  **Üçüncü incelemeden sonra eklendi (N1, N2):** çerezsiz sıra artık toplamda sınırlıdır: aynı anda en çok 8
  çerezsiz giriş (işlenen + bekleyen, tüm kullanıcı adları birlikte); fazlası hemen `429` alır, parola
  doğrulaması çalışmaz. Sırası gelen işte istemci gitmişse ya da 8 saniyeden uzun beklemişse doğrulama atlanır.
  Hiçbir iç yapı kullanıcı adı ya da IP sayısıyla büyümez. Cihaz sırası yalnız çerez geçerli, (hesap, cihaz)
  kilitli değil ve sırada yer varken kullanılır; aksi hâlde istek çerezsiz gibi işlenir (çalınan çerez kimseyi
  dışarıda bırakamaz).
- Ürün formu (Y2): `rev` her şeyden önce denetlenir; eksik ya da eski `rev` her zaman "bu arada değişti" yoluna
  gider ve güncel değerler gösterilir, gönderilen değerler atılır.
- Yönetici oturumu: rastgele 256 bit belirteç, çerez `HttpOnly; SameSite=Strict; Path=/` (+ üretimde
  `Secure`, `__Host-`); DB'de özet; boşta 30 dk, mutlak 8 saat; **girişte yeni belirteç** (oturum sabitleme);
  çıkışta silinir; UA özeti değişirse oturum düşer.
- `/yonetim/**` oturumsuz istekte giriş sayfasına `303`; tüm yanıtlar `Cache-Control: no-store`, `X-Robots-Tag: noindex`.

### 3.3 Yanıt başlıkları (`security/headers.js`) — her yanıtta

- `Content-Security-Policy` (istek başına yeni nonce):
  `default-src 'none'; script-src 'self' 'nonce-…'; style-src 'self' 'nonce-…' https://fonts.googleapis.com;
  font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; form-action 'self';
  base-uri 'none'; frame-ancestors 'none'; object-src 'none'; manifest-src 'self'` (+ üretimde `upgrade-insecure-requests`).
  **`script-src` içinde `unsafe-inline`/`unsafe-eval` asla olmaz.**
  Kit uyumu (2. aşama): sayfa konsolunda CSP ihlali **sıfır** olmalı. Bölüm değişkenleri (`--h` vb.)
  `style=""` yerine nonce'lu `<style>` ya da `site.css` içinde verilir. Kit betiği kaçınılmaz biçimde
  satır içi stil özniteliği yazıyorsa tek izinli gevşetme `style-src-attr 'unsafe-inline'`'dır ve
  gerekçesiyle `docs/SECURITY.md`'ye yazılır. `img-src data:` gerekmiyorsa kaldırılır.
- `X-Content-Type-Options: nosniff` · `Referrer-Policy: strict-origin-when-cross-origin` (sipariş ve yönetim
  sayfalarında `no-referrer`) · `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()` ·
  `Cross-Origin-Opener-Policy: same-origin` · `Cross-Origin-Resource-Policy: same-origin` · `X-Frame-Options: DENY` ·
  üretimde `Strict-Transport-Security: max-age=31536000; includeSubDomains`.
- HTML yanıtları `Cache-Control: no-store` (belirteç ve nonce taşır). Statik dosyalar `public, max-age=3600` + `ETag`.
- Hata sayfaları geneldir: yığın izi, dosya yolu, SQL iletisi sızmaz. Her yanıtta `X-Request-Id`; ayrıntı yalnızca günlükte.

### 3.4 Statik dosyalar (`security/static.js`)

Açılışta `public/` taranır ve **URL → dosya** haritası bellekte kurulur; istek anında kullanıcı girdisiyle
yol birleştirilmez (dizin aşımı yapısal olarak imkânsız). Nokta ile başlayan dosyalar, `design/`, `.html`
prototipleri ve harita dışı her şey `404`. `Content-Type` uzantı izin listesinden gelir.

### 3.5 Veri ve çıktı

- SQL yalnızca hazırlanmış ifadelerle (`?`); dizge birleştirme yok. Sıralama/filtre izin listesi haritasıyla.
  `LIKE` aramasında `% _ \` kaçışlanır (`ESCAPE '\'`), sorgu ≤ 60 karakter.
- Çıktı kaçışı `html` şablonuyla zorunlu (§1.2). İstemci JS'i sunucu verisini `textContent` ile yazar; `innerHTML` yok.
- Girdi doğrulama `src/lib/validate.js`'te merkezîdir; işleyiciler yalnızca açıkça seçtiği alanları okur (toplu atama yok).

### 3.6 İş mantığı kötüye kullanımı (`services/cart.js`, `services/orders.js`)

- Fiyat, ad, teslimat ücreti ve toplam **yalnızca sunucuda** DB/ayardan hesaplanır; formdan gelen fiyat alanı yok sayılır.
- Sepete yalnızca `kind='part'`, `active=1`, `currency='TRY'` ürün girer; karavan sepete eklenemez (sunucu reddeder).
- Adet tamsayı 1..20; sepette en çok 30 kalem; tüm toplamlar `Number.isSafeInteger` denetimli tamsayı.
- Sipariş tek `BEGIN IMMEDIATE` işlemidir: stok `UPDATE … SET stock = stock - ? WHERE id = ? AND stock >= ?`
  ile düşülür, etkilenen satır 1 değilse işlem geri alınır → **stok eksiye düşmez, son ürün iki kez satılmaz.**
- **Yineleme güvenliği**: ödeme formundaki `order_key` (ziyaretçiye bağlı, tek kullanımlık) `orders.idempotency_key`
  UNIQUE. Aynı anahtarla ikinci gönderim yeni sipariş açmaz, var olanı döndürür (çift tıklama, yeniden deneme, geri tuşu).
- Ödeme/teslimat eşlemesi izin listesi: `magazada` yalnız `magazadan` ile, `kapida` yalnız `adrese` ile, `havale` ikisiyle.
  İlçe izin listesi: Lefkoşa, Girne, Gazimağusa, Güzelyurt, İskele, Lefke.
- Yönetimde durum geçişleri durum makinesiyle; `iptal` stoku **tam bir kez** geri yükler (işlem + durum koşulu).
- Sipariş sorgulama: sipariş no + 10 karakterlik takip kodu birlikte. Kod **rastgele** üretilir (sunucu sırrından
  türetilmez), DB'de yalnız tuzlu özeti durur; düz kod sipariş sonrası sayfada göstermek için ziyaretçi durumunda
  o siparişe bağlı olarak 15 dk tutulur, sonra silinir. Yanlış no ile yanlış kod **aynı** yanıtı verir (numara
  sayımı yok); hız sınırlı. Sipariş sonrası sayfa gizli bilgiyi URL'de taşımaz. `HEAD` hiçbir yan etki çalıştırmaz.
- Yönetim ürün formu iyimser eşzamanlılıkla yazar (`updated_at` koşulu): form açıkken gelen siparişin düştüğü
  stok eski değere geri yazılamaz.

### 3.7 Hız sınırı ve spam (`security/ratelimit.js`)

Bellek içi kayan pencere, anahtar = IP (IPv6 /64). İstemci IP'si `socket.remoteAddress`; `X-Forwarded-For`
yalnızca `TRUST_PROXY=1` iken ve en sağdaki atlama alınarak kullanılır. Aşımda `429` + `Retry-After`.
Sınırlar: genel 300/dk · sepet POST 60/dk · sipariş 5/10 dk · talep ve iletişim 5/10 dk · sipariş sorgulama 10/10 dk ·
yönetici girişi 10/15 dk. Anahtar sayısı sınırlı (50 000) ve süresi dolanlar temizlenir (`unref` zamanlayıcı).
Formlarda bal küpü alanı (`website`, dolu ise ret) ve imzalı zaman damgası (`_ts`: 2 sn'den erken ya da 2 saatten
geç gönderim reddedilir). Üçüncü taraf CAPTCHA yok.

### 3.8 Gizlilik, sırlar, günlük

- En az veri: ad, telefon, isteğe bağlı e-posta, yalnız adrese teslimde adres. IP yalnızca HMAC özeti olarak saklanır.
- Üçüncü taraf izleme/analitik yok; yalnızca zorunlu çerezler. Tek üçüncü taraf kaynak Google Fonts stil dosyasıdır
  (kitin yazı tipi bağlantısı); `docs/SECURITY.md`'de kabul edilen risk olarak yazılır.
- `SESSION_SECRET` (≥ 32 bayt) üretimde zorunlu; eksik/zayıfsa süreç **açılmaz**. Geliştirmede uyarıyla geçici
  rastgele sır üretilir; koda gömülü varsayılan sır yok. `PUBLIC_ORIGIN` üretimde zorunlu. `.env` ve `data/` `.gitignore`'da.
- Günlük: stdout'a JSON satırları (zaman, istek kimliği, yöntem, yol, durum, süre, IP özeti). Gövde, parola, telefon,
  e-posta, belirteç **günlüğe yazılmaz**. Güvenlik olayları (`csrf_fail`, `rate_limited`, `login_fail`, `lockout`,
  `order_created`, `status_change`) `audit_log` tablosuna da yazılır.
- `uncaughtException`/`unhandledRejection`: günlükle ve düzgün kapan (süreç yöneticisi yeniden başlatır). `SIGTERM`'de düzgün kapanış.
- `README.md` dağıtım listesi: HTTPS ters vekil arkasında çalıştırma, `TRUST_PROXY`, yetkisiz kullanıcıyla çalıştırma,
  SQLite yedeği, Node güncelliği, ilk yönetici oluşturma.

## 4. Rotalar ve form sözleşmeleri

Her formda gizli `_csrf`; herkese açık yazma formlarında ayrıca `_ts` ve `website`. POST başarıda `303` (PRG).

| Rota | Yöntem | Alanlar / davranış |
|---|---|---|
| `/` | GET | Ana sayfa (§5.2) |
| `/karavanlar` | GET | Liste. `?yatak=2|4|6`, `?siralama=fiyat-artan|fiyat-azalan|yeni` (izin listesi) |
| `/karavanlar/:slug` | GET | Ayrıntı, özellik tablosu, talep formu |
| `/karavanlar/:slug/talep` | POST | `name`(2–80) `phone`(10–15 rakam) `email`(isteğe bağlı, ≤120) `message`(≤1000) `consent` |
| `/parcalar` | GET | Liste. `?kategori=<slug>` `?q=`(≤60) `?sayfa=N` |
| `/parcalar/:slug` | GET | Ayrıntı, stok durumu, sepete ekle |
| `/sepet` | GET | Sepet |
| `/sepet/ekle` | POST | `product_id` `qty`(1..20, varsayılan 1). `Accept: application/json` ise `{ok,cartCount,message}` |
| `/sepet/guncelle` | POST | `product_id` `qty`(0..20; 0 siler) |
| `/sepet/sil` | POST | `product_id` |
| `/siparis` | GET | Ödeme formu (sepet boşsa `/sepet`'e yönlenir) |
| `/siparis` | POST | `order_key` `name` `phone` `email?` `delivery`(magazadan\|adrese) `address`(≤200, adrese ise zorunlu) `town` `payment`(havale\|kapida\|magazada) `notes`(≤500) `consent` |
| `/siparis/tamam` | GET | Az önce verilen sipariş: no, takip kodu (bir kez gösterilir), özet, ödeme yönergesi |
| `/siparis-takip` | GET/POST | `order_no` `code` → durum görünümü |
| `/iletisim` | GET/POST | `name` `phone` `email?` `message`(10–1000, zorunlu) `consent` |
| `/ziyaret` | GET | **Kullanıcı isteğiyle eklendi:** çalışma saatleri, mağazadan teslim, teslimat ilçeleri ve ücretleri, ödeme yöntemleri, kısa soru listesi (`<details>`). Yalnız `config/site.json` değerleri; varsayımlar `data-assumed`. |
| `/gizlilik` `/kosullar` `/foto-kaynaklari` | GET | Gizlilik bildirimi, teslimat-ödeme koşulları, fotoğraf atıfları |
| `/healthz` `/robots.txt` `/favicon.svg` | GET | `robots.txt`: `/yonetim`, `/sepet`, `/siparis` kapalı |
| `/yonetim/giris` | GET/POST | `username` `password` |
| `/yonetim/cikis` | POST | |
| `/yonetim` | GET | Özet: yeni sipariş, yeni talep, düşük stok |
| `/yonetim/siparisler` `/yonetim/siparisler/:id` | GET | Liste / ayrıntı |
| `/yonetim/siparisler/:id/durum` | POST | `status` (durum makinesi) |
| `/yonetim/talepler` · `/yonetim/talepler/:id/durum` | GET · POST | |
| `/yonetim/urunler` · `/yonetim/urunler/:id` | GET · POST | `price`(TL, sunucu kuruşa çevirir) `stock` `active` |

Doğrulama hataları `422` ile aynı formu, yazılan değerler korunarak ve her hata kendi alanının altında döndürür.
Bilinmeyen rota `404`, genel hata `500` sayfası (Türkçe, sade).

`config/site.json`: `name`, `region: "Kuzey Kıbrıs"`, `district: null`, `street: null`, `phone: null`,
`whatsapp: null`, `email: null`, `bank: null`, `hours` (`assumed: true`), `delivery` (ilçe → ücret, `assumed: true`).
`null` olan bilgi sayfada **gösterilmez** (sahte telefon/adres/IBAN yazılmaz). Havale seçildiğinde banka bilgisi
yoksa: "Hesap bilgileri sipariş onayında iletilir."

## 5. Tasarım

Beş beceri birlikte çalışır (kullanıcının kalıcı kuralı). Ajan `Skill` aracıyla çağırır; araç yoksa
`C:\Users\egear\.claude\skills\<ad>\SKILL.md` dosyasını okuyup uygular.

| Aşama | Beceri | Kim | Durum |
|---|---|---|---|
| Bağlam | `impeccable` (init) | ana ajan | tamam → `PRODUCT.md` |
| Bilgi | `ui-ux-pro-max` | ana ajan | tamam → §5.1 |
| Zevk | `design-taste-frontend` (tür, deal) | ana ajan | tamam → §5.2; yapım ve kapı B'de |
| Yön + yapım | `frontend-design` | B | |
| Hareket | `emil-design-eng` (+ `animate`, `interrupt-ui`, `review-animations`) | B | |
| Kalite kapısı | `impeccable` (critique, audit) + Taste `gate.mjs` | B kapıyı çalıştırır; Opus inceler | |

Öncelik (çelişkide): kullanıcı özeti > erişilebilirlik/kullanılabilirlik > Taste kuralları ve deal > Emil (hareket
kararları) > frontend-design (genel yön).

### 5.1 UI UX Pro Max girdisi

Kadranlar: **VARIANCE 6 / MOTION 4 / DENSITY 5**. Örüntü: hero merkezli, tek birincil eylem, kalıcı üst çubukta
eylem. Uygulanacak kurallar: karşıtlık ≥ 4,5:1; dokunma hedefi ≥ 44×44, aralık ≥ 8; gövde ≥ 16 px; görünür odak;
`prefers-reduced-motion`; CLS için görsellere boyut; emoji simge yok; yatay kaydırma yok; hata iletisi alanın yanında.
Önerdiği hazır palet (koyu + kırmızı) ve yazı tipleri (Syncopate, Space Mono) **kullanılmaz**: Taste deal'i önceliklidir.

### 5.2 Ana sayfa — Taste "place" sayfası

- Satır 1 — tür: **place** (mağaza; kapısına gelinir, web mağazası "goods" bölümüdür). `<html lang="tr" data-type="place">`,
  `page-type=place`, `site-kind=other`, `page-kind=place`.
- Satır 2 — deal (zevke göre değiştirilmez):
  palet **plaster-rose** (`--p-bg #f6f0eb`, `--p-surface #ebe0d9`, `--p-ink #2c2325`, `--p-muted #6a5d5e`,
  `--p-accent/--p-action #9a3c4c`): güneşte ağarmış karavan gövdesinin kırık beyazı ve stop lambası camının koyu kırmızısı;
  yazı **albert** (Albert Sans, başlık 400, metin 400/500); köşe: place → köşeli fotoğraflar;
  nav **nav-split** · footer **footer-columns** · ritim **colour-band** · düğme **arrow** · işaret **arc** ·
  teklif kompozisyonu **tall-small** · mekân kompozisyonu **trio** · yazı anı **address** · oda düzeni **side** ·
  an **picture-develops** · hero: place hero (dağıtılmaz).
  `:root` bloğu `start.mjs css --page place --palette plaster-rose --type albert` çıktısıyla aynen kullanılır.
- Ana eylem (nav düğmesi, hero, kapanış, telefon çubuğu; kelimesi kelimesine aynı): **"Karavanları gör"** → `/karavanlar`.
- Nav sözcükleri: Karavanlar · Parçalar · Ziyaret · İletişim; ikinci eylem düz sözcük olarak "Sepet" (adet rozetiyle).
- Bölümler (hedef: tam sayfa, 6 ekran; fotoğraf sayısı Taste kuralına göre uzunluğu belirler —
  12+ kare tam, 8–11 kompakt, 8'in altı kısa sayfa; ekran fazlaysa önce "mekân" düşer, teklifler düşmez):

  | # | id | Fikir | Görsel | Ekran |
  |---|---|---|---|---|
  | 1 | hero | Ne, nerede, bir somut bilgi. h1 ≤ 40 karakter ("Kuzey Kıbrıs'ta karavan ve parçaları"); alt satır ≤ 80 karakter, somut bilgi = ödeme/teslim biçimi | sahada bir karavan (tam genişlik) | 1 |
  | 2 | `visit` | Ziyaret: `address` anı olarak yalnız bölge ("Kuzey Kıbrıs"; sokak/ilçe yok → harita bağlantısı ve yol tarifi düğmesi yok), saatler (`data-assumed`, "şimdi açık" satırı yok), iki satır: mağazadan teslim, adrese teslimat | cepheden karavan/saha | 1 |
  | 3 | `karavanlar` | Karavanlar: "rooms" tarifi, `side` düzeni; 3 kart: 4:3 fotoğraf, ad, olgular ("4 yataklı · 5,4 m · 2019"), fiyat (`data-assumed`), "Bu karavanı incele" | 3 karavan | 1 |
  | 4 | `parcalar` | Parçalar: "menu or prices" tarifi, `tall-small`; eşit satır sayılı iki grup, satır = ad (ürün sayfasına bağlantı) + fiyat (`data-assumed`); baş satırı bağlantısı "Tüm parçalar" | uzun 4:5 + küçük 1:1 ayrıntı | 1 |
  | 5 | `ada` | Mekân: `trio` (tek konu ailesinden üç boy) | sahada karavan, tente/masa, ayrıntı | 1 |
  | 6 | kapanış | `close-photo`, `colour-band` üzerinde: h2 ≤ 8 sözcük, bir satır, ana eylem, yukarıda kullanılmamış 1:1 fotoğraf; `footer-columns` | 1 | 1 |

  Telefon çubuğu (`nav.actionbar`): tek düğme, ana eylem. An (`picture-develops`): tarifinin istediği genişlikte
  (yarım sayfa ya da fazlası) bir fotoğrafta, `moments.md`'ye göre.
- Fotoğraflar (güncellendi): ana ajanın Pexels'ten seçtiği 13 kare, yuvalarıyla `design/photos-manifest.json`'da
  (hero, ziyaret, üç karavan, iki parça ayrıntısı, üç "ada" karesi, kapanış, iki iç mekân, bir yedek). Ölçüt aynı:
  başka firmanın okunur adı/logosu yok, müşteri gibi gösterilen yüz yok, tek ışık/ton, modern görünüm. Ana sayfa
  tam sayfa planıyla kurulur. Her kare raporda stand-in olarak listelenir; sayfada bunu söyleyen yazı olmaz;
  atıflar tek footer satırı ("Fotoğraflar: Pexels") + `/foto-kaynaklari`.
- Parçalar için **ürün başına stand-in fotoğraf kullanılmaz** (başka ürünün fotoğrafını "bu ürün" diye göstermek
  yanıltıcıdır): parça listesi ve parça sayfası yazı ağırlıklıdır; `images_json` doluysa fotoğraf gösterilir.
- Metin: Taste `copy.md` + `copy-voice.md`; `copy-lint.mjs` temiz. Uydurma olgu yok; varsayılan saat/fiyat `data-assumed`.

### 5.3 İç sayfalar (Operate): liste, ürün, sepet, sipariş, takip, iletişim, yasal, yönetim

**Kullanıcı isteği (15 Aralık, ikinci):** menüdeki her öğe kendi sayfasını açar ve yalnız o konuyu gösterir; menüde
ve footer'da ana sayfaya çapa (`/#…`) bağlantısı kalmaz. Ana sayfa özet olarak kalır, her bölümü kendi sayfasına
bağlanır. Kullanıcı, kendi bitmiş sitesinden (Commercial Insurance, yerel kopya
`Desktop/Toprakwebsite1/commercialWebsite/public/index.html`) tasarım ve UX örneği alınmasına izin verdi. Alınan
**kalıplar** (marka, renk, yazı tipi, logo, metin ve fotoğraf alınmaz; paletimiz ve Albert Sans kalır):
1. Her iç sayfada marka rengi zeminli **sayfa başlığı bandı**: kırıntı yolu, `h1`, tek cümle, sayı çipleri
   ("3 karavan", "18 parça", kategori çipleri), en çok iki eylem, liste ve ürün sayfalarında sağda fotoğraf.
2. **İki sütunlu iç düzen**: ana sütun + masaüstünde yapışkan, telefonda içeriğin altına inen kenar sütunu
   (kategori listesi sayılarıyla, geçerli olan işaretli; altında teslimat/ödeme yardım kartı).
3. Başlığın üstünde **bilgi şeridi**: çalışma saatleri (varsayım işaretli), "6 ilçeye teslimat", "Sipariş takibi".
4. Telefonda yazılı **"Menü" düğmesi** ve altta sabit **iki eylemli çubuk** ("Karavanları gör", "Sepet" + sayı).
5. Ana sayfa hero'sunda ikinci, daha sakin eylem: "Parçaları gör".
6. Soru listeleri `<details>` ile; açılma hareketi Emil kurallarına göre, düzen kaydırmadan.
Ana sayfada bir Taste denetimi bunlardan biriyle çelişirse ana sayfa Taste'e uyar; iç sayfalar bu maddeleri izler.

- Aynı nav, footer, palet, yazı, düğme ve alan bileşenleri (kitin `system.css` sınıfları ve belirteçleri).
  Ekran yüksekliğine kilitli bölüm düzeni yalnız ana sayfadadır; iç sayfalar içeriğe göre akar (`site.css`'te
  görünüm bazlı kural; kit dosyaları **düzenlenmez**).
- Ticaret bileşenleri `public/site.css`'te: çizgili ürün satırı, filtre çubuğu, adet seçici, sepet tablosu
  (telefonda kart düzeni), sipariş özeti, durum rozeti, form alanı + alan altı hata, boş durumlar (boş sepet,
  sonuçsuz arama), yönetim tabloları.
- Formlar: görünür `<label>`, doğru `type`/`autocomplete`/`inputmode`, alan 48 px, metin 16 px, hata alanın altında
  `aria-describedby` + `aria-invalid`, ilk hatalı alana odak, gönderimde düğme kilitlenir (çift gönderim).
- Aşamalı geliştirme (`public/site.js`, harici dosya, satır içi betik yok): sepete eklemede `fetch` + sepet sayacı
  güncellemesi + canlı bölgede bildirim; adet seçici; teslimat seçimine göre adres alanları. JS yoksa hepsi tam sayfa POST ile çalışır.
- Hareket (Emil): yalnız anlam taşıyan geçişler; 150–250 ms, `ease-out`; yalnız `transform`/`opacity`; kesilebilir;
  `prefers-reduced-motion`'da kapalı. Ana sayfada kitin hareket katmanı (`data-motion`) korunur, üstüne yazılmaz.

## 6. Testler (`node --test`, hepsi yeşil; atlanan/boş test yok)

Bellek içi DB (`:memory:`) ve `listen(0)` + `fetch` ile uçtan uca. En az şu davranışlar:

1. XSS: ürün adı, müşteri adı, not, arama sorgusu olarak `<script>`/`"onmouseover=`/`javascript:` yükleri →
   herkese açık ve yönetim sayfalarında kaçışlı; ham olarak hiçbir yanıtta yok.
2. CSRF: belirteçsiz, yanlış belirteçli, başka ziyaretçinin belirteciyle, `Origin` yabancı, `Sec-Fetch-Site: cross-site` → `403`; geçerli → başarı.
3. Fiyat oynama: formda `price`/`total` alanı → yok sayılır; toplam DB fiyatından. Adet `0`, `-1`, `1.5`, `1e9`, `abc`, boş → ret. Karavan sepete eklenemez. Pasif ürün eklenemez.
4. Stok yarışı: son ürün için iki sipariş → biri başarılı, diğeri "stok yetersiz"; stok ≥ 0.
5. Yineleme: aynı `order_key` iki kez → tek sipariş, stok bir kez düşer.
6. Statik/dizin aşımı: `/assets/../server.js`, `/%2e%2e/package.json`, `/assets/..%2f..%2f.env`, `/assets/%00`, `/.env`, `/design/…` → `400`/`404`, dosya içeriği asla dönmez.
7. SQL: arama ve slug'da `' OR 1=1 --`, `%`, `_`, `"; DROP TABLE` → hata sızıntısı yok, tablo sağlam, sonuç doğru.
8. Gövde: 16 KB üstü `413`; JSON/multipart `415`; 41 alan `400`; yinelenen anahtar `400`; NUL baytı `400`.
9. Hız sınırı: sınır + 1. istek `429` + `Retry-After`; farklı IP etkilenmez; `TRUST_PROXY` kapalıyken `X-Forwarded-For` yok sayılır.
10. Yönetim: oturumsuz tüm `/yonetim/**` `303` girişe; yanlış parola tekdüze hata; 5 hatadan sonra kilit (doğru parolayla bile); girişte çerez değeri değişir; çıkıştan sonra eski çerez geçersiz; boşta/mutlak süre aşımı; yönetim POST'ları CSRF'siz `403`.
11. Başlıklar: her yanıtta CSP (nonce her yanıtta farklı; `script-src`'de `unsafe-inline`/`unsafe-eval` yok), `nosniff`, `frame-ancestors 'none'`, COOP, Referrer-Policy; HTML `no-store`; çerezlerde `HttpOnly` + `SameSite`; üretim kipinde `Secure` + `__Host-` + HSTS.
12. `Host` yabancı → `400`. `PUT`/`DELETE`/`TRACE`/`OPTIONS` → `405`.
13. Hata: işleyicide atılan hata → `500` genel sayfa; gövdede yığın/yol/SQL yok.
14. Durum makinesi: geçersiz geçiş ret; `iptal` stoku bir kez geri yükler, ikinci iptal değiştirmez.
15. Sipariş sorgulama: yanlış no ve yanlış kod aynı yanıt; doğru çift durumu gösterir.
16. Doğrulama: telefon biçimleri (`+90 533 …`, `0533…`, `0392 …`) kabul ve normalize; kısa/harfli ret; e-posta isteğe bağlı ama biçimli; uzunluk sınırları; `adrese` teslimde adres zorunlu; geçersiz ödeme/teslimat eşlemesi ret.
17. Spam: `website` dolu → ret; `_ts` 2 sn'den taze ya da imzası bozuk → ret.
18. Ayar: üretim kipinde `SESSION_SECRET` yok/kısa → `loadConfig` hata atar.
19. `html` şablonu: kaçış birim testleri (beş karakter, iç içe şablon, dizi, `raw`).

## 7. Aşamalar ve teslim ölçütleri

**Aşama 1 (paralel)**
- **A — arka uç ve güvenlik (Sonnet):** §1–4, §6 tamamı; işlevsel, sade ama eksiksiz görünümler; `docs/SECURITY.md`; `README.md`.
  Teslim: `node --test` çıktısı (tümü geçer), `node scripts/seed.js` + `node server.js` ile açılış, `curl` ile duman testi
  (ana sayfa 200, sepete ekle → sipariş → `/siparis/tamam` akışı), yazılan dosya listesi, plandan sapmalar.
- **B — tasarım (Sonnet):** Taste akışıyla `public/index.html` statik ana sayfa prototipi (kit `public/assets/`'te, değiştirilmeden),
  fotoğraflar, `public/site.css` + `public/site.js`, iç sayfa bileşenlerinin statik örnekleri `design/` altında.
  Kapı için yalnız tekil denetimler ve `gate.mjs --quick` (tur harcamaz).
  Teslim: seçilen kareler tablosu (kimlik, konu, yer, lisans), `shoot.mjs` ekran görüntüleri (1440, 390), denetim çıktıları.

**Aşama 2 — bütünleştirme (B, Sonnet):** statik sayfalar `src/views/**`'e taşınır (dinamik veri, nonce, CSRF alanları);
`public/index.html` yayından kalkar (`design/`'a taşınır). Sonra: testler yeşil; çalışan sunucuda CSP ihlali sıfır;
`gate.mjs --start http://localhost:4173/ …` turları (en çok 3) → `GATE: PASS` ya da gerekçeli `OPEN`; JS kapalı sepet/sipariş akışı;
`impeccable detect --json` (değişen dosyalarla) bulguları giderilir; hareket `review-animations` ile gözden geçirilir.

**Aşama 3 — inceleme (Opus, salt okunur, iki kulvar):** (1) güvenlik + kod: §3, §4, §6'ya göre, testleri çalıştırarak ve
canlı sunucuya saldırı istekleri atarak; (2) tasarım + erişilebilirlik: §5'e ve `PRODUCT.md`'ye göre, Impeccable
critique/audit ölçütleriyle. Her bulgu: önem (kritik/yüksek/orta/düşük), dosya:satır, kanıt, plan maddesi, önerilen düzeltme.
Bulgular ana ajana raporlanır; inceleyen kod değiştirmez.

**Aşama 4 — düzeltme ve kanıt:** ana ajan bulguları ayıklar, Sonnet düzeltir, ana ajan tarayıcıda masaüstü ve 375 px
görüntüleri alır, konsolu denetler, testleri yeniden çalıştırır.

**Bitmiş sayılma ölçütü:** yer tutucu/`TODO`/atlanmış test yok; §6 yeşil; kritik ve yüksek bulgu açık değil;
ana sayfa ve bir sipariş akışı tarayıcıda kanıtlı; açık kalan her şey son raporda adıyla yazılı.

## 8. Müşteriden beklenenler (raporda listelenir, sayfada uydurulmaz)

Logo ve marka rengi · sokak, ilçe, telefon, WhatsApp, e-posta · gerçek çalışma saatleri · banka hesap bilgileri ·
gerçek katalog, fiyat, stok · teslimat ücretleri ve iade koşulları · kendi fotoğrafları (cephe, saha, her karavanın
dışı ve içi, parçalar tek zeminde) · alan adı · gizlilik ve koşullar metinlerinin hukukçu onayı.

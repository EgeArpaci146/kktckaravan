# Güvenlik: tehdit modeli ve kontrol listesi

Kapsam: KKTC Karavan sitesi (bağımlılıksız Node.js + `node:sqlite`). Plan referansı: `PLAN.md` §3.
Her kontrol bir testle kanıtlanır; test dosyaları ve gruplar aşağıda.

## 1. Varlıklar ve saldırganlar

| Varlık | Neden önemli |
|---|---|
| Müşteri kişisel verisi (ad, telefon, e-posta, adres) | Gizlilik; yalnızca sipariş ve talep için tutulur |
| Sipariş bütünlüğü (fiyat, stok, durum) | Para kaybı; "son ürünü iki kez satma" |
| Yönetici oturumu | Sipariş durumu, fiyat ve stok değiştirebilir |
| Sunucu sırrı (`SESSION_SECRET`) | Oturum, CSRF ve IP özeti imzaları |

Saldırgan modeli: anonim internet kullanıcısı (otomatik tarayıcı/bot dahil), başka bir siteden kullanıcıyı yönlendiren
saldırgan (CSRF, tıklama kaçırma), ağ üzerindeki pasif gözlemci (HTTPS ile kapatılır), kötü niyetli müşteri
(fiyat/adet oynama). Kapsam dışı: sunucu işletim sistemi ele geçirilmesi, hizmet reddi için ağ seviyesi sel
saldırıları (ters vekil/CDN katmanında çözülür), yönetici makinesinin ele geçirilmesi.

Sitede kart verisi alınmaz, işlenmez, saklanmaz: ödeme havale/EFT, kapıda ya da mağazada yapılır.

## 2. Kontroller ve kanıtları

| # | Kontrol | Uygulama | Test |
|---|---|---|---|
| 3.1.1 | Yöntem izin listesi (GET/HEAD/POST), diğerleri 405 + `Allow` | `src/app.js` `dispatch` | `security-request` "yöntem" |
| 3.1.2 | `Host` izin listesi; yönlendirmeler yalnızca sabit göreli yollar; `next`/`return` parametresi yok | `src/security/origin.js`, tüm `redirect(...)` çağrıları | "Host: yabancı", `csrf-spam` |
| 3.1.3 | URL ≤ 2048, yol bir kez çözülür; `%00`, `\`, `..`, çift kodlama 400 | `src/app.js` `parseUrl` | "dizin aşımı", "URL: 2048" |
| 3.1.4 | Gövde: yalnız form-urlencoded (415), ≤ 16 KB (413 + bağlantı kesilir), ≤ 40 alan, yinelenen anahtar 400, denetim karakteri 400, NFC + kırpma | `src/security/body.js` | `security-request` "gövde", `validate` "gövde ayrıştırma" |
| 3.1.5 | `headersTimeout` 10 sn, `requestTimeout` 30 sn, `keepAliveTimeout` 5 sn, `maxRequestsPerSocket` 100 | `createHttpServer` | `config` "sunucu zaman aşımları" |
| 3.1.6 | POST: Origin / `Sec-Fetch-Site` (kurallar §10), `SameSite` çerez, `_csrf` (ziyaretçi ve yönetim ayrı HMAC), sabit zamanlı karşılaştırma, 403 + `csrf_fail` denetim kaydı | `src/security/csrf.js`, `origin.js`, `app.js` | `csrf-spam` (CSRF), `admin` (yönetim CSRF) |
| 3.1.7 | GET iş durumunu (sipariş, stok, fiyat) değiştirmez; yan yazmalar §4'te sayılır; HEAD hiçbir yan etki üretmez | rota tasarımı, `app.js` `send`, `session.js` | `security-request` "GET durum değiştirmez", `hardening` "HEAD yan etki üretmez" |
| 3.2 | Ziyaretçi çerezi: 128 bit kimlik + HMAC, `HttpOnly; SameSite=Lax`, üretimde `Secure` + `__Host-`; DB'de özet | `src/security/session.js` | "başlıklar: çerez", "üretim kipinde" |
| 3.2 | Yönetici yalnız `scripts/create-admin.js` ile; varsayılan hesap yok; scrypt N=2^15 r=8 p=3, sahte özetle zamanlama eşitleme, tekdüze hata | `security/password.js`, `services/admin.js` | `catalog` "create-admin", `admin` "tekdüze hata" |
| 3.2 | Giriş kilidi (hesap, istemci IP özeti) çiftine aittir: 5 hata → o IP o hesap için 15 dk kilitli (her kilitte ×2, en çok 24 sa); kilitli IP'den doğru parola da reddedilir, başka IP etkilenmez; başarı yalnız kendi çiftini sıfırlar; hesap başına tek uçuşlu kuyruk (1 işlenen + en çok 5 bekleyen, fazlası 429); IP hız sınırı ayrıca sürer | `services/admin.js` (`admin_login_locks`) | `admin` "kilit: …" testleri |
| 3.2 | Yönetici oturumu: 256 bit, `Strict`, DB'de özet, boşta 30 dk / mutlak 8 sa, girişte yeni belirteç, UA değişince düşer | `security/session.js`, `routes/admin.js` | `admin` (oturum testleri) |
| 3.2 | `/yonetim/**` oturumsuz 303; `no-store` + `noindex` | `app.js`, `send` | `admin` "oturumsuz" |
| 3.3 | CSP (istek başına nonce, `script-src`'de `unsafe-inline/eval` yok), nosniff, Referrer-Policy (`strict-origin-when-cross-origin`; `/siparis*`, `/sepet*`, `/yonetim*` için `same-origin`), Permissions-Policy, COOP, CORP, X-Frame-Options, üretimde HSTS ve `upgrade-insecure-requests`; HTML `no-store`; statik `public, max-age=3600` + ETag | `src/security/headers.js`, `app.js` `send` | `security-request` "başlıklar" |
| 3.3 | Genel hata sayfaları; `X-Request-Id`; ayrıntı yalnızca günlükte | `app.js` `fail`, `views/error.js` | `security-request` "hata" |
| 3.4 | Statik dosyalar: açılışta taranan URL→dosya haritası; istek anında yol birleştirme yok; dotfile/`.html`/harita dışı 404; uzantı izin listesi | `src/security/static.js` | `security-request` "statik" |
| 3.5 | Yalnız hazırlanmış SQL; sıralama/filtre izin listesi (`pick` ile prototip anahtarları dışlanır); `LIKE` kaçışı; sorgu ≤ 60 | `services/*.js` | `shop` "sql" |
| 3.5 | Çıktı kaçışı `html` şablonuyla zorunlu; istemci JS'i `textContent` kullanır | `src/lib/html.js` | `html`, `shop`/`admin` "xss", `catalog` "görünümler" |
| 3.6 | Fiyat/ad/ücret/toplam yalnız sunucuda; karavan ve pasif ürün sepete girmez; adet 1..20, ≤ 30 kalem; `Number.isSafeInteger` | `services/cart.js`, `orders.js`, `lib/money.js` | `shop` "fiyat" |
| 3.6 | Stok: tek `BEGIN IMMEDIATE`, `UPDATE … WHERE stock >= ?` + `stock >= 0` CHECK | `services/orders.js` | `shop` "stok" |
| 3.6 | Yineleme güvenliği: ziyaretçiye imzalı `order_key`, `idempotency_key UNIQUE` | `security/csrf.js`, `orders.js` | `shop` "yineleme" |
| 3.6 | Ödeme/teslimat eşlemesi, ilçe izin listesi | `routes/checkout.js`, DB CHECK | `shop` "doğrulama" |
| 3.6 | Durum makinesi; `iptal` stoğu tam bir kez geri yükler (durum koşullu UPDATE, aynı işlem) | `orders.js` `changeOrderStatus` | `admin` "durum makinesi" |
| 3.6 | Sipariş sorgulama: numara + 10 karakter RASTGELE kod (CSPRNG); DB'de tuzlu SHA-256; düz metin yalnız `visitor_state` içinde siparişe bağlı 15 dk tutulur; yanlış numara = yanlış kod | `orders.js`, `services/visitor.js`, `routes/checkout.js` | `shop` "takip", `hardening` "takip kodu" |
| 3.7 | Kayan pencere hız sınırı, IPv6 /64, `X-Forwarded-For` yalnız `TRUST_PROXY=1`, en sağdaki atlama; anahtar tavanı 50 000; bal küpü + imzalı `_ts` | `security/ratelimit.js`, `origin.js`, `app.js` `spamCheck` | `security-request` "hız sınırı", `csrf-spam` "spam" |
| 3.8 | En az veri; IP yalnız HMAC özeti; `SESSION_SECRET` üretimde zorunlu; JSON günlük, gövde/parola/telefon/belirteç yok; denetim kaydı | `config.js`, `app.js` | `config`, `security-request` "günlük" |

## 3. Sırlar ve yapılandırma

- `SESSION_SECRET` ≥ 32 bayt ve yeterince çeşitli olmalıdır; üretimde eksik/zayıfsa `loadConfig` hata atar ve süreç açılmaz.
  Geliştirmede sır yoksa süreç ömrü boyunca geçerli rastgele bir sır üretilir ve uyarı yazılır. Koda gömülü sır yoktur.
- Sırrı değiştirmek tüm ziyaretçi çerezlerini, form belirteçlerini ve yönetici CSRF belirteçlerini geçersiz kılar
  (yönetici oturumları DB'de özetle tutulduğu için sürer). Sipariş takip kodları DB'deki tuzlu özetle doğrulanır; sırra bağlı değildir.
- `.env` ve `data/` `.gitignore`'dadır.

## 4. Bilinçli kararlar ve kabul edilen riskler

1. **Google Fonts** (`style-src https://fonts.googleapis.com`, `font-src https://fonts.gstatic.com`): kitin yazı tipi bağlantısı
   için tek üçüncü taraf kaynaktır; ziyaretçinin IP'si Google'a gider. Kabul edilen risk. Yazı tipi dosyaları yerelden
   sunulursa bu iki kaynak CSP'den kaldırılır.
2. **`img-src 'self' data:`**: plan metnindeki başlangıç değeridir. Kit `data:` görsel kullanmıyorsa 2. aşamada
   `src/security/headers.js`'ten `data:` kaldırılmalıdır. `style-src-attr 'unsafe-inline'` **eklenmemiştir**; kit satır içi
   stil özniteliği yazıyorsa bu gevşetme gerekçesiyle buraya yazılıp eklenmelidir.
3. **GET'te yan yazmalar** (iş durumunu değiştirmeyenler): flash iletisi ilk gösterimde silinir; yönetici oturumunun `last_seen_at`
   değeri yenilenir; geçersiz/süresi dolmuş yönetici oturumu satırı silinir. Hepsi yalnızca `GET`'te çalışır; **`HEAD` hiçbir yan
   etki üretmez** (flash tüketilmez, oturum yenilenmez/silinmez). Takip kodunun gösterimi artık yazma gerektirmez (aşağıya bakın).
4. **Bellek içi hız sınırı** tek süreçlidir; süreç yeniden başlayınca sayaçlar sıfırlanır. Çok süreçli/çok sunuculu kurulumda
   ters vekil katmanında ek sınır önerilir. Kilit sayacı ve yönetici girişi DB'de tutulduğu için yeniden başlatmayla atlatılamaz.
5. **`Sec-Fetch-Site: same-site` da reddedilir** (plan yalnız `cross-site` der): kardeş alt alan adından gelen POST'lar kabul edilmez.
6. **scrypt maliyeti** (N=2^15, r=8, p=3) giriş denemesi başına yaklaşık 0,3-0,5 sn CPU harcar; giriş IP başına 10/15 dk ile sınırlıdır.
   Bilinmeyen kullanıcı ve kilitli hesap için de aynı maliyet ödenir (zamanlama eşitleme).
7. **E-posta/SMS yok**: takip kodu yalnızca sipariş sonrası sayfada bir kez gösterilir; kaybolursa müşteri mağazayı arar.
8. Telefon/e-posta yalnızca kimlik doğrulaması yapılmadan kaydedilir; yönetim ekranında düz metin olarak (kaçışlı) görünür.

## 5. Dağıtım denetim listesi

README "Dağıtım" bölümüne bakın: HTTPS ters vekil, `TRUST_PROXY`, yetkisiz kullanıcı, SQLite yedeği, Node güncelliği,
ilk yönetici. Ek olarak: ters vekil `X-Forwarded-For`'u istemciden gelen değerle **eklemeli** (en sağdaki girdi vekilin
gördüğü adrestir), `Host` başlığını olduğu gibi iletmeli ve HTTP'yi HTTPS'e yönlendirmelidir.

## 6. Yönetici girişi: kilit tasarımı, artık risk ve kurtarma

**Tasarım.** Her giriş denemesi hesap (kullanıcı adı özeti) başına tek uçuşlu kuyruktan geçer: kilit denetimi, parola doğrulaması
ve sayaç güncellemesi araya girmeden yapılır; paralel istekler birbirinin kilidini aşamaz. Kuyrukta 1 işlenen + en çok 5 bekleyen
vardır; fazlası aynı tekdüze iletiyle `429` alır. Bilinmeyen kullanıcı adları da (özetlenmiş adla) aynı kuyruktan ve sahte özetle
doğrulamadan geçer. Kilit `admin_login_locks(admin_id, ip_key_hash)` satırındadır: 5 hata → o IP anahtarı o hesap için 15 dk
kilitli, her kilitte iki katı (en çok 24 sa). Kilit DB'dedir, yeniden başlatmayla kalkmaz. Denetim kaydında bilinmeyen kullanıcı adı ham
yazılmaz (HMAC özeti).

**Neden hesap başına değil.** Hesap başına kilit, anonim biri 5 yanlış parolayla tek yöneticiyi sonsuza dek kilitleyebildiği için
hizmet reddi saldırısıydı. Artık saldırgan yalnızca kendi IP anahtarını kilitler (IPv6 için /64).

**İki şerit.** Salt "tek şerit" tasarım, saldırganın hesap kuyruğunu farklı IP'lerden sürekli doldurup gerçek yöneticiyi dışarıda
tutmasına izin veriyordu. Bu yüzden iki şerit vardır:

1. **Bilinen cihaz şeridi.** Başarılı girişte `kk_dev` (üretimde `__Host-kk_dev`; `HttpOnly`, `SameSite=Strict`, `Secure` üretimde, `Path=/`,
   180 gün) çerezi verilir: değer = rastgele 128 bit kimlik + HMAC(`SESSION_SECRET`, yönetici id, kimlik, **parola özetinin SHA-256'sı**).
   Doğrulama durumsuz ve sabit zamanlıdır. Cihaz şeridi **yalnızca** çerez geçerli **ve** (hesap, cihaz) çifti kilitli değil **ve** cihaz
   kuyruğunda (en çok 2 bekleyen) yer varsa kullanılır; aksi hâlde istek, hata ya da farklı ileti olmadan çerezsiz gibi (herkese açık
   şerit, (hesap, IP anahtarı) kilidi) işlenir. Geçersiz, bozulmuş, süresi dolmuş ya da başka yöneticiye ait çerez de çerezsiz sayılır.
   Çerez değeri günlüğe/denetime yazılmaz.
2. **Herkese açık şerit** (çerezsiz) sırayla: (a) IP hız sınırı (10/15 dk); (b) **genel uçuştaki sayaç**: tüm kullanıcı adları birlikte
   en çok 8 istek (çalışan + bekleyen); tavanda kuyruk girdisi oluşturmadan ve scrypt çalıştırmadan anında `429 + Retry-After: 5`;
   (c) hesap başına tek uçuşlu kuyruk (1 işlenen + en çok 5 bekleyen); (d) genel doğrulama kapısı. Kuyruğun başına gelen iş,
   istemci gitmişse doğrulanmadan düşürülür; 8 sn'den uzun beklemişse doğrulanmadan `429 + Retry-After` alır. Koparan istemcinin
   işi sırasını beklemeden kuyruktan çıkarılır. Sayaç her yolda `finally` ile düşer; iş yokken bütün kuyruk/kapı yapıları boştur.
   Kilit (hesap, IP özeti) çiftine aittir: 5 hata → 15 dk, her kilitte ×2, en çok 24 sa.

**Genel CPU sınırı:** iki şerit birlikte aynı anda en çok 2 parola doğrulaması çalıştırır; biri cihaz şeridine ayrılmıştır
(herkese açık şerit en çok 1 slot kullanır), dolayısıyla herkese açık şeride yapılan sel cihaz şeridinin slotunu dolduramaz.

**Çalıntı cihaz çerezi.** Çerez tek başına giriş sağlamaz; parola da gerekir. Çerezi çalan biri cihaz çiftini en çok 5 yanlış denemeyle
kilitleyebilir, ama bu yalnızca sahibin hızlı şeridini bir süre kapatır: sahibin istekleri yukarıdaki kuralla herkese açık şeride
düşer ve doğru parolayla girer. Hırsız doğrulanan en çok 5 (cihaz) + 5 (kendi IP anahtarı) deneme elde eder. Cihaz çerezleri tek tek
iptal edilemez; yalnızca parola değişimiyle (`create-admin --update`) hepsi birlikte iptal olur.

**Artık risk.** (1) Bir sel sürerken yeni bir cihazdan (çerezsiz) yapılan ilk giriş **anında `429`** alır (doğrulama kuyruğuna girmez);
sel bitince birkaç saniye içinde (sayaç boşalır, bekleyenler düşer) çerezsiz giriş yeniden çalışır. Cihaz bir kez girdikten sonra
çerez sayesinde seli etkilenmez. (2) Çok sayıda farklı IP'den dağıtık tahmin, kilitler IP başına sayıldığı için engellenmez; bunu
sınırlayan: genel uçuş tavanı (8), hesap başına seri kuyruk, genel CPU sınırı (saniyede en çok birkaç deneme), IP başına 10/15 dk giriş
hız sınırı ve parola gücü (≥ 12 karakter). (3) `TRUST_PROXY=1` iken `X-Forwarded-For`'u üzerine **yazmayan** bir vekil, istemcinin
kendi kilit/hız anahtarını seçmesine olanak verir: vekil başlığı ezmeli ya da `TRUST_PROXY` kapalı kalmalıdır (README "Dağıtım" 2. madde).

**Kurtarma.** Yönetici kendi IP'sinden kilitlendiyse: (1) kilit süresi dolana kadar bekleyin ya da başka bir ağdan girin (cihaz şeridiyle ilgili bir sorunda yapılacak bir şey yoktur: giriş otomatik olarak herkese açık şeride düşer); (2)
sunucuda `node scripts/create-admin.js <kullanici> --update` parolayı yeniler, o hesabın tüm kilitlerini siler **ve** tüm bilinen cihaz çerezlerini iptal eder (sonraki giriş herkese açık şeritten yapılır, başarılı olunca yeni çerez verilir); (3) acil
durumda `DELETE FROM admin_login_locks;`.

## 7. Takip kodu

Kod CSPRNG ile üretilir (`crypto.randomInt`, yanlılıksız), `SESSION_SECRET`'tan türetilmez. `orders`'ta yalnızca `sha256(no|kod)`
durur. Düz metin, ziyaretçinin `visitor_state` kaydında siparişe bağlı olarak 15 dk tutulur, `/siparis/tamam` her GET'inde (yazma
olmadan) gösterilir; süre dolunca okunurken süzülür, temizlik işi kalıcı olarak siler. Görülmeden verilen ikinci sipariş birincinin
kodunu silmez ("Diğer siparişleriniz"). Süre dolduktan sonra kod yalnızca müşterinin kendi notunda kalır; kaybolursa mağaza aranır.

## 8. Diğer sertleştirmeler

- Ürün formu iyimser eşzamanlılık kullanır (`products.rev`, stok/fiyat/yayın değişince tetikleyiciyle artar); eski form
  422 ile reddedilir, böylece form açıkken verilen sipariş ezilmez.
- `busy_timeout` 250 ms; başka süreç yazma kilidini tutuyorsa 503 + `Retry-After`. `seed`/`create-admin` çalışırken sunucu açık
  kalabilir; yalnızca yazma anında kısa süreli 503 görülebilir.
- `audit_log` 90 gün saklanır; `rate_limited` kaydı (sınırlayıcı, anahtar) başına pencere başına tek yazılır.
- Yönetim kapısı `/yonetim/` önekinin tamamında yönlendirmeden önce çalışır (bilinmeyen rota da 303).
- `clientError` yanıtları ve her yanıt `nosniff` + `Cache-Control` taşır; `connectionsCheckingInterval=1000`.
- Ürün slug'ları DB tetikleyicisiyle (`a-z0-9-`) ve seed betiğinde doğrulanır.

## 9. Ek notlar (üçüncü tur)

- Ürün formunda sürüm (`rev`) önce denetlenir: eksik, bozuk ya da güncel olmayan sürümde diğer alan hatalarından bağımsız olarak yalnızca
  güncel DB değerleri gösterilir (gönderilen eski değerler atılır); sürüm güncelse kullanıcı girdisi aynı sürümle korunur.
- Süresi dolan düz metin takip kodları 5 dk'da bir silinir (`startMaintenance`), `PRAGMA secure_delete=ON` ile sayfalar sıfırlanır.
- Statik gövde önbelleği toplam 32 MB ile sınırlıdır (LRU).
- Beklenmeyen iç hatalar, istemci bağlantıyı kesmiş olsa da `error` düzeyinde günlüğe yazılır.

## 10. Origin / Sec-Fetch-Site kuralları (POST) ve Referrer-Policy

`originOk` (`src/security/origin.js`) tam olarak şunları uygular:

1. `Origin` yoksa: `Sec-Fetch-Site` yoksa ya da `same-origin`/`none` ise kabul (eskisi gibi).
2. `Origin` gerçek bir köken ise izin listesinde (PUBLIC_ORIGIN, geliştirmede izinli `localhost`/`127.0.0.1` hostları) olmalıdır; değilse ret.
3. `Origin` tam olarak `null` ise **yalnızca** `Sec-Fetch-Site: same-origin` ile kabul; başlık yoksa, `cross-site`, `same-site`, `none` ya da başka bir değerse ret.
4. Her durumda `Sec-Fetch-Site` varsa `same-origin` ya da `none` dışındaki her değer (`cross-site`, `same-site`, …) reddedilir.

CSRF belirteci (`_csrf`, HMAC) ve `SameSite` çerezler ayrıca aynen sürer; bu kural onları gevşetmez.

**Neden `null`?** Tarayıcılar, `Referrer-Policy: no-referrer` olan bir belgeden yapılan CORS-dışı gezinme POST'una `Origin: null` ekler
(Fetch standardı, "append a request Origin header"). Önceki sürüm hassas sayfalarda `no-referrer` gönderdiği için gerçek tarayıcıda
sipariş, sepet güncelleme, takip ve yönetici girişi 403 alıyordu. Düzeltme iki katmanlıdır: (a) hassas önekler (`/siparis*`, `/sepet*`,
`/yonetim*`) artık `Referrer-Policy: same-origin` gönderir: başka sitelere yine hiç referrer gitmez (gizlilik hedefi korunur) ve aynı
site form POST'larında tarayıcı gerçek `Origin`'i yollar; (b) yine de `null` gelirse yalnızca tarayıcının sahteleyemeyeceği
`Sec-Fetch-Site: same-origin` ile kabul edilir. `fetch()` POST'ları (sepete ekle) zaten gerçek `Origin` taşır.

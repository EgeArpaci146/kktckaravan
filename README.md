# KKTC Karavan

Kuzey Kıbrıs'ta karavan vitrini ve karavan parçası mağazası. Bağımlılıksız Node.js (`node:http`, `node:sqlite`,
`node:crypto`, `node:test`); sunucuda üretilen HTML; JavaScript kapalıyken de çalışır.

- Parçalar sepetle sipariş edilir: havale/EFT, kapıda ödeme ya da mağazadan teslimde ödeme.
- Karavanlar için teklif/rezervasyon talebi bırakılır. **Sitede kart verisi yoktur.**
- Yönetim paneli: siparişler, talepler, ürün fiyat/stok/yayın durumu.
- Ürün gerçeği: `PRODUCT.md`. Uygulama planı: `PLAN.md`. Güvenlik: `docs/SECURITY.md`.

Gerekli: **Node.js ≥ 24** (`node:sqlite`). `npm install` gerekmez.

## Hızlı başlangıç (geliştirme)

```sh
node scripts/seed.js                       # örnek katalog (3 karavan, 18 parça)
node scripts/create-admin.js yonetici      # parolayı ekranda görünmeden sorar (en az 12 karakter)
#   Terminal dışında (Git Bash/otomasyon) parola stdin'in ilk satırından okunur:  node scripts/create-admin.js yonetici < parola.txt
node server.js                             # http://localhost:4173
node --test                                # tüm testler (bellek içi DB)
```

Ortam değişkenleri `.env` dosyasından (`.env.example`'ı kopyalayın) ya da süreç ortamından okunur:

| Değişken | Anlamı |
|---|---|
| `NODE_ENV` | `production` iken katı kip (aşağıya bakın) |
| `PORT`, `HOST` | Varsayılan `4173`, `127.0.0.1` |
| `SESSION_SECRET` | ≥ 32 bayt rastgele. **Üretimde zorunlu**; eksik/zayıfsa süreç açılmaz |
| `PUBLIC_ORIGIN` | Sitenin dış adresi, örn. `https://alanadi.example`. **Üretimde zorunlu** (https) |
| `TRUST_PROXY` | `1` ise `X-Forwarded-For`'un en sağdaki girdisi istemci IP'si sayılır |
| `DB_PATH` | SQLite dosyası (varsayılan `data/kktckaravan.db`) |

İş bilgileri (telefon, adres, banka, çalışma saatleri, teslimat ücretleri) tek dosyada: `config/site.json`.
`null` olan bilgi sayfada gösterilmez; `assumed: true` olanlar örnek değerdir ve sayfada `data-assumed` ile işaretlenir.
Örnek katalog `seed/catalog.json`'dadır (`"demo": true`); gerçek katalog yönetim ekranından fiyat/stok olarak düzenlenir,
yeni ürün eklemek için şimdilik bu dosyaya eklenip `node scripts/seed.js` çalıştırılır (var olan ürünlere dokunulmaz).

## Dizin düzeni

```
server.js            giriş: ayar, DB, HTTP sunucusu, zaman aşımları, düzgün kapanış
src/app.js           createApp({ db, config }): dinlemeden test edilebilir işleyici
src/security/        başlıklar, CSRF, oturum, hız sınırı, gövde, statik, parola, denetim, origin
src/services/        katalog, sepet, sipariş, talep, yönetim, ziyaretçi durumu
src/routes/          public, cart, checkout, inquiry, admin
src/views/           html`` şablonları (render(ctx, data) → SafeHtml), layout, bileşenler
config/site.json     iş bilgileri    seed/catalog.json  örnek katalog
scripts/             seed.js, create-admin.js
test/                node --test (uçtan uca, bellek içi DB, listen(0) + fetch); test-support/ ortak yardımcılar
public/              statik dosyalar (açılışta taranır; yeni dosya için süreci yeniden başlatın)
```

## Testler

`node --test` bellek içi SQLite ve `listen(0)` + `fetch` ile uçtan uca çalışır; statik dosya testleri gerçek `public/`
yerine `test/fixtures/public` kullanır. Saat enjekte edilir (`config.now`), bu yüzden oturum/form süreleri beklemeden test edilir.

## Dağıtım (üretim)

1. **HTTPS ters vekil arkasında çalıştırın** (Caddy, nginx vb.). Node doğrudan internete açılmaz; vekil HTTP'yi HTTPS'e yönlendirir,
   `Host` başlığını olduğu gibi iletir ve `X-Forwarded-For` ekler. `HOST=127.0.0.1` ile yalnızca vekile dinleyin.
2. **`TRUST_PROXY=1`** yalnızca tam olarak bir güvenilir vekil varsa **ve vekil gelen `X-Forwarded-For` başlığını ezip/ekleyerek** iletiyorsa. Başlığı olduğu gibi geçiren bir vekil ya da vekilsiz kurulum, istemcinin kendi hız sınırı/kilit anahtarını seçmesine izin verir. Vekil yoksa `0` bırakın (başlık yok sayılır).
3. **Ortam**: `NODE_ENV=production`, `PUBLIC_ORIGIN=https://alanadi.example`, `SESSION_SECRET` (en az 32 bayt):
   `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. Sırrı depoya koymayın.
   Üretimde çerezler `__Host-` önekli ve `Secure`, `Strict-Transport-Security` ve `upgrade-insecure-requests` açıktır.
4. **Yetkisiz kullanıcıyla çalıştırın** (root değil). Bu kullanıcı yalnızca `data/` dizinine yazabilmelidir; kod dizini salt okunur olabilir.
5. **SQLite yedeği**: WAL kipinde çalışır. Çalışırken tutarlı yedek için `sqlite3 data/kktckaravan.db ".backup yedek.db"`
   (ya da süreci durdurup `kktckaravan.db`, `-wal`, `-shm` dosyalarını birlikte kopyalayın). Yedekleri sunucudan ayrı saklayın;
   içinde müşteri verisi vardır.
6. **Node güncelliği**: Node ≥ 24'ün güvenlik yamalı son sürümünü kullanın; `node:sqlite` ve HTTP katmanı Node ile gelir.
7. **İlk yönetici** (sunucu açıkken de çalıştırılabilir; DB başka süreç tarafından yazılıyorsa en çok 250 ms bekler, olmazsa hata verir, yeniden deneyin): `node scripts/create-admin.js <kullanici-adi>` (varsayılan hesap/parola yoktur). Parolayı değiştirmek için `--update`.
8. **Süreç yöneticisi** (systemd, pm2 vb.) süreci çökmede yeniden başlatır; sunucu `uncaughtException`/`unhandledRejection`'da
   günlük yazıp düzgün kapanır, `SIGTERM`'de bağlantıları bitirip kapanır.
9. Günlükler stdout'a JSON satırı olarak yazılır (gövde, parola, telefon, e-posta, belirteç yazılmaz). Güvenlik olayları ayrıca
   `audit_log` tablosundadır.
10. `seed`/`create-admin` sunucu açıkken çalışabilir; çakışırsa sunucu o an kısa süre 503 + `Retry-After` döner, betik hata verir ve yeniden denenir. Yönetici kendi IP'sinden kilitlenirse kurtarma: `docs/SECURITY.md` §6.
11. Dağıtım öncesi `docs/SECURITY.md` §4'teki kabul edilen riskleri gözden geçirin.

## Görünüm sözleşmesi (tasarım için)

- `src/lib/html.js`: ``html`<p>${x}</p>` `` her ara değeri kaçışlar; `raw()` yalnızca sabit parçalar içindir.
- Her görünüm `render(ctx, data)` verir; `ctx = { nonce, csrfToken, formTs, cartCount, site, path, flash, admin, assets, towns }`.
- Sayfaları `layout(ctx, { title, description, view: 'home'|'shop'|'admin', head?, body })` sarar.
- `style=""` özniteliği, olay işleyicisi ve nonce'suz satır içi `<script>/<style>` yazılmaz (CSP); `test/catalog.test.js` bunu denetler.
- Form sözleşmeleri (adres, yöntem, alan adları, `_csrf`/`_ts`/`website`) PLAN §4'tedir; stil değişse de bozulmaz.

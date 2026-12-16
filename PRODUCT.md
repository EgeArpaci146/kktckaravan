# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

delegated: bağımlılıksız Node.js (yerleşik `node:http` + `node:sqlite`) sunucu, sunucuda üretilen HTML, sade CSS ve aşamalı geliştirme için az miktarda tarayıcı JavaScript'i. Gerekçe: müşteri barındırmayı bize bıraktı; npm bağımlılığı olmaması tedarik zinciri riskini sıfıra yaklaştırır ve site Node çalışan her yerde tek komutla ayağa kalkar.

## Users

- **Birincil:** Kuzey Kıbrıs'ta yaşayan ve karavan almak isteyen ya da hâlihazırda karavanı olan kişiler. Çoğu telefondan bakar; karavan için günlerce karşılaştırır, parça için ise elinde bozuk bir parça ya da yaklaşan bir tatil vardır ve hızlı sonuç ister.
- **İkincil:** Mağaza personeli. Gelen siparişleri ve karavan taleplerini görür, durumlarını günceller.

## Product Purpose

KKTC Karavan'ın karavanlarını ve karavan parçalarını çevrimiçi sergilemek ve satışa dönüştürmek. Başarı: ziyaretçinin bir karavan için rezervasyon/teklif talebi bırakması ya da parça siparişini tamamlaması; mağazanın bu kayıtları eksiksiz ve güvenli biçimde alması.

## Positioning

Adada fiziksel olarak bulunan bir karavan satıcısı: araç yerinde görülür, parça adadaki stoktan aynı gün teslim alınabilir. İthalat ve gümrük bekleme süresi olmadan elde edilebilen stok, anakaradan sipariş veren bir sitenin kopyalayamayacağı şeydir. (Varsayım: stok adada tutuluyor; müşteriyle doğrulanacak.)

## Operating Context

- Karavanlar yüksek tutarlı, tek adetlik ürünlerdir; çevrimiçi ödenmez. Ziyaretçi teklif/rezervasyon talebi bırakır, mağaza geri arar.
- Parçalar sepetle sipariş edilir. Ödeme havale/EFT, kapıda ödeme ya da mağazadan teslimde yapılır.
- Sitede kart verisi hiçbir biçimde alınmaz, işlenmez, saklanmaz.
- Karavan fiyatları sterlin (GBP), parça fiyatları Türk lirası (TRY) olarak gösterilir. (Varsayım: KKTC'de araç ilanlarındaki yaygın uygulama; müşteriyle doğrulanacak.)

## Capabilities and Constraints

- Karavan vitrini: liste, filtre, ayrıntı sayfası, teknik özellikler, teklif/rezervasyon talebi.
- Parça mağazası: kategori, arama, ürün sayfası, stok durumu, sepet, sipariş.
- Sipariş takibi: sipariş numarası ve gizli bağlantı ile durum görüntüleme.
- Yönetim paneli: sipariş ve talep listesi, durum güncelleme.
- İletişim formu.
- Dil: Türkçe.
- Kararlaştırılmamış: çevrimiçi kart ödemesi (sanal POS) bu sürümde yok; KDV oranı ve teslimat ücretleri müşteriden gelecek, şimdilik ayar dosyasında örnek değerler.

## Brand Commitments

- Ad: KKTC Karavan.
- Logo, marka rengi ve kurumsal dil henüz yok; bu sürümde yazıyla kurulan bir marka imzası kullanılır.

## Evidence on Hand

Gerçek içerik yok. Aşağıdakilerin tamamı örnektir ve müşteri içeriğiyle değiştirilecektir:

- Karavan ve parça kataloğu (adlar, fiyatlar, stoklar, özellikler).
- Telefon, WhatsApp, e-posta, adres, çalışma saatleri, banka hesap bilgileri.
- Fotoğraflar: Pexels'ten alınmış (Pexels Lisansı), modern görünümlü geçici kareler (stand-in); kayıt `design/photos-manifest.json`. Hiçbiri müşterinin karavanı, sahası ya da ürünü değildir; müşteri fotoğraflarıyla değiştirilecektir. Parçalar için ürün başına fotoğraf kullanılmaz.

Uydurulmayacaklar: müşteri yorumu, satış adedi, ödül, yetkili bayilik iddiası, marka ortaklığı.

## Product Principles

1. **Güven önce gelir.** Para ve kişisel veri alan her adım sunucuda doğrulanır; ziyaretçi ne olduğunu ve sırada ne olduğunu her zaman bilir.
2. **Telefon birincil ekrandır.** Her akış tek elle, zayıf bağlantıda tamamlanabilir.
3. **Karavan ile parça ayrı alışverişlerdir.** Biri günlerce düşünülür, diğeri dakikalar içinde biter; arayüz ikisini aynı kalıba sokmaz.
4. **Olmayan şey gösterilmez.** Stokta olmayan ürün, bilinmeyen fiyat ya da var olmayan referans uydurulmaz.

## Accessibility & Inclusion

WCAG 2.2 AA hedeflenir: klavye ile tam kullanım, görünür odak, yeterli karşıtlık, `prefers-reduced-motion` desteği, JavaScript kapalıyken de çalışan sepet ve formlar.

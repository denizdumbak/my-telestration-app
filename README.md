# Taktik Alan Çizici

Maç görüntülerine ve videolarına telestrasyon (taktik çizim) yapmak için tarayıcıda çalışan bir araç. Oyuncu halkaları, köşe eklenebilen alanlar, kavisli oklar, halkalara bağlı çizgiler ve isim etiketleri çizip sonucu PNG ya da MP4 olarak indirir.

**Uygulamayı aç:** https://KULLANICI.github.io/my-telestration-app/

## Özellikler

- **Araçlar:** seç, oyuncu halkası (4 stil), alan (sınırsız köşe), ok / çizgi (kavisli, kesikli), bağlantı çizgisi, isim etiketi, yazı, şekil (dikdörtgen, elips), görüş (koni / silindir, tarama dalgalarıyla), spotlight (yukarıdan inen ışık silindiri), kalem
- **Yerde görünüm:** çim maskesi (keying) ile halka, alan ve bağlantılar oyuncuların altında kalır; oyuncular, top ve saha çizgileri çizimin önünde görünür
- **Takım renkleri:** iki takım rengi tanımlanır, o renkle çizilen her şey tek yerden değişir
- **Düzenleme:** çoklu seçim (Ctrl/Shift, kutu seçimi), çoğalt, öne/arkaya al, geri al / ileri al, katmanlar
- **Çıktı:** görüntüyle birleşik PNG ya da şeffaf PNG, orijinal çözünürlükte
- **Proje dosyası:** Ctrl+S ile aynı `.json` dosyasının üzerine kaydeder, Ctrl+O ile açar
- **Uygulama olarak yüklenebilir (PWA):** Chrome'da adres çubuğundaki "Yükle" simgesiyle masaüstü uygulaması olur, internetsiz de çalışır

## Video modu (dondur ve anlat)

- Bir maç klibi yükle (MP4, WebM, MOV). Çizmek istediğin karede dur ve bir araçla çizmeye başla; o kare otomatik olarak **durak** olur.
- Dışa aktarılan videoda her durakta görüntü donar ve çizimler sırayla, yumuşak hareketli girişlerle gelir: alan kenarı çizilip dolar, spotlight yukarıdan iner, görüş konisi oyuncudan uzanır ve içinde tarama dalgaları ilerler, halkalar kendini çizip dalga yayar, oklar kendini çizer, isim etiketlerinin çizgisi uzayıp yazısı açılır. Durak boyunca halkalar hafifçe nabız atar; süre dolunca çizimler söner ve video devam eder.
- Her durağın donma süresi ve animasyonu ayrı ayarlanır. Çim maskesi her durakta ayrı hesaplanır.
- Dışa aktarma WebCodecs ile kare kare yapılır: kaynağın her karesi kendi zaman damgasıyla, yüksek bit hızında H.264 MP4'e (Instagram ve WhatsApp uyumlu) kodlanır; kare hızı ve çözünürlük kaynakla aynı kalır, ses orijinal dosyadan alınır. WebCodecs olmayan tarayıcılarda gerçek zamanlı kayda (MediaRecorder) geri döner.
- Video hiçbir yere yüklenmez; her şey tarayıcıda işlenir.

## Kısayollar

| Tuş | İşlev |
|---|---|
| V H A O B E T S G L K | Seç, halka, alan, ok, bağlantı, etiket, yazı, şekil, görüş, spotlight, kalem |
| M / N / P | Üst menü / araçlar / ayarlar panelini aç-kapat |
| Ctrl+Z / Ctrl+Y | Geri al / ileri al |
| Ctrl+D | Çoğalt |
| Ctrl+A | Tümünü seç |
| Ctrl+S / Ctrl+Shift+S | Projeyi kaydet / farklı kaydet |
| Ctrl+O | Proje aç |
| Del | Seçileni sil |
| Ok tuşları | Seçileni kaydır (Shift ile 10 kat) |
| Boşluk | Video: önizle / durdur |
| ← / → | Video: kare kare ilerle (Shift ile 10 kare) |
| J | Video zaman çizelgesini aç-kapat |

## Geliştirme (Vite + TypeScript)

```bash
npm install
npm run dev          # geliştirme sunucusu
npm run typecheck    # tsc --noEmit
npm test             # Vitest birim testleri
npm run test:e2e     # derler + Playwright tarayıcı duman testleri (TAC_CHROME=/yol/chrome ile Chrome seçilebilir)
npm run build        # dist/index.html: JS ve CSS gömülü TEK DOSYA + PWA dosyaları (manifest, sw.js, icons)
npm run package      # release/: taktik_alan_cizici.html ve my-telestration-app.zip (kaynak dahil)
```

Test videosu `scripts/make-fixture.sh` ile üretilir (ffmpeg gerekir); `tests/fixtures/pitch.mp4` olarak depoda durur.

### GitHub Pages
Bu depoda `docs/` klasörü derlenmiş PWA'dır. Pages ayarı: *Deploy from a branch → main → /docs*. Yeni sürüm için `npm run package` çıktısındaki `docs/` klasörünü güncelle.

## Mimari

```
src/
  core/      durum (state), tipler, sabitler, geometri, renk, geçmiş (undo/redo), nesne işlemleri (model)
  render/    çizim (draw), motion girişleri, sahne birleştirme (çim maskesi), seçim/tutamaç, durak ilerlemesi
  tools/     araç çubuğu, işaretçi ve klavye olayları
  ui/        paneller (özellikler, katmanlar), açılır menüler (docks), yükleyici, toast
  video/     durak yönetimi, oynatma motoru, zaman çizelgesi, dışa aktarma (WebCodecs MP4 + gerçek zamanlı yedek)
  export/    PNG, proje dosyası biçimi (saf, test edilebilir) ve proje kaydet/aç akışı
  platform/  platform adaptörü (aşağıya bak)
  main.ts    başlangıç ve bağlama
```

Arayüz yerleşimi (üst bar, sol araç çubuğu, sağ panel, alt zaman çizelgesi) `index.html` ile `src/ui/docks.ts` içinde kendi bileşenleri olarak durur; bir sonraki fazdaki yeni yerleşim bu parçaları yeniden düzenleyerek kurulabilir. Çizim durumunun tamamı `core/state.ts` içindeki tek `S` nesnesindedir; `setObjects()` aktif duraktaki çizim listesini her zaman senkron tutar.

### Platform adaptörü (masaüstüne hazırlık)
Dosya açma/kaydetme, indirme/dışa aktarma, tercih saklama, "açılışta dosya ile aç", kaydedilmemiş değişiklik koruması ve çevrimdışı destek `src/platform/types.ts` içindeki `Platform` arayüzünün arkasındadır. Renderer kodu File System Access API, indirme bağlantısı, service worker ya da localStorage'a doğrudan dokunmaz. Şimdiki uygulama `platform/web.ts` (tarayıcı, PWA, artifact görüntüleyici). Electron sürümü aynı arayüzü preload köprüsüyle (`fs`, `dialog`) uygulayıp `main.ts` içindeki `setPlatform(...)` çağrısına verilecek; başka kod değişmez.

### Bilinen sınırlar
- Nesne tipi (`Obj`) gevşek tiplidir (türe göre değişen alanlar); sıkı birleşik tipler sonraki işlerden biri.
- MP4 dışa aktarma Chromium tabanlı tarayıcı ister; WebCodecs yoksa gerçek zamanlı kayda (MediaRecorder) düşer. Google Fonts çevrimiçi yüklenir; çevrimdışıyken yedek yazı tipleri kullanılır.

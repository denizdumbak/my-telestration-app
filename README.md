# Taktik Alan Çizici

Maç görüntülerine ve videolarına telestrasyon (taktik çizim) yapmak için tarayıcıda çalışan bir araç. Oyuncu halkaları, köşe eklenebilen alanlar, kavisli oklar, halkalara bağlı çizgiler ve isim etiketleri çizip sonucu PNG ya da MP4 olarak indirir.

**Uygulamayı aç:** https://denizdumbak.github.io/my-telestration-app/

## Özellikler

- **Araçlar:** seç, oyuncu halkası (4 stil), alan (sınırsız köşe), ok / çizgi (kavisli, kesikli), bağlantı çizgisi, isim etiketi, yazı, şekil (dikdörtgen, elips), görüş (koni / silindir, tarama dalgalarıyla), spotlight (yukarıdan inen ışık silindiri), kalem
- **Yerde görünüm:** çim maskesi (keying) ile halka, alan ve bağlantılar oyuncuların altında kalır; oyuncular, top ve saha çizgileri çizimin önünde görünür
- **Takım renkleri:** iki takım rengi tanımlanır, o renkle çizilen her şey tek yerden değişir
- **Düzenleme:** çoklu seçim (Ctrl/Shift, kutu seçimi), çoğalt, öne/arkaya al, geri al / ileri al, katmanlar
- **Çıktı:** görüntüyle birleşik PNG ya da şeffaf PNG, orijinal çözünürlükte
- **Proje dosyası:** Ctrl+S ile aynı `.json` dosyasının üzerine kaydeder, Ctrl+O ile açar
- **Uygulama olarak yüklenebilir (PWA):** Chrome'da adres çubuğundaki "Yükle" simgesiyle masaüstü uygulaması olur, internetsiz de çalışır

## Arayüz (v2.1): pro analiz düzeni

Metrica PlayBase / LongoMatch tarzı çalışma alanı. Mevcut tüm işlevler korunur.

- **Üst çubuk:** proje adı, Dosya menüsü, **Kodla / Çiz / Sun** mod sekmeleri (Kodla ve Sun şimdilik boş yer tutucu), geri al / ileri al, panel gizleme, odak modu, Dışa aktar menüsü.
- **Sol araç çubuğu:** Seç / Oyuncu (halka, spotlight, etiket) / Çizgi (ok, bağlantı, kalem, yazı) / Alan (alan, şekil, görüş) / Ölçüm (yer tutucu). Grup simgesine tıkla: son kullanılan araç. Basılı tut ya da sağ tıkla: gruptaki tüm araçlar. Tek tuş kısayolları aynen çalışır.
- **Orta:** video ya da görüntü; altında oynat, kare kare ileri/geri, hız 0.25–2×, döngü.
- **Alt:** çok satırlı zaman çizelgesi (cetvel, video ve duraklar, her çizimin görünme aralığı, olay kodları). Ctrl + tekerlek ya da sürgüyle yakınlaştırılır.
- **Sağ:** sekmeli panel: Özellikler, Katmanlar, Kod, Klipler (son ikisi yer tutucu).
- **Boyutlandırma:** sağ panelin ve zaman çizelgesinin kenarındaki ayırıcıyı sürükle (çift tık: varsayılan, ok tuşları da çalışır). Düzen tercihleri platform adaptörü (`platform.prefs`) üzerinden saklanır.
- **F: odak modu.** Paneller gizlenir, önceki yarı saydam açılır-kapanır menü görünümü gelir. Dar ekranlarda (telefon) otomatik odak modu açılır. Minimum ekran 1280×720.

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
| F | Odak modu (tüm panelleri gizle / göster) |
| N / P / J | Araç çubuğu / sağ panel / zaman çizelgesini aç-kapat (odak modunda: araçlar / ayarlar / zaman çizelgesi menüsü; M: üst menü) |
| [ / ] | Video: oynatma hızını azalt / artır |
| Ctrl+Z / Ctrl+Y | Geri al / ileri al |
| Ctrl+D | Çoğalt |
| Ctrl+A | Tümünü seç |
| Ctrl+S / Ctrl+Shift+S | Projeyi kaydet / farklı kaydet |
| Ctrl+O | Proje aç |
| Del | Seçileni sil |
| Ok tuşları | Seçileni kaydır (Shift ile 10 kat) |
| Boşluk | Video: önizle / durdur |
| ← / → | Video: kare kare ilerle (Shift ile 10 kare) |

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

### Kurulum (kullanıcı)
- **Web / PWA:** https://denizdumbak.github.io/my-telestration-app/ adresini aç; Chrome'da adres çubuğundaki "Yükle" simgesiyle uygulama olarak kurulur.
- **Masaüstü:** [Releases](https://github.com/denizdumbak/my-telestration-app/releases) sayfasından indir: Windows (`TaktikAlanCizici-X.Y.Z-win-x64.exe` NSIS kurulum ya da `...-portable-x64.exe`), macOS (`.dmg`, imzasız: ilk açılışta sağ tık → Aç), Linux (`.AppImage`, `chmod +x` ile çalıştır).
- **Tek dosya HTML:** Releases'teki `taktik_alan_cizici.html` internetsiz tarayıcıda açılır.

## Yayın akışı (elle, ücretsiz; GitHub Actions gerekmez)

Tek yol budur; her şey kendi bilgisayarında üretilir, yalnızca GitHub web arayüzüne yüklenir.

### 1. Web sürümü (GitHub Pages)
Bir kez: depoda *Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main`, klasör `/docs` → Save*.
Adres: https://denizdumbak.github.io/my-telestration-app/

Her yeni sürümde:
```bash
npm ci
npm run build:pages        # dist/ → docs/ (PWA, yollar göreli; alt dizinde çalışır)
git add docs && git commit -m "Pages: vX.Y.Z" && git push   # PR ile main'e
```

### 2. Windows'ta kurulum dosyası üretme (NSIS + portable)
Windows 10/11 makinesinde, Node.js **22 LTS** ve Git kurulu olmalı. NSIS kurulumunu yalnızca Windows'ta ya da wine ile üretilebilir.
```powershell
git clone https://github.com/denizdumbak/my-telestration-app.git
cd my-telestration-app
git checkout v2.6.0          # etiket varsa; yoksa main
npm ci
npm run dist:win
```
- Çıktı klasörü: `release-desktop\`
- Üretilen dosyalar: `TaktikAlanCizici-X.Y.Z-win-x64.exe` (kurulum), `TaktikAlanCizici-X.Y.Z-portable-x64.exe` (kurulumsuz), `latest.yml` ve `.blockmap` (otomatik güncelleme için)
- Olası hata: "Cannot create symbolic link / privilege" gelirse PowerShell'i **yönetici** olarak aç ya da *Ayarlar → Gizlilik ve güvenlik → Geliştiriciler → Geliştirici Modu*'nu aç, sonra komutu tekrarla. Windows SmartScreen imzasız exe için uyarı verir: *Ek bilgi → Yine de çalıştır*.

macOS dmg için macOS'ta `npm run dist:mac`, Linux AppImage için Linux'ta `npm run dist:linux` (çıktı yine `release-desktop/`).

### 3. GitHub Release'i web arayüzünden açma
1. Etiketi oluştur: depo sayfasında *Releases → Draft a new release → Choose a tag → vX.Y.Z yaz → Create new tag on publish* (hedef: `main`).
2. Başlık `vX.Y.Z`, açıklamayı yaz (Generate release notes düğmesi var).
3. *Attach binaries* alanına şunları sürükle: `TaktikAlanCizici-X.Y.Z-win-x64.exe`, `TaktikAlanCizici-X.Y.Z-portable-x64.exe`, `latest.yml`, `*.blockmap` (isteğe bağlı: `.dmg`, `.AppImage`, ve `npm run package` ile üretilen `release/taktik_alan_cizici.html`).
4. *Publish release*.

Otomatik güncelleme açıksa uygulama `latest.yml` dosyasını Release'te arar; bu dosya yoksa güncelleme bulunmaz.

### GitHub Actions kullanılmıyor
Depoda otomatik workflow yoktur (hesapta Actions kapalı/ücretsiz akış tercih edildi); testler yerelde çalıştırılır: `npm run typecheck && npm test && npm run test:e2e`. İleride Actions açılırsa workflow'lar git geçmişinden (PR #1) geri alınabilir.

Çalışma düzeni: main'e doğrudan itme yok; her değişiklik dal + PR ile gelir.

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

## Masaüstü uygulaması (Electron, v2.6.0)

Aynı kod tabanı; `src/platform/electron.ts` (renderer) + `electron/` (ana süreç, preload, menü, ayarlar, güncelleyici).

- Geliştirme: `npm run electron` (derler ve açar) · Test: `npm run test:electron` (Playwright `_electron`, `xvfb-run` gerekebilir)
- Paketlenmiş uygulamayı test: `TAC_ELECTRON_EXE=/yol/TaktikAlanCizici-*.AppImage npx playwright test -c playwright.electron.config.ts`
- Paket: `npm run dist:linux | dist:win | dist:mac` (çıktı `release-desktop/`). dmg yalnızca macOS'ta, NSIS kurulumu yalnızca Windows'ta ya da wine ile derlenir.
- Wine olmayan ortamda Windows için: `npx electron-builder --win portable zip --x64 -c.win.signAndEditExecutable=false` (exe simgesi/sürüm bilgisi yazılmaz).
- Güvenlik: contextIsolation, sandbox, nodeIntegration kapalı; yalnızca `tac://app` paket dosyaları yüklenir (CSP), tüm dış ağ istekleri engellenir, IPC gönderen sayfayı doğrular.
- Proje uzantısı `.tac` (içerik JSON, şema aynı). Eski `.json` dosyaları "Proje aç" ve sürükle-bırakla açılır.
- Otomatik güncelleme: `electron-updater`, kaynak GitHub Releases. Varsayılan KAPALI (hiç ağ isteği yok). Açmak için *Yardım → Güncellemeleri otomatik denetle ve indir* işaretlenir (ya da userData/settings.json → `"autoUpdate": true`); *Güncellemeleri denetle…* elle denetler. Açıkken yalnızca ana sürecin GitHub adreslerine istekleri serbesttir. macOS'ta imzasız uygulamalar otomatik güncellenemez (elle indir).

## Saha kalibrasyonu ve ölçüm (v2.4.0)
- C aracı: şablondan (FIFA 105x68, boyut ayarlanır) en az 4 bilinen nokta işaretlenir; normalize DLT homografi, yeniden izdüşüm hatası (px ve cm) gösterilir. Kamera hareket ederse farklı zamanlarda yeni anahtar eklenir, aradaki karelerde homografi köşe tabanlı enterpole edilir.
- Kalibrasyon varsa halka/spot/görüş/şekil/alan metre cinsinden saha düzleminde çizilir; yoksa eski davranış.
- Ölçüm grubu: Mesafe (D), Açı (W), Alan (Y), Büyüteç (Z), Saha ızgarası (Q: 18 bölge, 5 koridor, üçte bir).
- Proje şeması v5 (`calib`); v4 dosyaları açılır.

## Kodlama (v2.5.0, Faz 3a)
- **Kodla** sekmesi: sağdaki *Kod* panelinde düzenlenebilir kod düğmeleri (ad, renk, kısayol tuşu, ön/arka süre, anlık ya da aç/kapat). Basış ön/arka süreli olay üretir; aç/kapat kodlarda ikinci basış aralığı kapatır. Hazır futbol şablonu gelir (Pres, Top kaybı, Top kazanımı, Şut, Korner, Serbest vuruş, Geçiş H→S / S→H, Duran top, Gol). Boşluk: oynat/durdur, ←/→: kare, Delete: seçili olayı sil, Esc: seçimi bırak.
- **Etiketler** (Sonuç, Bölge, Koridor, kendi grupların) ve **kadro** (iki takım: numara, isim, pozisyon). Etiket ve oyuncu seçimi seçili olaya, olay seçili değilse sonraki olaya uygulanır. Yazı etiketinin metni *Kadrodan* seçilebilir.
- **Zaman çizelgesi**: her kod ayrı satır; olay sürüklenir, kenarlardan boyutlanır, tıklayınca o ana gidilir. **Süzgeç**: kod, oyuncu, etiket (grup içinde "ya da", gruplar arasında "ve"). Veri sayımı: kod × oyuncu.
- **Dosyalar**: olaylar CSV (UTF-8, virgül), Sportscode/LongoMatch uyumlu XML (`<instance>` start/end/code/label), kod şablonu JSON; hepsi içe de aktarılır. Proje şeması **v6** (`code`: şablon, etiketler, kadro, olaylar); v2–v5 projeler açılır.
- Test: `npm test` (Vitest), `npm run test:e2e` (Playwright, kodlama testleri `tests/e2e/code.spec.ts`; 30 sn'lik video `scripts/make-fixture-30.sh`).

## Klipler, sunum ve veri matrisi (v2.6.0, Faz 3b)
- **Klipler** sekmesi: birden çok oynatma listesi. Klip; seçili olaydan, süzgeçteki tüm olaylardan (toplu), veri matrisi hücresinden ya da elle giriş/çıkış işaretlerinden oluşur. Klipler sürükle-bırakla (ya da ↑↓) sıralanır; her klibe ad, not, giriş/çıkış noktası verilir. Aralıktaki durak ve aralık çizimleri klibe otomatik bağlıdır ("çizimler dahil" kutusuyla kapatılır).
- **MP4 dışa aktarma**: tek dosya, WebCodecs hattı. Klipler arası *kesme* ya da *solma* (0,3–1 sn siyaha), isteğe bağlı **başlık kartı** (klip adı + not, 1–6 sn). Süre = klip süreleri + klibe giren duraklar + geçişler + kartlar (panel toplamı gösterir).
- **Sun modu**: liste tam ekran oynar (Electron'da ikinci ekran varsa orada). ←/→ klip, Boşluk oynat/durdur (durakta devam), 1/2/3 ya da L/P/H: lazer (2 sn'de söner) / geçici kalem / geçici halka, Esc: geçici çizimleri temizle, S: yan şerit, F: tam ekran, X: çık. Geçici çizimler ayrı bir katmanda yaşar; projeye ve dışa aktarmaya girmez.
- **Veri matrisi** (Kod sekmesi): satır ve sütun ekseni seçilir (kod, oyuncu, tüm etiketler, her etiket grubu: bölge, koridor…). Hücreye tıklayınca olaylar süzülür; "Playlist'e ekle" ile klip olur; CSV olarak indirilir.
- **Yapışkan seçim** (Kod sekmesi, Etiketler): açıkken seçilen etiket ve oyuncular her yeni olaya uygulanır ve Esc gerekmeden kalır; seçili olay kendi bölümünde düzenlenir.
- Durak ↔ aralık dönüşümü artık geri alınır / yinelenir. Proje şeması **v7** (`clips`); v2–v6 projeler açılır.
- Test: `tests/e2e/clips.spec.ts` (klip, ffprobe süre, sunum, matris, sticky, v6 açılışı), `perf.spec.ts` (1080p sunum p95), `tests/electron/smoke.spec.ts` #10 (diske export).

## Otomatik kodlama (v2.7.0, olay verisinden)
Videoyu işlemez; WhoScored olay verisinden seçilen takımın **toplu / topsuz oyun** klipleri ve **1./2./3. bölge** etiketi önerir. Sonuç Kodla olayı olur, olay satırlarında düzeltilir. Doğruluk verinin kalitesine bağlıdır; ilk maçta ilk 15 dakikayı elle kodlayıp karşılaştır.

**Yol 1 (önerilen, Python gerekmez): kaydedilmiş maç sayfası**
1. WhoScored'da ilgili maçın **Match Centre** sayfasını kendi tarayıcında aç, tamamen yüklensin.
2. Ctrl+S → türü **"Web Sayfası, Yalnızca HTML"** seç ve kaydet.
3. Uygulamada **Kodla → Kod paneli → Otomatik kodlama** → dosyayı seç. Hangi maç olduğu (takımlar, skor, tarih) hemen altında görünür.
4. Takımı seç, videoyu her devrenin başladığı ana getirip "Şu an" de, **Önizle**, **Ekle**.
Uygulama dosyadaki `matchCentreData` verisini yalnızca JSON olarak okur; sayfadaki hiçbir betiği çalıştırmaz. Sayfada veri yoksa (ör. "Just a moment..." sayfası kaydedildiyse) açıklayıcı hata verir.

**Yol 2 (ikincil): soccerdata betiği**, CSV üretir (uygulama CSV'yi de okur; CSV'de birden çok maç varsa maç seçtirir). WhoScored sayfa yapısını değiştirirse çalışmayabilir.
1. **Python 3.13** kur (python.org, "Add python to PATH" işaretli). soccerdata 2026.43.0 Python 3.10-3.14 ister; Python 3.15 gibi daha yenisinde pip eski soccerdata'ya düşüp pandas'ı derlemeye çalışır ve hata verir. Google Chrome de kurulu olsun.
2. Proje klasöründe: `py -3.13 -m venv .venv` → `.venv\Scripts\activate` → `pip install soccerdata==2026.43.0`
3. `python tools\whoscored_export.py --league "ENG-Premier League" --season 2026 --team "Hull" --out hull.csv`
   - Takımın birden çok maçı varsa betik hepsini indirmez; tarih ve kimlikle listeler, `--match <kimlik>` ile birini seçersin.
   - Lig hazır listesi: ENG-Premier League, ESP-La Liga, FRA-Ligue 1, GER-Bundesliga, ITA-Serie A, INT-World Cup, INT-European Championship, INT-Women's World Cup. **ENG-Championship hazır değil.**
   - Sezon: `2026`, `2026-27`, `26-27`, `2627` hepsi 2026-27 demektir; `2025` = 2025-26.
   - "NoneType is not iterable" hatası: WhoScored ana sayfasından lig listesi okunamamıştır. Betik bunu açıklar; `~/soccerdata/data/WhoScored/tiers.json` önbelleğini silip tekrar dene ya da Yol 1'i kullan.

Varsayılanlar ayarlanır: 1. bölge kendi kale tarafı (tersine çevrilir), üçte bir sınırları, 3 sn ön / 5 sn arka, top kazanınca 10 sn geçiş, 4 sn'den yakın klipler birleşir.
Not: soccerdata (2026.43.0) WhoScored'u görünür bir Chrome penceresiyle açar ve CAPTCHA çıkarsa kendiliğinden tıklayarak çözmeyi dener (kütüphanenin kendi davranışı; betik bunu açıp kapatmaz). Proxy/Tor varsayılan kapalıdır, betik kullanmaz. IP engeli çıkarsa durur, engeli aşmaya çalışma.
Not: WhoScored kullanım şartları içeriğin izinsiz kopyalanmasını yasaklar; kişisel analiz için kendi sorumluluğunda kullan, veriyi paylaşma ve maç dosyalarını depoya koyma.

# Gazlı Söndürme Hesap Aracı

[![CI](https://github.com/SLedgehammer-dev12/Gazli-Sondurme-Hesap/actions/workflows/ci.yml/badge.svg)](https://github.com/SLedgehammer-dev12/Gazli-Sondurme-Hesap/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/SLedgehammer-dev12/Gazli-Sondurme-Hesap)](https://github.com/SLedgehammer-dev12/Gazli-Sondurme-Hesap/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

NFPA 2001 / EN 15004 / ISO 14520 (temiz gaz) ve NFPA 12 (CO₂) toplam taşkın
(total flooding) **ön hesap** aracı.
Vite + React + TypeScript + Three.js (React Three Fiber); masaüstü sürümleri Electron ile paketlenir.

> Yasal uyarı: Konsantrasyon değerleri ilgili NFPA/EN/ISO bölümlerinden alınmıştır
> (tabloda bulunmayan NFPA hücreleri uygulamada DOĞRULANMADI olarak işaretlenir). Temiz gazlarda tahliye kapağı **şematiktir**.
> Tutma süresi ISO 14520-1:2023 Ek E ile, CO₂ tahliye alanı NFPA 12 §5.6.2.2 ile **ön hesap** olarak verilir. CO₂ açıklık/ventilasyon telafisi NFPA 12 A.5.5.2 denklemini kullanır
> (iç/dış sıcaklık eşit varsayımı; uzatılmış deşarj tasarımı kapsam dışıdır). ISO 6183 hesabı yoktur.
> Gerçek projelendirmede güncel standart + üretici onaylı akış yazılımı +
> door-fan testi + mühendis onayı zorunludur.

## İndirme (Masaüstü Uygulamaları)

Son sürüm: [Releases](https://github.com/SLedgehammer-dev12/Gazli-Sondurme-Hesap/releases/latest)

| Platform                             | Dosya                                   | Not                                                          |
| ------------------------------------ | --------------------------------------- | ------------------------------------------------------------ |
| Windows 10/11 (x64)                  | `Gazli-Sondurme-Hesap.vX.Y.Z.exe`       | Kurulum gerekmez (portable); çift tıkla çalışır              |
| macOS (Apple Silicon, M1 ve sonrası) | `Gazli-Sondurme-Hesap.vX.Y.Z-arm64.dmg` | DMG'yi açıp uygulamayı **Applications** klasörüne sürükleyin |

Uygulamalar **ad-hoc imzalı** dağıtılır (ücretli kod imzalama sertifikası yok). İlk açılışta sistem uyarı verirse:

- **macOS:** "Apple doğrulayamadı" uyarısı çıkarsa
  **Sistem Ayarları → Gizlilik ve Güvenlik → Yine de Aç**; alternatif olarak Terminal'de bir kez:
  `xattr -dr com.apple.quarantine /Applications/Gazli-Sondurme-Hesap.app`
- **Windows:** SmartScreen "Bilinmeyen yayıncı" uyarısında **Ek bilgi → Yine de çalıştır**.

## Çalıştırma (kaynak koddan)

En kolayı: proje klasöründeki **Başlat.command** dosyasına çift tıklayın
(sunucuyu başlatır, tarayıcıyı http://localhost:5173 adresinde açar).

Terminal ile:

```bash
npm install      # bağımlılıklar (ilk sefer)
npm run dev      # http://localhost:5173
npm run electron # masaüstü kabuğunda çalıştır (önce npm run build)
npm test         # 398 test (birim + fonksiyonel)
npm run lint     # ESLint (type-aware)
npm run format   # Prettier ile biçimlendir
npm run test:coverage  # kapsam raporu + eşik kontrolü (coverage/)
npm run build    # tsc + dist/ üretir
npm run preview  # derlenmiş hali sunar

# Masaüstü paketleri (yerel):
npm run dist:dir # hızlı paketleme (kurulum paketi olmadan)
npm run dist:mac # macOS arm64 .dmg (M1+)
npm run dist:win # Windows x64 portable .exe
```

Node.js kalıcı olarak kuruludur (`~/.local/node-v22`, `~/.local/bin` PATH'tadır);
yeni terminallerde ek ayar gerekmez.

## Güncelleme kontrolü

Sayfanın altındaki **Güncelleme kontrol et** düğmesi GitHub Releases API'sinden son sürümü sorgular
(`src/lib/update.ts`); yeni sürüm varsa indirme bağlantılı bildirim gösterir. Çevrimdışıysa
sessizce "kontrol edilemedi" der — otomatik güncelleme yapılmaz, indirme kullanıcıya bırakılır.

## CI / Release

- `.github/workflows/ci.yml` — her push/PR'da `format:check` + `lint` + `build` +
  `test:coverage` (kapsam eşikli: statements/lines ≥ %95, branches ≥ %80, functions ≥ %95).
- `.github/workflows/release.yml` — `v*` etiketi push'unda doğrulama sonrası Windows `.exe` ve
  macOS `.dmg` derlenir, GitHub Release'e eklenir (notlar `CHANGELOG.md`'den).
- Sürüm çıkarma: `npm version patch|minor|major` → `git push --follow-tags`.

## Sayfa açılmıyorsa (sorun giderme)

1. `npm` komutu bulunamıyorsa: Node bu makinede `~/.local/node-v22` altındadır.
   Terminalde `node -v` çalışmıyorsa `~/.zprofile` içindeki PATH satırını kontrol edin
   (`export PATH="$HOME/.local/bin:$PATH"`).
2. `dist/index.html` dosyasına çift tıklamayın – tarayıcıda `file://` ile çalışmaz.
   Derlenmiş hali için `npm run preview`, geliştirme için `npm run dev`, masaüstü için
   `npm run electron` kullanın.
3. Beyaz ekran görürseniz tarayıcı konsolunu (F12) kontrol edin. 3D önizleme WebGL
   gerektirir; WebGL yoksa veya 3D modülü çökerse uygulama artık hata sınırı
   (ErrorBoundary) sayesinde hesaplara devam eder ve bilgi mesajı gösterir.

## Yapı

- `src/lib/calc/` – saf hesap motoru:
  - `halocarbon.ts` – W = (Vnet/S)·C/(100−C)·F, S = k1+k2·T
  - `inert.ts` – m = (Vnet/S)·ln(100/(100−C))·F, S = k1+k2·T (ISO 14520-1 formül 4)
  - `achieved.ts` – kurulu gazla en düşük/en yüksek sıcaklıkta ulaşılan konsantrasyon, maruziyet süresi
  - `design.ts` – standart + tehlike + çalıştırma şekli + malzemeye göre tasarım konsantrasyonu
  - `co2.ts` – yüzey: Σ max(V·q, min)·f_malzeme (Tablo 5.3.3(b)), derin: Tablo 5.4.2.1;
    telafiler ve sıcaklık faktörü toplam miktara uygulanır
  - `corrections.ts` – irtifa F = P(h)/P0 (EN/ISO'da yalnızca basınç farkı %11'i aşınca, ISO 14520-1 §7.8), özgül hacim, inert NOAEL/LOAEL irtifa tablosu
  - `safety.ts` (NOAEL/LOAEL, O₂, CO₂), `engineering.ts` (deşarj süresi, tahliye kapağı,
    hold-time, CO₂ tablo/dönüşüm, A.5.5.2 kaçak debisi + telafi fonksiyonları), `steps.ts`
    (adım adım hesap), `cylinders.ts` (gaz bazlı tüp kapasitesi)
  - `holdTime.ts` – tutma süresi ve izin verilen kaçak (ISO 14520-1:2023 Ek E); `fuels.ts` – yakıta özel ve
    inertleme konsantrasyonları (`src/data/fuels.json`); `fgas.ts` – CO₂ eşdeğeri ve sızıntı kontrol aralığı
  - `version.ts` – sürüm tek kaynağı (`package.json`); `update.ts` – GitHub Releases güncelleme kontrolü
- `src/data/validate.ts` – JSON verisinin çalışma zamanı şema doğrulaması (bozuk veri sessizce
  yanlış hesap üretmez, açık hata verir)
- `src/lib/scene/geometry.ts` – 3D sahnenin **saf** geometri/matematik yardımcıları
  (three/React bağımsız, bağımsız test edilir)
- `src/components/ReportView.tsx` – yazdırma (PDF) raporu: girdiler, hesap adımları,
  sonuç, güvenlik uyarıları, yasal uyarı (ekranda gizli, yazdırmada görünür)
- `src/data/gases.json` – 10 temiz gaz + CO₂; standart bazlı tasarım C matrisleri
  (NFPA 2001 / EN 15004 / ISO 14520 / NFPA 12), MEC/güvenlik faktörü,
  halokarbon/inert özgül hacim sabitleri (k1/k2), dolum yoğunluğu, NOAEL/LOAEL,
  `designVerified`/`designEdition` (kaynak standart bölümüyle)
- `src/data/hazards.json` – standart bazlı tehlike sınıfları + `safetyFactor`
  (NFPA: A-yüzey/A-derin/B/C-elektrik/B-inert; EN/ISO: A-yüzey/A-derin/B/A-yuksek/B-inert —
  EN 2'de C sınıfı elektrik değil yanıcı gazdır, B-inert ile karşılanır)
- `src/data/cylinders.json` – halokarbon tüpler hacim (L), inert tüpler m³;
  halokarbon kapasitesi gaz dolum yoğunluğundan hesaplanır
- `src/lib/scene/layout.ts` – pano odası, tüp odası, çatı, personel ve kamera yerleşimi (saf, testli)
- `src/components/Scene3D.tsx`, `src/components/scene/` – 3D mahal (tehlike sınıfına göre), tüp odası, borulama ve deşarj bulutu
  (temsilidir; hesaba girmez)
- `src/App.tsx` – sayfa düzeni: solda girdiler (`ProjectCard`, `GasCard`, `RoomCard`, `CylinderCard`), sağda sabit
  sonuç (`ResultSummary`) ve sekmeler (3D, hesap ve uyarılar, senaryolar, proje özeti)
- `src/lib/evaluate.ts` – bir girdinin sonucu + tüp adedi + güvenlik özeti; form, senaryo, mahal listesi ve rapor ortak kullanır
- `src/lib/plan.ts`, `src/lib/dxf.ts`, `src/components/PlanDrawing.tsx` – ölçülü 2D plan ve DXF; yerleşim 3D ile ortaktır
- `src/components/GasComparison.tsx` – seçili mahal için bütün gazlar
- `src/lib/banks.ts` – yön vanalı ortak tüp grubu, yedek ve proje tüp toplamı
- `src/store/projectFile.ts` – proje dosyası (.json) biçimi ve doğrulaması; `useStore.ts` – form, mahaller, geri alma
- `electron/` – masaüstü kabuğu (`main.cjs`, `preload.cjs`); `electron-builder.yml` – paketleme;
  `build/` – uygulama ikonları (png/icns/ico)

## Kaynak standartlar ve telif

Değerler satın alınmış standart baskılarına göre doğrulanmıştır (NFPA 2001:2025, NFPA 12:2022,
ISO 14520 serisi, EN 15004-1, -5, -7, -8, -9 ve -10). EN 15004-2, -4, -6 ve -11 elde olmadığından bu gazların EN
değerleri ISO karşılığından alınır ve uygulamada DOĞRULANMADI işaretlenir. **Telifli standart PDF'leri bu depoda yer almaz**;
referans dosyalar yalnızca yerel çalışma ortamında tutulur.

## Lisans

[MIT](LICENSE) © 2026 SLedgehammer-dev12

## Sıradaki faz

- Temiz gazlar için EN ISO 21805 vent hesabı
- Nozul kapsama/yükseklik doğrulaması (`nozzles.json` gerçek üretici verisiyle)
- Proje arşivi ve kullanıcı rolleri
- Developer ID imzası + notarization ve otomatik güncelleme (electron-updater) — Apple Developer Program üyeliği gerektirir

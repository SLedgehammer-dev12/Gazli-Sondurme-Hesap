# Changelog / Sürüm Geçmişi

All notable changes to this project will be documented in this file.
This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.1] - 2026-09-23 (macOS paket imzası düzeltmesi)

### 🐛 Düzeltilenler (Fixed)

- **macOS "hasar görmüş" hatası giderildi:** DMG içindeki uygulama artık ad-hoc olarak imzalanıyor
  (`identity: '-'`); tarayıcıyla indirilen paket Gatekeeper tarafından "hasarlı" sayılmaz ve
  **Sistem Ayarları → Gizlilik ve Güvenlik → Yine de Aç** ile çalıştırılabilir.
  (İmzasız eski paket `Codesign Error: code has no resources but signature indicates they must be present`
  hatası nedeniyle hiç açılmıyordu.)

### 📄 Notlar (Notes)

- Notarization (Apple onayı) için ücretli Apple Developer ID sertifikası gerekir; bu sürümde yoktur.

## [1.0.0] - 2026-09-22 (İlk kararlı sürüm — gazlı söndürme ön hesap aracı)

### 🎉 Eklenen Özellikler (Added)

- **Çok standartlı hesap motoru:** NFPA 2001 / EN 15004 / ISO 14520 (temiz gaz) ve NFPA 12 / ISO 6183 (CO₂)
  toplam taşkın (total flooding) ön hesabı; 11 ajan (HFC-227ea, FK-5-1-12, IG-541, IG-55, CO₂ vb.).
- **Standart doğrulanmış veri:** `designVerified: true` ile tasarım konsantrasyonları, MEC, NOAEL/LOAEL,
  dolum yoğunluğu ve özgül hacim sabitleri (k1/k2) ilgili standart bölümlerine bağlı.
- **Faz 1 hesap düzeltmeleri (standart maddeleriyle):**
  - İrtifa düzeltmesi `F = P(h)/P0` (ISO 14520-1 §7.8); inert gazlarda `ln(100/(100−C))` (ISO 14520-1 formül 4);
  - CO₂'de irtifa düzeltmesi yok; tehlike-duyarlı deşarj süresi (inert A/C 120 s, CO₂ yüzey 60 s / derin 420 s);
  - Güvenlik faktörü EN/ISO A sınıfı 1.3, NFPA C-elektrik 1.35.
- **CO₂ açıklık/ventilasyon telafisi (NFPA 12 §5.3.5.1/.2):** kapatılamayan açıklıklar için 1 dakikalık
  öngörülen kayıp (A.5.5.2 denklemi: `R = 60·C·ρ·A·√(2g(ρ₁−ρ₂)h/ρ₁)`) ve kapatılamayan havalandırma için
  deşarj süresince taşınan hacim ÷ hacim faktörü (C>%34'te malzeme dönüşüm faktörü); telafi temel miktarı
  aşarsa §5.2.1.2 yerel uygulama uyarısı.
- **3D önizleme:** React Three Fiber ile şematik mahal, nozul/tüp yerleşimi, kesit düzlemi ve deşarj animasyonu.
- **Yazdırma raporu (PDF):** girdiler, sayısal hesap adımları, sonuç, güvenlik uyarıları ve yasal uyarı.
- **Uygulama içi güncelleme kontrolü:** header'da sürüm rozeti; GitHub Releases API ile yeni sürüm bildirimi
  (çevrimdışıysa sessiz).
- **Masaüstü uygulamaları (Electron 44):** Windows x64 portable `.exe` ve Apple Silicon (M1+) `.dmg`.

### 🛠️ Altyapı ve Kalite (Infra)

- **271 birim + fonksiyonel test** (Vitest + Testing Library); kapsam eşikleri: statements/lines ≥ %95,
  branches ≥ %80, functions ≥ %95 (CI'da zorunlu).
- **CI:** `format:check → lint → build → test:coverage` (ESLint type-aware, Prettier, TS strict).
- **Release otomasyonu:** `v*` etiketi → Windows `.exe` + macOS `.dmg` otomatik derlenir ve GitHub Release'e eklenir.
- **Veri doğrulama:** `src/data/validate.ts` ile JSON şema kontrolü (bozuk veri sessizce yanlış hesap üretmez).
- **Hata sınırları:** 3D modülü veya uygulama çökerse hesaplar çalışmaya devam eder (ErrorBoundary).

### 📄 Notlar (Notes)

- Konsantrasyon değerleri satın alınmış standart baskılarından doğrulanmıştır; yine de gerçek projelendirmede
  güncel standart + üretici onaylı akış yazılımı + door-fan testi + yetkili mühendis onayı zorunludur.
- Telifli standart PDF'leri (NFPA/ISO/EN) bu depoda **yer almaz**.

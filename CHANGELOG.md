# Changelog / Sürüm Geçmişi

All notable changes to this project will be documented in this file.
This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.4.0] - 2026-12-25 (ortak tüp grubu, L biçimli mahal, inert gaz tahliyesi)

Gaz miktarı formülleri ve standart değerleri değişmedi.

### Yeni

- Yön vanalı ortak tüp grubu: "Proje özeti"nde mahaller A-D gruplarına atanır. Tüp sayısı en çok tüp isteyen mahale
  göredir (NFPA 2001 §5.1.1.1, NFPA 12 §4.6.1, ISO 14520-1 §6.2.1.1). Grubun tamamı küçük mahale boşalırsa oluşacak
  konsantrasyon ve güvenlik durumu gösterilir.
- Yedek tüp: ana miktarın bir veya iki katı toplama eklenir.
- L biçimli mahal: eksik köşe hacimden, korunan boşluklardan ve 3D yerleşimden çıkarılır.
- İnert gazlarda basınç tahliye alanı: mahalin dayanımı ve en yüksek debi girilirse hesaplanır. Ön hesaptır.
  Halokarbonlarda alan şematik kalır; iki yönlü kapak gereken gazlar belirtilir.
- Ölçülü 2D plan: ekranda ayrı sekmede ve raporda. Nozul, boru ve tüp yerleri şematiktir.
- Plan AutoCAD dosyası (DXF, metre) olarak indirilir; duvar, boru, tüp, nozul ve ölçüler ayrı katmandadır.
- Gaz karşılaştırma: seçili mahal için standardın bütün gazları gaz miktarı, tüp, güvenlik ve CO₂ eşdeğeriyle yan yana.
- 3D'de duvar, tavan, çatı ve yükseltilmiş döşeme için saydamlık ayarı. Korunan döşeme altındaki borular ilk açılışta da
  görünür.
- Ortak gruptaki mahalin 3D tüp odasında grubun bütün tüpleri çizilir.
- Excel tablosuna tahliye alanı, eksik köşe ve tüp grubu sütunları eklendi.

### Düzeltmeler

- CO₂ alanlarındaki eski değer başka gazın, korunan yükseklik de CO₂'nin hesabını artık engellemez; bu alanlar ilgisiz
  gazın raporunda da yazılmaz.
- Formda geçersiz giriş varken proje özeti ve Excel tablosu o mahalin eski sonucunu göstermez.
- Rapordaki tüp tablosu, seçili tüpte girilen gerçek dolumu kullanır.
- Hesap adımlarında sınıf kodu yerine sınıfın adı yazılır.

Proje dosyası biçimi 2 oldu: eski dosyalar açılır, yeni dosyalar eski sürümde açılmaz.

## [1.3.0] - 2026-12-25 (tehlike sınıfları, tutma süresi ve mevzuat bilgisi)

**Bu sürüm bazı hesap sonuçlarını değiştirir.** Eski projeler yeniden açıldığında aşağıdaki durumlar kontrol edilmelidir.

### Sonucu değiştiren düzeltmeler

- EN 15004 ve ISO 14520: rakım nedeniyle gaz miktarı artık yalnızca basınç farkı %11'i aşınca (yaklaşık 1000 m)
  düzeltilir (ISO 14520-1 §7.8, EN 15004-1 §7.7). Önceki sürümler daha alçakta da gazı azaltıyordu.
- NFPA 2001 C sınıfı: 480 V üstünde enerjili kalan ekipman işaretlenirse tablo değeri kullanılmaz, tehlike analiziyle
  belirlenen değer istenir (§7.2.2.4.2).

- EN 15004 inert gaz değerleri EN 15004-7, -8 ve -9 (2017) ile güncellendi. Önceden ISO karşılığı kullanılıyordu:
  IG-100 B 43,7 → 47,6 ve yüksek risk A 41,5 → 45,2; IG-01 B 50,8 → 51,7 ve yüksek risk A 48,3 → 49,2;
  IG-55 B 47,5 → 47,6 ve yüksek risk A 45,1 → 45,2.
- EN 15004 altında FK-5-1-12, HFC-125, HFC-23 ve Halocarbon Blend 55 değerleri ISO karşılığından geldiği için artık
  doğrulanmadı olarak işaretlenir. Sayılar değişmedi.
- NFPA 2001 değerleri 2025 baskısıyla karşılaştırıldı, tasarım değerleri değişmedi. Madde numaraları güncellendi.

### Tehlike sınıfları

- B sınıfında yakıt seçilir; metanol, etanol gibi heptandan fazla gaz isteyen yakıtlarda yüksek değer kullanılır.
- Yanıcı gaz veya patlama riski için inertleme sınıfı eklendi (NFPA 2001, EN 15004, ISO 14520).
- EN ve ISO yüksek risk A sınıfının koşulları açıklandı. Standardın kendi tablosundan gelmeyen değerler doğrulanmadı
  olarak işaretlenir.

### Yeni hesaplar

- Tutma süresi ve izin verilen kaçak alanı (ISO 14520-1:2023 Ek E).
- CO₂ için basınç tahliye alanı (NFPA 12 §5.6.2.2).
- Gazların küresel ısınma etkisi ve sızıntı kontrol aralığı.
- Projedeki bütün mahaller Excel'de açılan tablo (.csv) olarak indirilir.

## [1.2.0] - 2026-12-25 (kullanım kolaylığı, proje dosyası ve birden çok mahal)

Hesap formülleri ve standart değerleri değişmedi.

### Sayfa düzeni

- Girdiler solda, sonuç ve 3D sağda; ölçü değişirken sonuç ekranda kalır. Dar ekranda gaz miktarı, tüp adedi ve
  güvenlik durumu alttaki şeritte görünür.
- İnsan güvenliği sonucu renk, simge ve yazıyla sonucun başındadır. "Mahalde insan bulunur mu?" sorusu Mahal
  bölümünün başına alındı.
- Tüp tipi doğrudan adet tablosundan seçilir. 3D ayarları (duvar kalınlığı dahil) "Görünüm ayarları" altındadır.

### Güvenli kullanım

- Sıfırlama, senaryo ve mahal silme, senaryo yükleme ve dosya açma geri alınabilir.
- Altı senaryo sınırında eski kayıt artık sessizce silinmez; yer açılması istenir.
- Hatalı değer ilgili alanın altında gösterilir, sonuç bölümünden o alana gidilir. Alışılmadık ölçüde uyarı verilir.
- Tarayıcının yazdırma komutu (Ctrl+P / Cmd+P) boş sayfa yerine raporu verir.
- Sonuç, uyarı ve raporda ondalık virgül kullanılır.

### Proje

- Bir projede 30'a kadar mahal; "Proje özeti"nde mahallerin sonuçları ve toplam tüp dökümü.
- Proje dosyaya kaydedilir ve açılır (.json). Dosya içeriği açılırken doğrulanır, düzeltmeler bildirilir.
- Rapora proje bilgisi, senaryo karşılaştırması ve bütün mahaller eklendi.
- Senaryolar yan yana tabloda, formdaki güncel girişle birlikte karşılaştırılır.

## [1.1.0] - 2026-12-25 (standart düzeltmeleri, insan güvenliği kontrolü ve 3D mahaller)

### ⚠️ Hesap sonuçlarını değiştiren düzeltmeler

- **Ondalık virgül:** "3,5" artık 3,5 olarak okunur (önceden 3). "1.000" gibi belirsiz veya okunamayan girişte
  sonuç gösterilmez, alan hata verir.
- **NFPA 2001 konsantrasyonları:** EN/ISO kopyası yerine NFPA 2001:2022 değerleri. A sınıfında otomatik / yalnız elle
  çalıştırma seçimi eklendi. Tabloda bulunmayan değerler DOĞRULANMADI olarak işaretlenir.
- **CO₂ derin yangın:** NFPA 12 Tablo 5.4.2.1 (kuru elektrik, arşiv/kanal, toz toplayıcı); açıklık kaybı en az 20 dakika
  için hesaplanır.
- **CO₂ yüzey yangını:** Tablo 5.3.2.2 malzeme seçimi; bağlantılı hacimler ayrı faktörle toplanır; asgari miktar
  dönüşüm faktöründen önce uygulanır.
- **CO₂ soğuk ortam:** −18 °C altında artış °F başına %1 (önceden °C başına %1).
- **A sınıfı derin/köz yangını:** otomatik değer kaldırıldı; test veya üretici C değeri gerekir.
- **Net hacim ≤ 0**, negatif boşluk yüksekliği ve mahalden yüksek açıklık kotu hata verir (önceden 0 kg ve "ok").

- **İnsan güvenliği kontrolü:** tasarım değeri yerine, yukarı yuvarlanan tüp sayısındaki gerçek gazın en yüksek
  sıcaklıkta ulaştığı konsantrasyon NOAEL/LOAEL ile karşılaştırılır (ISO 14520-1 §3.6.2, NFPA 2001 §7.3.1.2).
  "En yüksek sıcaklık" ve halokarbon için "Tüp başına dolum" girdileri eklendi. HFC-125 ve HFC-227ea için NFPA 2001
  maruziyet süresi gösterilir. Eski kayıtlarda en yüksek sıcaklık için 40 °C varsayılır ve bildirilir.

### 3D görünüm

- Mahal, endüstriyel pano odası olarak çizilir: elektrik panoları, kablo tavaları, aydınlatma, kapı, uyarı donanımı.
  Kameraya bakan duvar ve tavan gizlenir; "Duvar ve tavanı kapat" ile dış görünüm açılır.
- Tüpler pano odasına bitişik, kapılı ayrı bir tüp odasında gerçekçi ölçülerle, duvara paralel ve ortak kolektöre bağlı dizilir; CO₂ düşük basınç tankı ayrı çizilir.
- Deşarjda nozullardan çıkan gaz bulutu görünür. Genel, İçeriden, Üstten ve Tüp odası görünümleri eklendi.
- Trapez sac beşik çatı eklendi; maket görünümünde yalnız bir ucu çizilir, "Çatı" ile kapatılır.
- Personel eklendi. İnsanlı mahalde deşarj komutunda önce personel çıkar, gaz sonra boşalır (süreler şematiktir).
- 3D mahal, seçilen tehlike sınıfına göre değişir: elektrik pano odası, veri merkezi, malzeme deposu, kâğıt arşivi,
  yanıcı sıvı deposu, toz toplama odası. "Mahal tipi" ile elle de seçilir; hesaba girmez.
- Yükseltilmiş döşeme ve asma tavan alanları formda sürekli açık; asma tavan ızgarası 3D'de görünür.
- Kamera mahal ölçüsüne uyar; sahne hareketsizken ekran kartı çalışmaz. Korunmayan boşluğa boru çizilmez.

### Diğer

- Web sürümünde erbaseng.com oturum ve yetki kontrolü eklendi; yerel ve masaüstü kullanımda devreye girmez.
- ISO 6183 seçeneği kaldırıldı (NFPA 12 hesabını kullanıyordu). Eski kayıtlar bildirimle NFPA 12 olarak açılır.
- "MEC×faktörü uygula" düğmesi kaldırıldı (tablo değerinin altına inebiliyordu).
- Eski kayıtlarda bilinmeyen gaz sessizce değiştirilmez, bildirilir.
- Standart PDF'lerinden elle girilmiş bağımsız referans testleri (`tests/golden.test.ts`).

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

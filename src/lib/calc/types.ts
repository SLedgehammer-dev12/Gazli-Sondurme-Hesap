// Ortak tipler – NFPA 2001 / EN 15004 / ISO 14520 / NFPA 12 / ISO 6183 hesap motoru
// Ajan tasarım konsantrasyonları, NOAEL/LOAEL, dolum yoğunluğu ve özgül hacim
// sabitleri (k1/k2) ilgili standart bölümlerinden alınır; designVerified alanı
// doğrulama durumunu taşır. Yine de gerçek projede onaylı üretici yazılımıyla
// doğrulanmalıdır.

export type StandardId = 'NFPA2001' | 'EN15004' | 'ISO14520' | 'NFPA12' | 'ISO6183';
/** Tehlike sınıfı kimliği standarda göre değişir (örn. NFPA'da C-elektrik, EN/ISO'da yok). */
export type HazardClass = string;

export interface HazardDef {
  id: string;
  standard: StandardId;
  label: string;
  desc: string;
  /** Test/tasarım yöntemi referansı (örn. cup-burner, Ek C, §7.6.1.3) */
  method: string;
  /** MEC'e uygulanan güvenlik faktörü (A:1.2, B:1.3 …) */
  safetyFactor: number;
}

/** Nozul modeli – kapsama alanı/yükseklik değerleri üretici listesinden gelir. */
export interface NozzleDef {
  id: string;
  label: string;
  pattern: '360' | '180';
  maxAreaM2: number;
  maxHeightM: number;
  maxSpacingM: number;
  radiusM: number;
  verified: boolean;
  source: string;
}
export type GasCategory = 'halocarbon' | 'inert' | 'co2';

export interface HalocarbonProps {
  k1: number; // S = k1 + k2*T  (S: m3/kg, T: °C)
  k2: number;
  noael: number; // % hacim
  loael: number; // % hacim
}

/** İnert (sıvılaşmayan) gaz özgül hacmi: S = k1 + k2·T (m³/kg). */
export interface InertProps {
  k1: number;
  k2: number;
}

export interface GasDef {
  id: string;
  name: string;
  category: GasCategory;
  formula: string;
  molarMass: number; // g/mol
  enPart: string; // örn. EN 15004-5
  isoPart?: string; // örn. ISO 14520-5 (bilinmiyorsa boş bırakılır)
  /** Bu gazın toplam taşkın hesabında tabi olduğu standartlar */
  standards: StandardId[];
  halocarbon?: HalocarbonProps;
  /** İnert gaz için insan maruziyet limitleri (deniz seviyesi; irtifada ISO 14520-1 Tablo 3 kullanılır) */
  inert?: { noael: number; loael: number };
  /** İnert gaz özgül hacim sabitleri (S = k1 + k2·T) */
  inertVolume?: InertProps;
  /** Halokarbon tank dolum yoğunluğu (kg/L) – tüp kapasitesi bundan hesaplanır */
  fillDensityKgPerL?: number;
  /** designC değerleri satın alınmış standart + üretici verisiyle doğrulandı mı? */
  designVerified?: boolean;
  /** Doğrulandığı baskı (örn. "NFPA 2001-2022", "EN 15004-5:2020") */
  designEdition?: string;
  /** designC[%] – standart × o standardın tehlike sınıfı matrisi (NFPA A sınıfı: otomatik algılama) */
  designC: Partial<Record<StandardId, Record<string, number>>>;
  /** NFPA 2001 §7.2.2.1.2: yalnız elle çalıştırılan sistemde tasarım C (%). */
  designCManualActuation?: Record<string, number>;
  /** Standartta tablo değeri bulunmayan (üretici/listeleme verisi gereken) hücreler. */
  unverifiedDesign?: Partial<Record<StandardId, string[]>>;
  /** mec[%] – EN/ISO minimum söndürme konsantrasyonu (A yüzey, B) */
  mec: Record<string, number>;
  /** EN 15004 bölümü ISO'dan farklı değer veriyorsa mec yerine kullanılır. */
  mecEn?: Record<string, number>;
  /** mecNfpa[%] – NFPA 2001 MEC (A yüzey: Tablo A.7.2.2.3(b), B: heptan, Tablo A.7.2.2.2.1) */
  mecNfpa?: Record<string, number>;
  source: string;
  sourceNfpa?: string;
  sourceEn?: string;
  /** 100 yıllık küresel ısınma değeri – NFPA 2001:2025 Tablo A.4.6 (FK-5-1-12'de "<1" yerine 1). */
  gwp: number;
  /** Ozon tüketme değeri – aynı tablo; yoksa 0. */
  odp?: number;
}

export interface RoomInput {
  L: number; // m
  W: number; // m
  H: number; // m (ana mahal yüksekliği)
  deductM3: number; // geçirimsiz hacim m3
  altitudeM: number; // m
  tempC: number; // tasarım sıcaklığı °C
  occupied: boolean;
  /** Duvar kalınlığı (m) – yalnızca 3D görsel, hesaba girmez. */
  wallT?: number;
  /** Mahal sızdırmazlık seviyesi (hold-time değerlendirmesi). */
  sealing?: SealingLevel;
  /** Hedef tutma süresi (dk) – standart minimum 10 dk. */
  holdTimeMin?: number;
  /** L biçimli mahalde dikdörtgenden (L×W) çıkarılan köşe: boy (L yönünde) ve en (W yönünde), m. */
  notch?: Notch;
  /** Yükseltilmiş döşeme boşluğu (taban oda ile aynı). protected ise aynı sistem korur. */
  floorVoid?: VoidSpace;
  /** Asma tavan boşluğu (taban oda ile aynı). protected ise aynı sistem korur. */
  ceilingVoid?: VoidSpace;
}

/** L biçimli mahalin eksik köşesi. */
export interface Notch {
  l: number;
  w: number;
}

/** Ara katman boşluğu: yükseklik (m) + aynı sistemle korunuyor mu? */
export interface VoidSpace {
  heightM: number;
  protected: boolean;
}

/** Mahal sızdırmazlık seviyesi (door-fan / hold-time değerlendirmesi için). */
export type SealingLevel = 'iyi' | 'orta' | 'zayif';

export interface CalcInput extends RoomInput {
  /** Mahalin görebileceği en yüksek sıcaklık (°C); insan güvenliği kontrolü bu değerde yapılır. `tempC` en düşüğüdür. */
  maxTempC?: number;
  /** Seçili tüp tipi (yoksa kategorinin ilk tipi). */
  cylinderId?: string;
  /** Halokarbon tüp başına gerçek dolum (kg); yoksa tüp tam dolu sayılır. */
  fillKg?: number;
  gasId: string;
  standard: StandardId;
  hazard: HazardClass;
  customC?: number; // manuel override (%)
  /** NFPA 2001 §7.2.2.1.2 – otomatik algılamalı mı, yalnız elle mi (varsayılan: auto). */
  actuation?: 'auto' | 'manual';
  /** B ve inertleme sınıfında yakıt (fuels.json); B'de yoksa heptan, 'diger' = tabloda yok. */
  fuel?: string;
  /** NFPA 2001 §7.2.2.4.2 – 480 V üstünde olup boşalma sonrasında da enerjili kalan ekipman var. */
  energizedAbove480V?: boolean;
  /** Kapı fanı testinde ölçülen eşdeğer kaçak alanı E_A (cm², 10 Pa). */
  leakAreaCm2?: number;
  /** Kapı fanı testindeki akış üssü n (0.5–1). */
  leakExponent?: number;
  /** Korunan en yüksek noktanın mahal tabanından yüksekliği (m). */
  protectedHeightM?: number;
  /** Tutma süresince havayı karıştıran cihaz çalışıyor mu? Yoksa bilinmiyor. */
  airMixing?: 'evet' | 'hayir';
  /** Mahalin dayanabileceği basınç (Pa) – CO₂ ve inert gazda tahliye alanı. */
  enclosurePa?: number;
  /** İnert gazda en yüksek anlık debi: kurulu gazın saniyede boşalan yüzdesi (üretici akış hesabından). */
  peakFlowPct?: number;
  /** NFPA 12 Tablo 5.3.2.2 malzemesi (yalnız CO₂ yüzey yangını); yoksa %34. */
  co2Material?: string;
  /** NFPA 12 §5.3.5.1 – kapatılamayan açıklık alanı (m², akış katsayısı dahil). */
  openingAreaM2?: number;
  /** Açıklığın tabandan yüksekliği (m); statik yükseklik h = H − bu değer. */
  openingHeightM?: number;
  /** NFPA 12 §5.3.5.2 – kapatılamayan havalandırma debisi (m³/dk). */
  ventAirflowM3Min?: number;
}

/** CO₂ hesabında ayrı değerlendirilen hacim ve tablo miktarı (dönüşüm/sıcaklık hariç). */
export interface Co2VolumeShare {
  label: string;
  volumeM3: number;
  q: number;
  minKg: number;
  kg: number;
}

/** Kurulu gazın en düşük ve en yüksek sıcaklıkta oluşturduğu konsantrasyon. */
export interface AchievedConcentration {
  /** Tüp verilmediyse null (tam gerekli miktar) */
  cylinders: number | null;
  /** Kurulu miktar: halokarbon kg, inert m³ */
  installed: number;
  maxTempC: number;
  atMinTemp: number;
  atMaxTemp: number;
}

/** Tutma süresi tahmini – ISO 14520-1:2023 Ek E. */
export interface HoldTimeResult {
  /** Ölçülen kaçakla süre (dk); kaçak girilmediyse null. */
  minutes: number | null;
  /** Hedef süre için izin verilen en büyük eşdeğer kaçak alanı (cm²). */
  maxLeakAreaCm2: number;
  targetMin: number;
  /** Süreyi belirleyen model */
  model: 'arayuz' | 'karisim';
  /** Süre sonunda korunan yükseklikte kalması gereken konsantrasyon (%) */
  minC: number;
}

export interface CalcResult {
  /** Korunan yükseklik girilmediyse veya gaz CO₂ ise yok. */
  holdTime?: HoldTimeResult;
  /** Tahliye alanının dayanağı: NFPA 12 §5.6.2.2, inert gazda en yüksek debi veya şematik hız. */
  ventBasis?: 'nfpa12' | 'debi' | 'sematik';
  /** `debi` dayanağında en yüksek kütle debisi (kg/s). */
  peakFlowKgS?: number;
  /** CO₂'de yok (tasarım değeri zaten ölümcül). */
  achieved?: AchievedConcentration;
  vNet: number;
  /** Hacim dökümü: ana mahal + korumalı boşluklar (m³) */
  vBreakdown: { room: number; floor: number; ceil: number };
  S: number | null; // halokarbon/inert özgül hacmi m3/kg (tasarım sıcaklığında)
  designC: number;
  /** Tablo önerisi ile girilen C farkı (min C uyarısı için) */
  belowMinimumC: boolean;
  /** İrtifa düzeltme katsayısı F = P(h)/P0 (≤ 1; yüksekte daha az gaz). */
  altitudeFactor: number;
  agentKg: number | null; // halokarbon VE inert (kütle)
  agentM3: number | null; // inert (20°C, 1.013 bar'da referans gaz hacmi)
  o2After: number | null; // inert: en yüksek C'de, CO₂: tasarım C'de kalan O2 %
  safety: SafetyStatus;
  formula: string;
  /** Deşarj süresi (s): halokarbon 10, inert 60/120, CO₂ 60/420. */
  dischargeTimeS?: number;
  /** Tahmini tahliye kapağı alanı (m²) – şematik. */
  ventAreaM2?: number;
  /** Tasarım değeri standarttan doğrulandı mı? (manuel C'de false) */
  designVerified?: boolean;
  /** CO₂ hacim payları – yüzey: Tablo 5.3.3(b), derin: Tablo 5.4.2.1. */
  co2Volumes?: Co2VolumeShare[];
  /** CO₂ sıcaklık faktörü – NFPA 12 §5.3.5.3/.4, toplam miktara uygulanır. */
  temperatureFactor?: number;
  /** Açıklıktan kaçak debisi (kg/dk) – A.5.5.2. */
  openingLossKgPerMin?: number;
  /** Derin yangında hesaba giren tutma süresi (dk). */
  holdTimeUsedMin?: number;
  /** Derin yangında ilk 2 dakikada gereken miktar (kg) – §5.5.2.3. */
  firstTwoMinKg?: number;
  /** CO₂ malzeme dönüşüm faktörü (C>%34 için >1) – NFPA 12 §5.3.4. */
  materialConversionFactor?: number;
  /** CO₂ temel miktarı (telafi hariç, kg) – NFPA 12 §5.3.3. */
  baseAgentKg?: number;
  /** Kapatılamayan açıklık telafisi (kg) – NFPA 12 §5.3.5.1 / A.5.5.2. */
  openingCompKg?: number;
  /** Kapatılamayan havalandırma telafisi (kg) – NFPA 12 §5.3.5.2. */
  ventCompKg?: number;
  /** Toplam telafi (kg) – temel miktara eklenir. */
  compensationKg?: number;
}

export type SafetyLevel = 'ok' | 'uyari' | 'risk';
export interface SafetyStatus {
  level: SafetyLevel;
  messages: string[];
}

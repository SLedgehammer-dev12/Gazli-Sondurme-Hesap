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
  /** designC[%] – standart × o standardın tehlike sınıfı matrisi (ÖRNEK değerler) */
  designC: Partial<Record<StandardId, Record<string, number>>>;
  /** mec[%] – minimum söndürme konsantrasyonu (bilgi amaçlı, ÖRNEK) */
  mec: Record<string, number>;
  source: string;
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
  /** Yükseltilmiş döşeme boşluğu (taban oda ile aynı). protected ise aynı sistem korur. */
  floorVoid?: VoidSpace;
  /** Asma tavan boşluğu (taban oda ile aynı). protected ise aynı sistem korur. */
  ceilingVoid?: VoidSpace;
}

/** Ara katman boşluğu: yükseklik (m) + aynı sistemle korunuyor mu? */
export interface VoidSpace {
  heightM: number;
  protected: boolean;
}

/** Mahal sızdırmazlık seviyesi (door-fan / hold-time değerlendirmesi için). */
export type SealingLevel = 'iyi' | 'orta' | 'zayif';

export interface CalcInput extends RoomInput {
  gasId: string;
  standard: StandardId;
  hazard: HazardClass;
  customC?: number; // manuel override (%)
  /** NFPA 12 §5.3.5.1 – kapatılamayan açıklık alanı (m², akış katsayısı dahil). */
  openingAreaM2?: number;
  /** Açıklığın tabandan yüksekliği (m); statik yükseklik h = H − bu değer. */
  openingHeightM?: number;
  /** NFPA 12 §5.3.5.2 – kapatılamayan havalandırma debisi (m³/dk). */
  ventAirflowM3Min?: number;
}

export interface CalcResult {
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
  o2After: number | null; // inert/CO₂ sonrası O2 %
  safety: SafetyStatus;
  formula: string;
  /** Deşarj süresi (s): halokarbon 10, inert 60/120, CO₂ 60/420. */
  dischargeTimeS?: number;
  /** Tahmini tahliye kapağı alanı (m²) – şematik. */
  ventAreaM2?: number;
  /** CO₂ flooding factor (kg/m³) – NFPA 12 Tablo 5.3.3(b), yalnızca CO₂ için. */
  floodingFactorKgM3?: number;
  /** CO₂ malzeme dönüşüm faktörü (C>%34 için >1) – NFPA 12 §5.3.4. */
  materialConversionFactor?: number;
  /** CO₂ tablo minimum miktarı (kg) – NFPA 12 Tablo 5.3.3(b) kolon C. */
  minQuantityKg?: number;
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

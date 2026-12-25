import type { GasCategory, HazardClass, SealingLevel } from './types';

/**
 * Mühendislik yardımcıları (şematik – üretici akış yazılımı / EN ISO 21805 yerine geçmez).
 */

/**
 * Deşarj süresi sınırları:
 * - Halokarbon: ≤ 10 s (NFPA 2001 §7.5.1.1 / ISO 14520-1 §7.10.1.1)
 * - İnert: ≤ 60 s Class B, ≤ 120 s Class A yüzey ve Class C
 *   (NFPA 2001 §7.5.1.2 / ISO 14520-1 §7.10.1.2)
 * - CO₂: yüzey yangında tasarım konsantrasyonu ≤ 1 dk; derin yangında ≤ 7 dk
 *   (NFPA 12 §5.5.2.1 / §5.5.2.3)
 */
export const DISCHARGE_TIME_HALOCARBON_S = 10;
export const DISCHARGE_TIME_INERT_B_S = 60;
export const DISCHARGE_TIME_INERT_A_S = 120;
export const DISCHARGE_TIME_CO2_SURFACE_S = 60;
export const DISCHARGE_TIME_CO2_DEEP_S = 420;
/** Tahliye kapağı için izin verilen temsili hava hızı (m/s). */
export const VENT_MAX_VELOCITY_MS = 5;

/** CO₂ derin yangın sınıfı mı? (NFPA 12 §5.4) */
export function isCo2Deep(hazard: HazardClass): boolean {
  return hazard === 'Deep' || hazard.startsWith('Deep-');
}

/** Asgari tutma süresi (dk): CO₂ derin yangında 20 (NFPA 12 §5.4.1.1), diğerlerinde 10. */
export function minHoldTimeMin(hazard: HazardClass): number {
  return isCo2Deep(hazard) ? 20 : 10;
}

export function dischargeTimeS(category: GasCategory, hazard: HazardClass): number {
  if (category === 'halocarbon') return DISCHARGE_TIME_HALOCARBON_S;
  if (category === 'co2') return isCo2Deep(hazard) ? DISCHARGE_TIME_CO2_DEEP_S : DISCHARGE_TIME_CO2_SURFACE_S;
  return hazard === 'B' || hazard === 'B-inert' ? DISCHARGE_TIME_INERT_B_S : DISCHARGE_TIME_INERT_A_S;
}

/**
 * NFPA 12:2022 Tablo 5.3.3(b) – hacme göre CO₂ flooding factor ve tablo minimum miktarı.
 * Bu, normatif yöntemdir; Annex D'deki teorik free-efflux eğrisi bilgi amaçlıdır.
 */
interface Co2Row {
  maxVolumeM3: number;
  volumeFactorM3PerKg: number; // (B) m³/kg CO₂
  floodingFactorKgM3: number; // (C) kg CO₂/m³
  minQuantityKg: number; // (C) hesaplanan miktar (en az)
}
export const CO2_FLOODING_TABLE: readonly Co2Row[] = [
  { maxVolumeM3: 3.96, volumeFactorM3PerKg: 0.86, floodingFactorKgM3: 1.15, minQuantityKg: 0 },
  { maxVolumeM3: 14.15, volumeFactorM3PerKg: 0.93, floodingFactorKgM3: 1.07, minQuantityKg: 4.5 },
  { maxVolumeM3: 45.28, volumeFactorM3PerKg: 0.99, floodingFactorKgM3: 1.01, minQuantityKg: 15.1 },
  { maxVolumeM3: 127.35, volumeFactorM3PerKg: 1.11, floodingFactorKgM3: 0.9, minQuantityKg: 45.4 },
  { maxVolumeM3: 1415.0, volumeFactorM3PerKg: 1.25, floodingFactorKgM3: 0.8, minQuantityKg: 113.5 },
  { maxVolumeM3: Infinity, volumeFactorM3PerKg: 1.37, floodingFactorKgM3: 0.74, minQuantityKg: 1135.0 },
];

/**
 * NFPA 12:2022 Tablo 5.4.2.1 – derin yangın için tehlikeye özgü faktör (kg/m³) ve asgari miktar.
 * Kuru elektrik: < 56.6 m³ → 1.60; üstü → 1.33 (en az 91 kg).
 */
export function co2DeepFactor(hazard: HazardClass, vNet: number): { factorKgM3: number; minKg: number } {
  switch (hazard) {
    case 'Deep':
      return vNet < 56.6 ? { factorKgM3: 1.6, minKg: 0 } : { factorKgM3: 1.33, minKg: 91 };
    case 'Deep-arsiv':
      return { factorKgM3: 2.0, minKg: 0 };
    case 'Deep-toz':
      return { factorKgM3: 2.66, minKg: 0 };
    default:
      throw new Error(`Bilinmeyen derin yangın sınıfı: ${hazard}`);
  }
}

function co2Row(vNet: number): Co2Row {
  const v = Math.max(0, vNet);
  return CO2_FLOODING_TABLE.find((r) => v <= r.maxVolumeM3) ?? CO2_FLOODING_TABLE[CO2_FLOODING_TABLE.length - 1];
}

/** Hacme göre CO₂ flooding factor (kg/m³) – NFPA 12 Tablo 5.3.3(b). */
export function co2FloodingFactorForVolume(vNet: number): number {
  return co2Row(vNet).floodingFactorKgM3;
}

/** Hacme göre CO₂ tablo minimum miktarı (kg) – NFPA 12 Tablo 5.3.3(b). */
export function co2MinimumQuantityKg(vNet: number): number {
  return co2Row(vNet).minQuantityKg;
}

/** Hacme göre CO₂ hacim faktörü (m³/kg) – NFPA 12 Tablo 5.3.3(b) kolon B. */
export function co2VolumeFactorForVolume(vNet: number): number {
  return co2Row(vNet).volumeFactorM3PerKg;
}

/**
 * NFPA 12 §5.3.4 / Figür 5.3.4 – malzeme dönüşüm faktörü.
 * C ≤ %34 için 1; üstünde free-efflux oranı ile artar:
 *   f(C) = ln(100/(100−C)) / ln(100/66)
 * (C=50% → ≈1.67). Şematik yaklaşım; kesin değer Figür 5.3.4'ten okunmalıdır.
 */
export function co2MaterialConversionFactor(designC: number): number {
  if (!(designC > 34)) return 1;
  if (designC >= 100) throw new Error('CO₂ konsantrasyonu %100 altında olmalı');
  return Math.log(100 / (100 - designC)) / Math.log(100 / (100 - 34));
}

/**
 * NFPA 12 §5.3.5.3/.4 – aşırı sıcaklık düzeltmesi.
 * > 93 °C: her 2.8 °C için +%1; < −18 °C: her °F için +%1 (= °C başına %1.8).
 */
export function co2TemperatureFactor(tempC: number): number {
  if (tempC > 93) return 1 + (tempC - 93) / 2.8 / 100;
  if (tempC < -18) return 1 + ((-18 - tempC) * 1.8) / 100;
  return 1;
}

/** Kuru hava molar kütlesi (g/mol). */
const M_AIR_G_PER_MOL = 28.96;
/** CO₂ molar kütlesi (g/mol). */
const M_CO2_G_PER_MOL = 44.01;
/** Üniversal gaz sabiti (J/mol·K). */
const R_GAS_J_MOL_K = 8.314462618;
/** Standart atmosfer basıncı (Pa). */
const P_STANDARD_PA = 101_325;
/** Yer çekimi ivmesi (m/s²) – A.5.5.2 SI değeri. */
const G_M_S2 = 9.81;

/** İdeal gaz yoğunluğu (kg/m³) – deniz seviyesi, verilen molar kütle ve sıcaklıkta. */
function idealGasDensityKgM3(molarMassGPerMol: number, tempC: number): number {
  const tK = Math.max(1, tempC + 273.15);
  return (P_STANDARD_PA * (molarMassGPerMol / 1000)) / (R_GAS_J_MOL_K * tK);
}

/** CO₂ buharı yoğunluğu (kg/m³) – ideal gaz. */
export function co2VaporDensityKgM3(tempC: number): number {
  return idealGasDensityKgM3(M_CO2_G_PER_MOL, tempC);
}

/** Tasarım konsantrasyonundaki CO₂-hava atmosferi yoğunluğu (kg/m³). */
export function co2AtmosphereDensityKgM3(designC: number, tempC: number): number {
  const c = designC > 0 && designC < 100 ? designC / 100 : 0;
  return idealGasDensityKgM3(c * M_CO2_G_PER_MOL + (1 - c) * M_AIR_G_PER_MOL, tempC);
}

/** Kuru hava yoğunluğu (kg/m³) – ideal gaz. */
export function airDensityKgM3(tempC: number): number {
  return idealGasDensityKgM3(M_AIR_G_PER_MOL, tempC);
}

/**
 * NFPA 12 A.5.5.2 [A.5.5.2] – kapatılamayan açıklıktan kaçak debisi:
 *   R = 60·C·ρ·A·√(2·g·(ρ1−ρ2)·h/ρ1)   [kg/min]
 * ρ = CO₂ buhar yoğunluğu, ρ1 = mahal atmosferi (CO₂-hava), ρ2 = dış hava,
 * h = açıklık ile mahal tepesi arasındaki düşey mesafe (m). A.5.5.2 notu:
 * yalnız duvar açıklıklarında alanın yarısı alınabilir; burada kullanıcı
 * etkin alanı girer. İç/dış sıcaklık eşit (tasarım sıcaklığı) varsayılır.
 */
export function co2OpeningLossKgPerMin(designC: number, openingAreaM2: number, headM: number, tempC: number): number {
  if (!(designC > 0 && designC < 100) || !(openingAreaM2 > 0) || !(headM > 0) || !Number.isFinite(tempC)) {
    return 0;
  }
  const cFrac = designC / 100;
  const rho = co2VaporDensityKgM3(tempC);
  const rho1 = co2AtmosphereDensityKgM3(designC, tempC);
  const rho2 = airDensityKgM3(tempC);
  const deltaRho = rho1 - rho2;
  if (!(deltaRho > 0)) return 0;
  const velocityMS = Math.sqrt((2 * G_M_S2 * deltaRho * headM) / rho1);
  return 60 * cFrac * rho * openingAreaM2 * velocityMS;
}

/**
 * NFPA 12 §5.3.5.1.1 – tasarım konsantrasyonunda 1 dakikalık öngörülen kayıp
 * (telafi miktarı, kg): R × 1 dk. Uzatılmış deşarj gerekiyorsa §5.4.4.2'ye bakın.
 */
export function co2OpeningCompensationKg(designC: number, openingAreaM2: number, headM: number, tempC: number): number {
  return co2OpeningLossKgPerMin(designC, openingAreaM2, headM, tempC);
}

/**
 * NFPA 12 §5.3.5.2 – kapatılamayan havalandırma telafisi:
 *   W = (Q × t_deşarj) / v_f × f_malzeme(C > %34)
 * Q = debi (m³/dk), t = sıvı deşarj süresi (s), v_f = Tablo 5.3.3(b) hacim
 * faktörü (m³/kg) – §5.3.5.7.1'de "flooding factor" olarak da anılır.
 */
export function co2VentCompensationKg(
  airflowM3Min: number,
  dischargeTimeSec: number,
  volumeFactorM3PerKg: number,
  designC: number,
): number {
  if (!(airflowM3Min > 0) || !(dischargeTimeSec > 0) || !(volumeFactorM3PerKg > 0)) return 0;
  const volumeMovedM3 = airflowM3Min * (dischargeTimeSec / 60);
  return (volumeMovedM3 / volumeFactorM3PerKg) * co2MaterialConversionFactor(designC);
}

/**
 * Şematik tahliye kapağı (vent) alanı:
 *   A = [Vnet · C/(100−C)] / t_deşarj / v_izin
 * Gerçek projede EN ISO 21805 / NFPA 2001 §7.4 vent hesabı kullanılmalıdır.
 */
export function ventAreaM2(
  vNet: number,
  designC: number,
  dischargeTimeSec: number,
  maxVelocity = VENT_MAX_VELOCITY_MS,
): number {
  if (!(vNet > 0) || !(designC > 0 && designC < 100) || !(dischargeTimeSec > 0) || !(maxVelocity > 0)) {
    return 0;
  }
  const agentVolume = vNet * (designC / (100 - designC));
  return Math.round((agentVolume / dischargeTimeSec / maxVelocity) * 1000) / 1000;
}

/**
 * NFPA 12 §5.6.2.2 – serbest tahliye alanı (m²): X[mm²] = 239·Q/√P.
 * @param rateKgMin CO₂ debisi (kg/dk)
 * @param strengthPa mahalin izin verilen basıncı (Pa)
 */
export function co2VentAreaM2(rateKgMin: number, strengthPa: number): number {
  return (239 * rateKgMin) / Math.sqrt(strengthPa / 1000) / 1e6;
}

/**
 * İnert gazda serbest tahliye alanı (m²). En yüksek debiyle mahale giren gaz hacmi, izin verilen
 * basınç farkında kapaktan çıkmalıdır:
 *   A = ṁ·S·√(ρ/P)
 * Kapaktan çıkan karışım için hava ve tasarım karışımının yoğun olanı alınır (büyük alan verir).
 * FIA kılavuzunun iki sayısal örneğiyle karşılaştırılmıştır; ISO 21805 hesabının yerine geçmez.
 *
 * @param flowKgS en yüksek kütle debisi
 * @param S gazın mahal sıcaklığındaki özgül hacmi (deniz seviyesi, m³/kg)
 * @param pressureFactor yerel basınç / deniz seviyesi basıncı
 */
export function inertVentAreaM2(
  flowKgS: number,
  S: number,
  designC: number,
  tempC: number,
  strengthPa: number,
  pressureFactor = 1,
): number {
  const air = airDensityKgM3(tempC);
  const mixture = (designC / S + (100 - designC) * air) / 100;
  const density = Math.max(air, mixture) * pressureFactor;
  return ((flowKgS * S) / pressureFactor) * Math.sqrt(density / strengthPa);
}

export interface Advisory {
  level: 'ok' | 'uyari' | 'risk';
  message: string;
}

/** Sızdırmazlık + hedef tutma süresi değerlendirmesi (door-fan testi önerisi). */
export function holdTimeAdvisory(sealing: SealingLevel, holdTimeMin: number, minimumMin = 10): Advisory {
  if (!Number.isFinite(holdTimeMin) || holdTimeMin < minimumMin) {
    return {
      level: 'risk',
      message: `Hedef tutma süresi ${holdTimeMin} dk – standart minimum ${minimumMin} dk'nın altında.`,
    };
  }
  if (sealing === 'zayif') {
    return {
      level: 'risk',
      message:
        'Sızdırmazlık zayıf – tutma süresi sağlanamayabilir; EN 15004-1 Ek E / ISO 14520-1 door-fan testi ve sızdırmazlık iyileştirmesi gerekir.',
    };
  }
  if (sealing === 'orta') {
    return {
      level: 'uyari',
      message: 'Sızdırmazlık orta – hedef tutma süresi door-fan testi ile doğrulanmalı.',
    };
  }
  return {
    level: 'ok',
    message: 'Sızdırmazlık iyi – hedef tutma süresi yine de door-fan testi ile doğrulanmalı.',
  };
}

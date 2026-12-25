import { calcHalocarbon } from './halocarbon';
import { calcInert } from './inert';
import { calcCO2 } from './co2';
import { MAX_ALTITUDE_M, MAX_TEMP_C, MIN_TEMP_C, netVolume } from './corrections';
import { designValue } from './design';
import { co2VentAreaM2, dischargeTimeS, ventAreaM2 } from './engineering';
import { holdTime } from './holdTime';
import type { CalcInput, CalcResult, GasDef } from './types';

export * from './types';
export {
  netVolume,
  altitudeFactor,
  quantityAltitudeFactor,
  specificVolume,
  volumeBreakdown,
  inertLimitsAtAltitude,
  MAX_ALTITUDE_M,
  ALTITUDE_CORRECTION_THRESHOLD_M,
  MIN_TEMP_C,
  MAX_TEMP_C,
  REFERENCE_TEMP_C,
  round2,
  round3,
  round4,
} from './corrections';
export { achievedConcentration, cylinderCount, permittedExposure } from './achieved';
export { DEEP_CLASS_A, designTrace, designValue, type DesignValue } from './design';
export { cylinderOptions, DEFAULT_FILL_DENSITY, selectedCylinder, type CylinderOption } from './cylinders';
export {
  dischargeTimeS,
  ventAreaM2,
  holdTimeAdvisory,
  isCo2Deep,
  minHoldTimeMin,
  co2DeepFactor,
  co2FloodingFactorForVolume,
  co2MinimumQuantityKg,
  co2VolumeFactorForVolume,
  co2MaterialConversionFactor,
  co2TemperatureFactor,
  co2OpeningLossKgPerMin,
  co2OpeningCompensationKg,
  co2VentCompensationKg,
  co2VaporDensityKgM3,
  co2AtmosphereDensityKgM3,
  airDensityKgM3,
  CO2_FLOODING_TABLE,
  DISCHARGE_TIME_HALOCARBON_S,
  DISCHARGE_TIME_INERT_B_S,
  DISCHARGE_TIME_INERT_A_S,
  DISCHARGE_TIME_CO2_SURFACE_S,
  DISCHARGE_TIME_CO2_DEEP_S,
  VENT_MAX_VELOCITY_MS,
  type Advisory,
} from './engineering';
export { fuelLabel, fuelOptions, INERTING, OTHER_FUEL, type FuelValue } from './fuels';
export { DEFAULT_LEAK_EXPONENT, interfaceHoldTimeS, mixedHoldTimeS, type HoldTimeParams } from './holdTime';
export { climateImpact, type ClimateImpact } from './fgas';
export { buildCalcSteps, type CalcStep } from './steps';
import { fuelLabel, INERTING } from './fuels';
import type { HazardDef, StandardId } from './types';
import { hazardList } from '../../data/validate';

/** Bir standarda tabi gazları listeler (standart → gaz filtrelemesi). */
export function gasesForStandard(all: GasDef[], std: StandardId): GasDef[] {
  return all.filter((g) => g.standards.includes(std));
}

/**
 * @param perCylinder seçili tüpün dolumu (halokarbon kg, inert m³). Verilirse güvenlik, yukarı
 * yuvarlanan tüp sayısının gerçek miktarıyla değerlendirilir.
 */
export function calculate(input: CalcInput, gas: GasDef, perCylinder?: number): CalcResult {
  if (input.customC !== undefined && (!Number.isFinite(input.customC) || input.customC <= 0 || input.customC >= 90)) {
    throw new Error('Özel konsantrasyon %0–90 aralığında olmalı');
  }
  if (
    !Number.isFinite(input.L) ||
    !Number.isFinite(input.W) ||
    !Number.isFinite(input.H) ||
    !(input.L > 0) ||
    !(input.W > 0) ||
    !(input.H > 0)
  ) {
    throw new Error('Mahal ölçüleri (L, W, H) sonlu ve pozitif olmalı');
  }
  if (!Number.isFinite(input.deductM3) || input.deductM3 < 0) {
    throw new Error('Geçirimsiz hacim (deductM3) sonlu ve ≥ 0 olmalı');
  }
  if (!Number.isFinite(input.tempC) || input.tempC < MIN_TEMP_C || input.tempC > MAX_TEMP_C) {
    throw new Error(`En düşük sıcaklık ${MIN_TEMP_C}…+${MAX_TEMP_C} °C aralığında olmalı`);
  }
  const maxTempC = input.maxTempC ?? input.tempC;
  if (!Number.isFinite(maxTempC) || maxTempC > MAX_TEMP_C) {
    throw new Error(`En yüksek sıcaklık en çok +${MAX_TEMP_C} °C olabilir`);
  }
  if (maxTempC < input.tempC) throw new Error('En yüksek sıcaklık, en düşük sıcaklıktan küçük olamaz');
  if (perCylinder !== undefined && !(perCylinder > 0)) throw new Error('Tüp başına dolum pozitif olmalı');
  if (!Number.isFinite(input.altitudeM) || input.altitudeM < 0 || input.altitudeM > MAX_ALTITUDE_M) {
    throw new Error(`Rakım 0…${MAX_ALTITUDE_M} m aralığında olmalı`);
  }
  if (input.openingAreaM2 !== undefined && (!Number.isFinite(input.openingAreaM2) || input.openingAreaM2 < 0)) {
    throw new Error('Açıklık alanı sonlu ve ≥ 0 olmalı');
  }
  if (input.openingHeightM !== undefined && (!Number.isFinite(input.openingHeightM) || input.openingHeightM < 0)) {
    throw new Error('Açıklık kotu sonlu ve ≥ 0 olmalı');
  }
  if (
    input.ventAirflowM3Min !== undefined &&
    (!Number.isFinite(input.ventAirflowM3Min) || input.ventAirflowM3Min < 0)
  ) {
    throw new Error('Havalandırma debisi sonlu ve ≥ 0 olmalı');
  }
  for (const [name, v] of [
    ['Yükseltilmiş döşeme', input.floorVoid],
    ['Asma tavan', input.ceilingVoid],
  ] as const) {
    if (v && (!Number.isFinite(v.heightM) || v.heightM < 0)) throw new Error(`${name} yüksekliği sonlu ve ≥ 0 olmalı`);
  }
  if ((input.openingAreaM2 ?? 0) > 0 && (input.openingHeightM ?? 0) > input.H) {
    throw new Error('Açıklık kotu mahal yüksekliğinden büyük olamaz');
  }
  if (input.leakAreaCm2 !== undefined && !(input.leakAreaCm2 > 0 && Number.isFinite(input.leakAreaCm2))) {
    throw new Error('Ölçülen kaçak alanı pozitif olmalı');
  }
  if (input.leakExponent !== undefined && !(input.leakExponent >= 0.5 && input.leakExponent <= 1)) {
    throw new Error('Kaçak akış üssü n 0,5 ile 1 arasında olmalı');
  }
  if (input.protectedHeightM !== undefined && !(input.protectedHeightM > 0 && input.protectedHeightM <= input.H)) {
    throw new Error('Korunan yükseklik sıfırdan büyük olmalı ve mahal yüksekliğini aşmamalı');
  }
  if (input.enclosurePa !== undefined && !(input.enclosurePa > 0 && Number.isFinite(input.enclosurePa))) {
    throw new Error('Mahalin dayanabileceği basınç pozitif olmalı');
  }
  if (!(netVolume(input) > 0)) {
    throw new Error('Net hacim sıfır veya negatif: geçirimsiz hacim mahal hacminden küçük olmalı');
  }
  const design = designValue(input, gas);
  if (!design) {
    throw new Error(`"${input.hazard}" tehlike sınıfı ${input.standard} kapsamında ${gas.id} için tanımlı değil`);
  }
  const designC = input.customC ?? design.c;
  if (designC === null) {
    throw new Error(design.missing ?? 'Tasarım konsantrasyonu girin');
  }
  if (gas.category === 'co2' && designC < 34) {
    throw new Error("CO₂ tasarım konsantrasyonu %34'ün altında olamaz (NFPA 12 §5.3.2.1.2)");
  }
  const result =
    gas.category === 'halocarbon'
      ? calcHalocarbon(input, gas, designC, perCylinder)
      : gas.category === 'co2'
        ? calcCO2(input, designC, design.floorC)
        : calcInert(input, gas, designC, perCylinder);
  // deşarj süresi + tahliye kapağı tahmini (şematik)
  result.dischargeTimeS = dischargeTimeS(gas.category, input.hazard);
  result.ventAreaM2 = ventAreaM2(result.vNet, result.designC, result.dischargeTimeS);
  if (gas.category === 'co2' && input.enclosurePa !== undefined) {
    // Derinde debi ayrıca ilk 2 dakika koşulunu da karşılamalıdır (§5.5.2.3).
    const rate = Math.max((result.agentKg ?? 0) / (result.dischargeTimeS / 60), (result.firstTwoMinKg ?? 0) / 2);
    result.ventAreaM2 = Math.ceil(co2VentAreaM2(rate, input.enclosurePa) * 1000) / 1000;
    result.ventByStandard = true;
  }
  result.holdTime = holdTime(input, gas, result);
  result.designVerified = input.customC === undefined && design.verified;
  // S7: manuel C, tablo minimum tasarım değerinin altındaysa uyar
  if (input.customC !== undefined && input.customC < design.floorC) {
    result.belowMinimumC = true;
    result.safety = {
      level: result.safety.level === 'risk' ? 'risk' : 'uyari',
      messages: [
        ...result.safety.messages,
        `UYARI: Girilen C (%${input.customC}) tablo minimum tasarım değerinin (%${design.floorC}) altında.`,
      ],
    };
  }
  return result;
}

/** Bir standardın tehlike sınıflarını listeler (standart → tehlike filtrelemesi). */
export function hazardsForStandard(std: StandardId): HazardDef[] {
  return hazardList.filter((h) => h.standard === std);
}

/** Tehlike kimliğini o standarttaki görünen etikete çevirir. */
export function hazardLabel(std: StandardId, id: string): string {
  return hazardList.find((h) => h.standard === std && h.id === id)?.label ?? id;
}

/** Tehlike sınıfı; yakıta bağlı sınıflarda yakıtla birlikte. */
export function hazardText(input: Pick<CalcInput, 'standard' | 'hazard' | 'fuel'>): string {
  const label = hazardLabel(input.standard, input.hazard);
  return input.fuel !== undefined && (input.hazard === 'B' || input.hazard === INERTING)
    ? `${label} (${fuelLabel(input.fuel)})`
    : label;
}

/** İlgili standardın tehlike tanımını verir. */
export function hazardDef(std: StandardId, id: string): HazardDef | undefined {
  return hazardList.find((h) => h.standard === std && h.id === id);
}

/** Tehlike sınıfının MEC güvenlik faktörü (A:1.2, B:1.3 …). */
export function safetyFactorFor(std: StandardId, hazard: string): number | null {
  return hazardDef(std, hazard)?.safetyFactor ?? null;
}

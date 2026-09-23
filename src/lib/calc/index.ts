import { calcHalocarbon } from './halocarbon';
import { calcInert } from './inert';
import { calcCO2 } from './co2';
import { MAX_ALTITUDE_M, MAX_TEMP_C, MIN_TEMP_C } from './corrections';
import { dischargeTimeS, ventAreaM2 } from './engineering';
import type { CalcInput, CalcResult, GasDef } from './types';

export * from './types';
export {
  netVolume,
  altitudeFactor,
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
export { cylinderOptions, DEFAULT_FILL_DENSITY, type CylinderOption } from './cylinders';
export {
  dischargeTimeS,
  ventAreaM2,
  holdTimeAdvisory,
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
export { buildCalcSteps, type CalcStep } from './steps';
import type { HazardDef, StandardId } from './types';
import { hazardList } from '../../data/validate';

/** Bir standarda tabi gazları listeler (standart → gaz filtrelemesi). */
export function gasesForStandard(all: GasDef[], std: StandardId): GasDef[] {
  return all.filter((g) => g.standards.includes(std));
}

export function calculate(input: CalcInput, gas: GasDef): CalcResult {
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
    throw new Error(`Tasarım sıcaklığı ${MIN_TEMP_C}…+${MAX_TEMP_C} °C aralığında olmalı`);
  }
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
  const table = gas.designC[input.standard];
  if (!table || table[input.hazard] === undefined) {
    throw new Error(`"${input.hazard}" tehlike sınıfı ${input.standard} kapsamında ${gas.id} için tanımlı değil`);
  }
  const result =
    gas.category === 'halocarbon'
      ? calcHalocarbon(input, gas)
      : gas.category === 'co2'
        ? calcCO2(input, gas)
        : calcInert(input, gas);
  // deşarj süresi + tahliye kapağı tahmini (şematik)
  result.dischargeTimeS = dischargeTimeS(gas.category, input.hazard);
  result.ventAreaM2 = ventAreaM2(result.vNet, result.designC, result.dischargeTimeS);
  // S7: manuel C, tablo minimum tasarım değerinin altındaysa uyar
  if (input.customC !== undefined && input.customC < table[input.hazard]) {
    result.belowMinimumC = true;
    result.safety = {
      level: result.safety.level === 'risk' ? 'risk' : 'uyari',
      messages: [
        ...result.safety.messages,
        `UYARI: Girilen C (%${input.customC}) tablo minimum tasarım değerinin (%${table[input.hazard]}) altında.`,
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

/** İlgili standardın tehlike tanımını verir. */
export function hazardDef(std: StandardId, id: string): HazardDef | undefined {
  return hazardList.find((h) => h.standard === std && h.id === id);
}

/**
 * Gazın MEC değeri (%). Veri yalnız NFPA anahtarlarıyla tutulduğundan
 * EN/ISO'ya özgü sınıflar için makul eşleme yapılır.
 */
export function mecFor(gas: GasDef, hazard: string): number | null {
  const m = gas.mec;
  const direct = m[hazard];
  if (direct !== undefined) return direct;
  if (hazard === 'C-elektrik') return m['C'] ?? m['A-yuzey'] ?? null;
  if (hazard === 'A-yuksek') return m['A-yuzey'] ?? m['C'] ?? null;
  return null;
}

/** Tehlike sınıfının MEC güvenlik faktörü (A:1.2, B:1.3 …). */
export function safetyFactorFor(std: StandardId, hazard: string): number | null {
  return hazardDef(std, hazard)?.safetyFactor ?? null;
}

/** Tüp adedi: ihtiyaç / tüp kapasitesi (yukarı yuvarla). İhtiyaç yoksa 0. */
export function cylinderCount(needed: number, perCylinder: number): number {
  if (perCylinder <= 0) throw new Error('Tüp kapasitesi pozitif olmalı');
  if (!(needed > 0)) return 0;
  return Math.ceil(needed / perCylinder);
}

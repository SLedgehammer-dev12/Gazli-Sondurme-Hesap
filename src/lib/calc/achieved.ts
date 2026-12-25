import { altitudeFactor, netVolume, REFERENCE_TEMP_C, round2, specificVolume } from './corrections';
import type { AchievedConcentration, CalcInput, GasDef } from './types';

/** Tüp adedi: ihtiyaç / tüp kapasitesi (yukarı yuvarla). İhtiyaç yoksa 0. */
export function cylinderCount(needed: number, perCylinder: number): number {
  if (perCylinder <= 0) throw new Error('Tüp kapasitesi pozitif olmalı');
  if (!(needed > 0)) return 0;
  return Math.ceil(needed / perCylinder);
}

/**
 * Kurulu miktarın mahalde oluşturduğu konsantrasyon (%). Miktar denklemlerinin tersidir:
 *   halokarbon x = m·S/(V·F), C = 100·x/(1+x)   ·   inert C = 100·(1 − e^(−m·S/(V·F)))
 */
export function concentrationFrom(massKg: number, tempC: number, input: CalcInput, gas: GasDef): number {
  const k = gas.halocarbon ?? gas.inertVolume;
  if (!k) throw new Error(`${gas.id} için özgül hacim sabitleri tanımsız`);
  const x = (massKg * specificVolume(k.k1, k.k2, tempC)) / (netVolume(input) * altitudeFactor(input.altitudeM));
  return gas.category === 'halocarbon' ? (100 * x) / (1 + x) : 100 * (1 - Math.exp(-x));
}

/**
 * ISO 14520-1 §3.6.2 "maximum concentration": gerçek gaz miktarının en yüksek ortam
 * sıcaklığında ulaştığı konsantrasyon. NFPA 2001 §6.1.2.7(8) ve §7.3.1.2 en düşük ve en
 * yüksek sıcaklıktaki değerlerin ikisini de ister.
 *
 * @param needed gerekli gaz (halokarbon kg, inert m³)
 * @param perCylinder tüp başına dolum (aynı birim); verilmezse tam gerekli miktar kurulu sayılır
 */
export function achievedConcentration(
  input: CalcInput,
  gas: GasDef,
  needed: number,
  perCylinder?: number,
): AchievedConcentration {
  const count = perCylinder === undefined ? null : cylinderCount(needed, perCylinder);
  const installed = count === null || perCylinder === undefined ? needed : count * perCylinder;
  const massKg = gas.inertVolume
    ? installed / specificVolume(gas.inertVolume.k1, gas.inertVolume.k2, REFERENCE_TEMP_C)
    : installed;
  const maxTempC = input.maxTempC ?? input.tempC;
  return {
    cylinders: count,
    installed: round2(installed),
    maxTempC,
    atMinTemp: round2(concentrationFrom(massKg, input.tempC, input, gas)),
    atMaxTemp: round2(concentrationFrom(massKg, maxTempC, input, gas)),
  };
}

// NFPA 2001:2025 Tablo 4.3.2.4(b), (c): [konsantrasyon %, izin verilen en uzun maruziyet dk]
const EXPOSURE: Record<string, { table: string; rows: [number, number][] }> = {
  'HFC-125': {
    table: '4.3.2.4(b)',
    rows: [
      [11.5, 5],
      [12, 1.67],
      [12.5, 0.59],
      [13, 0.54],
      [13.5, 0.49],
    ],
  },
  'HFC-227ea': {
    table: '4.3.2.4(c)',
    rows: [
      [10.5, 5],
      [11, 1.13],
      [11.5, 0.6],
      [12, 0.49],
    ],
  },
};

/** Tabloda ara değer, bir üst konsantrasyonun süresiyle okunur; tablo üstünde minutes = null. */
export function permittedExposure(gasId: string, c: number): { table: string; minutes: number | null } | null {
  const t = EXPOSURE[gasId];
  if (!t) return null;
  return { table: t.table, minutes: t.rows.find(([limit]) => c <= limit)?.[1] ?? null };
}

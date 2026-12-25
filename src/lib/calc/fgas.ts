import type { GasDef } from './types';

/**
 * Florlu Sera Gazlarına İlişkin Yönetmelik md. 13 – sabit yangından korunma sistemlerinde
 * sızıntı kontrolü. Sınırlar ton CO₂ eşdeğeridir.
 */
const LEAK_CHECKS = [
  { minTonnes: 500, months: 3, withDetection: 6 },
  { minTonnes: 50, months: 6, withDetection: 12 },
  { minTonnes: 5, months: 12, withDetection: 24 },
] as const;

export interface ClimateImpact {
  tonnesCo2e: number;
  /** Yönetmelik kapsamındaki HFC'lerde kontrol aralığı (ay); eşik altında veya kapsam dışında null. */
  leakCheck: { months: number; withDetection: number } | null;
  /** 500 t ve üstünde kaçak algılama sistemi zorunlu. */
  detectionRequired: boolean;
}

export function climateImpact(gas: GasDef, installedKg: number): ClimateImpact {
  const tonnesCo2e = (installedKg * gas.gwp) / 1000;
  const row = gas.id.startsWith('HFC-') ? LEAK_CHECKS.find((r) => tonnesCo2e >= r.minTonnes) : undefined;
  return {
    tonnesCo2e: Math.round(tonnesCo2e * 100) / 100,
    leakCheck: row ? { months: row.months, withDetection: row.withDetection } : null,
    detectionRequired: row?.minTonnes === 500,
  };
}

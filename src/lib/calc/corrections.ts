import type { RoomInput, StandardId } from './types';

/** Net hacim: ana mahal + korumalı boşluklar − geçirimsiz hacimler (negatif olamaz) */
export function netVolume(r: RoomInput): number {
  const b = volumeBreakdown(r);
  return Math.max(0, b.room + b.floor + b.ceil - Math.max(0, r.deductM3));
}

/** Taban alanı (m²): dikdörtgen, L biçimli mahalde eksik köşe çıkarılır. */
export function floorAreaM2(r: Pick<RoomInput, 'L' | 'W' | 'notch'>): number {
  const missing = r.notch ? r.notch.l * r.notch.w : 0;
  return Math.max(0, Math.max(0, r.L) * Math.max(0, r.W) - missing);
}

/** Hacim dökümü (m³): boşluk tabanı oda ile aynı sayılır. */
export function volumeBreakdown(r: RoomInput): { room: number; floor: number; ceil: number } {
  const area = floorAreaM2(r);
  const room = area * Math.max(0, r.H);
  const floor = r.floorVoid?.protected && r.floorVoid.heightM > 0 ? area * r.floorVoid.heightM : 0;
  const ceil = r.ceilingVoid?.protected && r.ceilingVoid.heightM > 0 ? area * r.ceilingVoid.heightM : 0;
  return { room: round2(room), floor: round2(floor), ceil: round2(ceil) };
}

/**
 * İrtifa düzeltme katsayısı F = P(h) / P0 (yerel atmosfer basıncı / deniz seviyesi basıncı).
 *
 * ISO 14520-1:2023 §7.8: "miktar, ortalama ortam basıncının standart deniz seviyesi
 * basıncına oranıyla ÇARPILIR" (Tablo 6: 0 m→1.000, 1000 m→0.885, 2000 m→0.785 …).
 * NFPA 2001 §7.3.3.3 + Tablo 7.3.3.3 aynı tanımı verir (P/P0, yüksekte < 1).
 * Fizik: yüksekte hava inceldiği için aynı hacim %'yi sağlamak üzere DAHA AZ gaz gerekir.
 *
 * Barometrik formül (troposfer): P = P0·(1 − 2.25577e−5·h)^5.25588 → F = P/P0.
 * h, [0, 5000] m aralığına kısılır.
 */
export const MAX_ALTITUDE_M = 5000;
/** EN/ISO: miktar yalnız %11'i aşan basınç farkında (≈1000 m) düzeltilir (ISO 14520-1 §7.8, EN 15004-1 §7.7). */
export const ALTITUDE_CORRECTION_THRESHOLD_M = 1000;
export function altitudeFactor(altitudeM: number): number {
  const h = Math.min(MAX_ALTITUDE_M, Math.max(0, altitudeM));
  return Math.pow(1 - 2.25577e-5 * h, 5.25588);
}

/**
 * Gaz miktarına uygulanan irtifa katsayısı. EN/ISO eşiğin altında azaltmaya izin vermez.
 * NFPA 2001 A.7.3.3.3 her basınçta düzeltmeye izin verir. Ulaşılan konsantrasyon ise
 * her zaman gerçek basınçla (`altitudeFactor`) hesaplanır.
 */
export function quantityAltitudeFactor(standard: StandardId, altitudeM: number): number {
  if (standard !== 'NFPA2001' && altitudeM < ALTITUDE_CORRECTION_THRESHOLD_M) return 1;
  return altitudeFactor(altitudeM);
}

/** Tasarım sıcaklığı sınırları (°C) – standart uygulama aralığı. */
export const MIN_TEMP_C = -40;
export const MAX_TEMP_C = 60;
/** Özgül hacim tablolarının referans sıcaklığı (°C). */
export const REFERENCE_TEMP_C = 20;

/**
 * Özgül hacim: S = k1 + k2·T  (m³/kg)
 * Halokarbon ve inert (sıvılaşmayan) gazlar için ajan-özel k1/k2 (üretici/standart).
 * İnert için m = (V/S)·ln(100/(100−C)); sıcaklık düşükken S küçülür → daha çok gaz gerekir.
 */
export function specificVolume(k1: number, k2: number, tempC: number): number {
  return k1 + k2 * tempC;
}

export function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

export function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

export function round4(x: number): number {
  return Math.round(x * 10000) / 10000;
}

/**
 * ISO 14520-1:2023 Tablo 3 – irtifaya bağlı inert gaz NOAEL/LOAEL.
 * Bu limitler, O2 kısmi basıncının sırasıyla 12,1 kPa (NOAEL) ve 10,2 kPa (LOAEL)
 * alt sınırına karşılık gelen hacim konsantrasyonlarıdır. Deniz seviyesinde 43/52;
 * yükseldikçe hava inceldiği için limitler belirgin şekilde düşer.
 */
const INERT_LIMITS_TABLE: ReadonlyArray<readonly [number, number, number]> = [
  // h (m), NOAEL (%), LOAEL (%)
  [0, 43.1, 52.1],
  [250, 41.4, 50.6],
  [500, 39.6, 49.1],
  [750, 37.8, 47.6],
  [1000, 35.9, 46.0],
  [1250, 33.9, 44.3],
  [1500, 31.9, 42.6],
  [1750, 29.7, 40.8],
  [2000, 27.5, 38.9],
  [2250, 25.2, 37.0],
  [2500, 22.8, 35.0],
  [2750, 20.4, 32.9],
  [3000, 17.8, 30.7],
];

/** ISO 14520-1 Tablo 3'e göre irtifada inert NOAEL/LOAEL (doğrusal interpolasyon). */
export function inertLimitsAtAltitude(altitudeM: number): { noael: number; loael: number } {
  const h = Math.min(3000, Math.max(0, altitudeM));
  for (let i = 1; i < INERT_LIMITS_TABLE.length; i++) {
    const [h1, n1, l1] = INERT_LIMITS_TABLE[i - 1];
    const [h2, n2, l2] = INERT_LIMITS_TABLE[i];
    if (h <= h2) {
      const t = (h - h1) / (h2 - h1);
      return { noael: round2(n1 + t * (n2 - n1)), loael: round2(l1 + t * (l2 - l1)) };
    }
  }
  const last = INERT_LIMITS_TABLE[INERT_LIMITS_TABLE.length - 1];
  return { noael: last[1], loael: last[2] };
}

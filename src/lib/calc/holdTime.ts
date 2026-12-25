import { REFERENCE_TEMP_C, specificVolume } from './corrections';
import { INERTING, INERTING_FACTOR } from './fuels';
import type { CalcInput, CalcResult, GasDef, HoldTimeResult } from './types';

/**
 * Tutma süresi tahmini – ISO 14520-1:2023 Ek E (standart mahal: düşey duvar, yatay taban ve tavan).
 * Kaçağın yarısının en üstte, yarısının en altta olduğu en kötü durum (F = 0.5) alınır.
 * Tutma süresindeki fark basıncı P_bh = 0 varsayılır.
 */
const G = 9.81;
const RHO_AIR = 1.205;
const F = 0.5;
const P_REF = 10;
/** n ölçülmediyse kullanılan değer: keskin kenarlı açıklık. Kaçaktaki basınç 10 Pa'nın altındayken en kısa süreyi verir. */
export const DEFAULT_LEAK_EXPONENT = 0.5;

/** Tablo E.2 – arayüz konumu I_p ve kalınlığı I_t (m); IG-100 için arayüz modeli yoktur. */
function interfaceConstants(gas: GasDef): { ip: number; it: number } | null {
  if (gas.id === 'IG-100') return null;
  if (gas.category === 'inert') return { ip: 0.63, it: 1.3 };
  switch (gas.id) {
    case 'FK-5-1-12':
      return { ip: 0.52, it: 0.45 };
    case 'HFC-227ea':
      return { ip: 0.68, it: 0.8 };
    case 'HFC-125':
      return { ip: 0.61, it: 1.1 };
    case 'HFC-23':
      return { ip: 0.58, it: 0.85 };
    default:
      return { ip: 0.52, it: 1.1 };
  }
}

export interface HoldTimeParams {
  /** Net hacim (m³) */
  volumeM3: number;
  /** Mahalin en alttan en üste yüksekliği H_o (m) */
  heightM: number;
  /** Korunan yükseklik H, en alt noktadan (m) */
  protectedM: number;
  /** Başlangıç ve süre sonundaki konsantrasyon (%) */
  startC: number;
  minC: number;
  /** Eşdeğer kaçak alanı E_A (m²) ve akış üssü n */
  leakAreaM2: number;
  exponent: number;
}

const mixtureDensity = (rhoE: number, c: number) => (rhoE * c + RHO_AIR * (100 - c)) / 100;

/** (E.28), (E.27) ve (E.14): E_A → k1 → k2 */
function k2Of(p: HoldTimeParams): number {
  const k1 = (0.61 * p.leakAreaM2) / (0.776 * Math.pow(P_REF, p.exponent - 0.5));
  return k1 * Math.pow(RHO_AIR / 2, p.exponent);
}

/** (E.17) – karışmasız mahal, arayüzün korunan yüksekliğe inme süresi (s). */
export function interfaceHoldTimeS(p: HoldTimeParams, rhoE: number, ip: number, it: number): number {
  const { heightM: Ho, protectedM: H, startC, minC, exponent: n } = p;
  if (H >= Ho || minC >= startC) return 0;
  const ratio = minC / startC;
  let he = H; // c_min < 0.5·c_i
  if (ratio >= 0.5) {
    he = H + it * (ratio - ip); // (E.7)
    if (he >= Ho - ip * it) he = Ho - ((Ho - H) * ip) / ratio; // (E.8)
  }
  // Denklem 0.5·H_o altında geçersiz: süre bu yüksekliğe kadar sayılır (kısa kalır).
  he = Math.min(Ho, Math.max(he, 0.5 * Ho));
  const rhoM = mixtureDensity(rhoE, startC);
  const k3 = (2 * G * Math.abs(rhoM - RHO_AIR)) / (rhoM + RHO_AIR); // (E.15), F = 0.5
  const span = n === 1 ? Math.log(Ho / he) : (Math.pow(k3 * Ho, 1 - n) - Math.pow(k3 * he, 1 - n)) / (1 - n);
  return ((p.volumeM3 / Ho) * span) / (k2Of(p) * F * k3);
}

/** (E.18)/(E.19) – sürekli karışan mahal; Simpson kuralı, 40 aralık (s). */
export function mixedHoldTimeS(p: HoldTimeParams, rhoE: number): number {
  if (p.minC >= p.startC) return 0;
  const n = p.exponent;
  const from = mixtureDensity(rhoE, p.minC);
  const to = mixtureDensity(rhoE, p.startC);
  const f = (rho: number) =>
    Math.pow((2 * G * p.heightM * Math.pow(Math.abs(rho - RHO_AIR), (n + 1) / n)) / (rho + RHO_AIR), -n);
  const steps = 40;
  const h = (to - from) / steps;
  let sum = f(from) + f(to);
  for (let i = 1; i < steps; i++) sum += f(from + i * h) * (i % 2 === 1 ? 4 : 2);
  return ((p.volumeM3 / (F * k2Of(p))) * Math.abs(h) * sum) / 3;
}

/** Süre kaçak alanıyla ters orantılıdır; izin verilen kaçak aynı denklemden bulunur. */
export function holdTime(input: CalcInput, gas: GasDef, r: CalcResult): HoldTimeResult | undefined {
  const k = gas.halocarbon ?? gas.inertVolume;
  if (!k || !r.achieved || input.protectedHeightM === undefined) return undefined;
  const floorM = r.vBreakdown.floor > 0 ? (input.floorVoid?.heightM ?? 0) : 0;
  const ceilM = r.vBreakdown.ceil > 0 ? (input.ceilingVoid?.heightM ?? 0) : 0;
  const n = input.leakExponent ?? DEFAULT_LEAK_EXPONENT;
  // Söndürmede tasarım değerinin %85'i, inertlemede inertleme konsantrasyonunun kendisi korunur.
  const minC = r.designC * (input.hazard === INERTING ? 1 / INERTING_FACTOR : 0.85);
  const params: Omit<HoldTimeParams, 'startC'> = {
    volumeM3: r.vNet,
    heightM: input.H + floorM + ceilM,
    protectedM: input.protectedHeightM + floorM,
    minC,
    leakAreaM2: 0.01,
    exponent: n,
  };
  const rhoE = 1 / specificVolume(k.k1, k.k2, REFERENCE_TEMP_C);
  const layer = interfaceConstants(gas);
  // Başlangıç tasarım değeri veya kurulu gazla ulaşılan değer olabilir; kısa süreyi veren alınır.
  const starts = [r.designC, r.achieved.atMinTemp];
  const shortest = (f: (p: HoldTimeParams) => number) =>
    Math.min(...starts.map((startC) => f({ ...params, startC }))) / 60;
  const mixed = shortest((p) => mixedHoldTimeS(p, rhoE));
  const still = layer ? shortest((p) => interfaceHoldTimeS(p, rhoE, layer.ip, layer.it)) : null;
  // E.2.5.2: karışma belirsizse iki sürenin küçüğü kullanılır.
  const useMixed = still === null || input.airMixing === 'evet' || (input.airMixing === undefined && mixed < still);
  const per100Cm2 = useMixed ? mixed : still;
  const targetMin = input.holdTimeMin ?? 10;
  const leak = input.leakAreaCm2;
  return {
    minutes: leak === undefined ? null : Math.floor((per100Cm2 * 100 * 10) / leak) / 10,
    maxLeakAreaCm2: Math.floor((per100Cm2 * 100) / targetMin),
    targetMin,
    model: useMixed ? 'karisim' : 'arayuz',
    minC: Math.round(minC * 100) / 100,
  };
}

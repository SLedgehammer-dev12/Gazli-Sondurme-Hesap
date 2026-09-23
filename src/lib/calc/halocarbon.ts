import { altitudeFactor, netVolume, round2, round3, round4, specificVolume, volumeBreakdown } from './corrections';
import type { CalcInput, CalcResult, GasDef } from './types';
import { halocarbonSafety } from './safety';

/**
 * Halokarbon hesabı – NFPA 2001 §7.3.1 / ISO 14520-1 formül (3):
 *   W[kg] = Vnet[m3] / S[m3/kg] × C[%] / (100 − C[%]) × F_irtifa
 *   S = k1 + k2·T (tasarım sıcaklığındaki özgül hacim)
 *   F_irtifa = P(h)/P0 ≤ 1 (yüksekte daha az gaz gerekir; ISO 14520-1 §7.8)
 */
export function calcHalocarbon(input: CalcInput, gas: GasDef): CalcResult {
  if (!gas.halocarbon) throw new Error(`${gas.id} halokarbon değil`);
  const vNet = netVolume(input);
  const designC = input.customC ?? gas.designC[input.standard]?.[input.hazard];
  if (designC === undefined) throw new Error(`${gas.id} için tasarım konsantrasyonu tanımsız`);
  const S = specificVolume(gas.halocarbon.k1, gas.halocarbon.k2, input.tempC);
  const F = altitudeFactor(input.altitudeM);
  const agentKg = (vNet / S) * (designC / (100 - designC)) * F;
  return {
    vNet: round2(vNet),
    vBreakdown: volumeBreakdown(input),
    S: round4(S),
    designC,
    belowMinimumC: false,
    altitudeFactor: round3(F),
    agentKg: round2(agentKg),
    agentM3: null,
    o2After: null,
    safety: halocarbonSafety(designC, gas.halocarbon.noael, gas.halocarbon.loael, input.occupied),
    formula: 'W = Vnet / S × C/(100−C) × F_irtifa,  S = k1 + k2·T',
  };
}

import {
  inertLimitsAtAltitude,
  netVolume,
  quantityAltitudeFactor,
  REFERENCE_TEMP_C,
  round2,
  round3,
  round4,
  specificVolume,
  volumeBreakdown,
} from './corrections';
import { achievedConcentration } from './achieved';
import { inertSafety } from './safety';
import type { CalcInput, CalcResult, GasDef } from './types';

/**
 * İnert gaz hesabı – ISO 14520-1:2023 formül (4) / NFPA 2001 §7.3.2:
 *   m[kg] = (Vnet / S) × ln(100/(100−C)) × F_irtifa
 *   S = k1 + k2·T   (en düşük ortam sıcaklığındaki özgül hacim, m³/kg)
 * NOT: Sıvılaşmayan gazda formül doğal logaritmiktir (C/(100−C) DEĞİL).
 * Referans gaz hacmi (20 °C, 1.013 bar): Vref = m × S(20 °C).
 * Denklem, ajan bölümündeki V/V tablolarıyla doğrulanmıştır (ör. IG-541 Tablo 3).
 */
export function calcInert(input: CalcInput, gas: GasDef, designC: number, perCylinder?: number): CalcResult {
  const vNet = netVolume(input);
  if (!gas.inertVolume) throw new Error(`${gas.id} için inert özgül hacim sabitleri (k1, k2) tanımsız`);

  const { k1, k2 } = gas.inertVolume;
  const S = specificVolume(k1, k2, input.tempC);
  const Sref = specificVolume(k1, k2, REFERENCE_TEMP_C);
  const F = quantityAltitudeFactor(input.standard, input.altitudeM);
  const agentKg = (vNet / S) * Math.log(100 / (100 - designC)) * F;
  const agentM3 = agentKg * Sref;
  const achieved = achievedConcentration(input, gas, round2(agentM3), perCylinder);
  const o2After = 20.9 * ((100 - achieved.atMaxTemp) / 100);
  const limits = inertLimitsAtAltitude(input.altitudeM);

  return {
    achieved,
    vNet: round2(vNet),
    vBreakdown: volumeBreakdown(input),
    S: round4(S),
    designC,
    belowMinimumC: false,
    altitudeFactor: round3(F),
    agentKg: round2(agentKg),
    agentM3: round2(agentM3),
    o2After: round2(o2After),
    safety: inertSafety(
      achieved.atMaxTemp,
      o2After,
      limits.noael,
      limits.loael,
      input.occupied,
      input.altitudeM,
      achieved.maxTempC,
    ),
    formula: 'm = (Vnet / S) × ln(100/(100−C)) × F_irtifa,  S = k1 + k2·T',
  };
}

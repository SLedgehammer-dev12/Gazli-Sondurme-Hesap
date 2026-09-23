import { netVolume, round2, round3, volumeBreakdown } from './corrections';
import {
  co2FloodingFactorForVolume,
  co2MaterialConversionFactor,
  co2MinimumQuantityKg,
  co2OpeningCompensationKg,
  co2TemperatureFactor,
  co2VentCompensationKg,
  co2VolumeFactorForVolume,
  dischargeTimeS,
} from './engineering';
import { co2Safety } from './safety';
import type { CalcInput, CalcResult, GasDef } from './types';

/**
 * CO₂ toplam taşkın hesabı – NFPA 12:2022 §5.3 (normatif yöntem):
 *   W_temel[kg] = max(Vnet × q(hacim) × f_malzeme(C) × f_sıcaklık(T), tablo min)
 *   q = Tablo 5.3.3(b) hacme göre flooding factor (kg/m³)
 *   f_malzeme = §5.3.4 malzeme dönüşüm faktörü (C > %34 için > 1)
 *   f_sıcaklık = §5.3.5.3/.4 (< −18 °C veya > 93 °C)
 * Telafiler (§5.2.2 – açıklıklar kapatılamıyorsa) temel miktara eklenir:
 *   W_açıklık = §5.3.5.1: tasarım C'de 1 dk'lık öngörülen kayıp (A.5.5.2 denklemi)
 *   W_havalandırma = §5.3.5.2: deşarj süresince taşınan hacim ÷ hacim faktörü,
 *     C > %34 ise malzeme dönüşüm faktörü ile çarpılır
 * NOT: NFPA 12 irtifa düzeltmesi öngörmez. Derin yangında ≥20 dk tutma (§5.4.1.1)
 * ve uzatılmış deşarj (§5.4.4.2) bu ön hesapta yer almaz.
 */
export function calcCO2(input: CalcInput, gas: GasDef): CalcResult {
  const vNet = netVolume(input);
  const designC = input.customC ?? gas.designC[input.standard]?.[input.hazard];
  if (designC === undefined) throw new Error(`${gas.id} için tasarım konsantrasyonu tanımsız`);

  const q = co2FloodingFactorForVolume(vNet);
  const volumeFactor = co2VolumeFactorForVolume(vNet);
  const conversion = co2MaterialConversionFactor(designC);
  const tempF = co2TemperatureFactor(input.tempC);
  const minKg = co2MinimumQuantityKg(vNet);
  const baseKg = Math.max(vNet * q * conversion * tempF, minKg);

  // Telafiler temel miktara eklenir; tablo minimumu yalnızca temel miktara uygulanır.
  const headM = Math.max(0, input.H - (input.openingHeightM ?? 0));
  const openingCompKg = co2OpeningCompensationKg(designC, input.openingAreaM2 ?? 0, headM, input.tempC);
  const dischargeTimeSec = dischargeTimeS('co2', input.hazard);
  const ventCompKg = co2VentCompensationKg(input.ventAirflowM3Min ?? 0, dischargeTimeSec, volumeFactor, designC);
  const compensationKg = openingCompKg + ventCompKg;
  const agentKg = baseKg + compensationKg;
  const o2After = 20.9 * ((100 - designC) / 100);

  const safety = co2Safety(designC, input.occupied);
  if (compensationKg > 0 && compensationKg > baseKg) {
    safety.level = safety.level === 'risk' ? 'risk' : 'uyari';
    safety.messages.push(
      'DİKKAT: Telafi miktarı temel taşkın miktarını aşıyor; NFPA 12 §5.2.1.2 gereği sistem yerel uygulama (Chapter 6) ile tasarlanabilir.',
    );
  }

  return {
    vNet: round2(vNet),
    vBreakdown: volumeBreakdown(input),
    S: null,
    designC,
    belowMinimumC: false,
    altitudeFactor: 1, // NFPA 12'de irtifa düzeltmesi yok
    agentKg: round2(agentKg),
    agentM3: null,
    o2After: round2(o2After),
    safety,
    formula: 'W = Vnet × q(hacim) × f_malzeme × f_sıcaklık + W_açıklık + W_havalandırma  (NFPA 12 §5.3/§5.3.5)',
    floodingFactorKgM3: q,
    materialConversionFactor: round3(conversion),
    minQuantityKg: minKg,
    baseAgentKg: round2(baseKg),
    openingCompKg: round2(openingCompKg),
    ventCompKg: round2(ventCompKg),
    compensationKg: round2(compensationKg),
  };
}

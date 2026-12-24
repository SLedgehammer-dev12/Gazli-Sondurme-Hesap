import { netVolume, round2, round3, volumeBreakdown } from './corrections';
import {
  co2DeepFactor,
  co2FloodingFactorForVolume,
  co2MaterialConversionFactor,
  co2MinimumQuantityKg,
  co2OpeningLossKgPerMin,
  co2TemperatureFactor,
  co2VentCompensationKg,
  co2VolumeFactorForVolume,
  dischargeTimeS,
  isCo2Deep,
  minHoldTimeMin,
} from './engineering';
import { co2Safety } from './safety';
import type { CalcInput, CalcResult, Co2VolumeShare } from './types';

const DEEP_TWO_MIN_CONCENTRATION = 30;

/** Serbest akış (free efflux) oranı: iki konsantrasyon için gereken gazların oranı. */
const effluxRatio = (c: number, ref: number) => Math.log(100 / (100 - c)) / Math.log(100 / (100 - ref));

/**
 * Yüzey yangınında bağlantılı hacimler ayrı ayrı hesaplanıp toplanır (NFPA 12 §5.3.3.2.1).
 * Geçirimsiz hacim ana mahalden düşülür; ana mahale sığmıyorsa tek toplam hacim kullanılır.
 */
function surfaceVolumes(input: CalcInput, vNet: number): Co2VolumeShare[] {
  const b = volumeBreakdown(input);
  const room = b.room - input.deductM3;
  const parts =
    room > 0
      ? [
          { label: 'mahal', volumeM3: room },
          { label: 'döşeme', volumeM3: b.floor },
          { label: 'tavan', volumeM3: b.ceil },
        ].filter((p) => p.volumeM3 > 0)
      : [{ label: 'toplam', volumeM3: vNet }];
  return parts.map((p) => {
    const q = co2FloodingFactorForVolume(p.volumeM3);
    const minKg = co2MinimumQuantityKg(p.volumeM3);
    return { label: p.label, volumeM3: round2(p.volumeM3), q, minKg, kg: Math.max(p.volumeM3 * q, minKg) };
  });
}

/**
 * CO₂ toplam taşkın hesabı – NFPA 12:2022:
 *   Yüzey (§5.3): W_temel = Σ max(V × q(V), tablo min) × f_malzeme(C)
 *   Derin (§5.4): W_temel = max(V × Tablo 5.4.2.1 faktörü, tablo min)
 *   W = (W_temel + W_açıklık + W_havalandırma) × f_sıcaklık   (§5.3.5.3/.4: toplam miktar)
 * Açıklık kaybı yüzeyde 1 dk (§5.3.5.1.1), derinde tutma süresi boyunca (§5.4.4.1, en az 20 dk).
 * NFPA 12 irtifa düzeltmesi öngörmez.
 */
export function calcCO2(input: CalcInput, designC: number, tableC: number): CalcResult {
  const vNet = netVolume(input);
  const deep = isCo2Deep(input.hazard);
  const holdMin = deep ? Math.max(minHoldTimeMin(input.hazard), input.holdTimeMin ?? 0) : undefined;
  const dischargeTimeSec = dischargeTimeS('co2', input.hazard);
  const ventFlow = input.ventAirflowM3Min ?? 0;

  let volumes: Co2VolumeShare[];
  let conversion: number;
  let ventCompKg: number;
  if (deep) {
    const { factorKgM3, minKg } = co2DeepFactor(input.hazard, vNet);
    volumes = [
      { label: 'toplam', volumeM3: round2(vNet), q: factorKgM3, minKg, kg: Math.max(vNet * factorKgM3, minKg) },
    ];
    // Tablo faktörü kendi konsantrasyonunu içerir; yalnız daha yüksek manuel C için artırılır.
    conversion = Math.max(1, effluxRatio(designC, tableC));
    ventCompKg = co2VentCompensationKg(ventFlow, dischargeTimeSec, 1 / factorKgM3, 0) * conversion;
  } else {
    volumes = surfaceVolumes(input, vNet);
    conversion = co2MaterialConversionFactor(designC);
    ventCompKg = co2VentCompensationKg(ventFlow, dischargeTimeSec, co2VolumeFactorForVolume(vNet), designC);
  }
  const baseKg = volumes.reduce((sum, v) => sum + v.kg, 0) * conversion;

  const headM = Math.max(0, input.H - (input.openingHeightM ?? 0));
  const lossKgPerMin = co2OpeningLossKgPerMin(designC, input.openingAreaM2 ?? 0, headM, input.tempC);
  const openingCompKg = lossKgPerMin * (holdMin ?? 1);
  const compensationKg = openingCompKg + ventCompKg;
  const tempF = co2TemperatureFactor(input.tempC);
  const agentKg = (baseKg + compensationKg) * tempF;
  const o2After = 20.9 * ((100 - designC) / 100);

  const safety = co2Safety(designC, input.occupied);
  if (deep) {
    safety.messages.push(
      `Derin yangın: konsantrasyon en az 20 dk korunmalı (NFPA 12 §5.4.1.1); hesap ${holdMin} dk tutma ile yapıldı.`,
    );
    if (lossKgPerMin > 0) {
      safety.messages.push(
        'DİKKAT: Derin yangında kapatılamayan açıklık yalnız tavanda veya tavana bitişik olabilir (NFPA 12 §5.2.1.3). Bu açıklık için uzatılmış deşarj değerlendirilmeli (§5.4.4.2).',
      );
    }
  } else if (compensationKg > baseKg) {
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
    altitudeFactor: 1,
    agentKg: round2(agentKg),
    agentM3: null,
    o2After: round2(o2After),
    safety,
    formula: deep
      ? 'W = (max(V × q, min) + W_açıklık + W_havalandırma) × f_sıcaklık  (NFPA 12 §5.4, Tablo 5.4.2.1)'
      : 'W = (Σ max(V × q, min) × f_malzeme + W_açıklık + W_havalandırma) × f_sıcaklık  (NFPA 12 §5.3)',
    co2Volumes: volumes,
    materialConversionFactor: round3(conversion),
    temperatureFactor: round3(tempF),
    baseAgentKg: round2(baseKg),
    openingLossKgPerMin: round2(lossKgPerMin),
    openingCompKg: round2(openingCompKg),
    ventCompKg: round2(ventCompKg),
    compensationKg: round2(compensationKg),
    holdTimeUsedMin: holdMin,
    // §5.5.2.3: derin yangında ilk 2 dakikada %30 konsantrasyona ulaşılmalı
    firstTwoMinKg: deep ? round2(baseKg * effluxRatio(DEEP_TWO_MIN_CONCENTRATION, designC)) : undefined,
  };
}

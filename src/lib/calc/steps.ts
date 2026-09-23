import type { CalcInput, CalcResult, GasDef } from './types';

export interface CalcStep {
  no: number;
  title: string;
  detail: string;
}

const f = (x: number, d = 2) => {
  const r = Number(x.toFixed(d));
  return Object.is(r, -0) ? '0' : String(r);
};

/**
 * Sayısal değerler yerine konmuş hesap adımları (saf fonksiyon).
 * Aynı veri hem ekranda hem raporda kullanılır. Değerler CalcResult'tan okunur,
 * böylece gösterilen denklem sonuçla tutarlıdır.
 */
export function buildCalcSteps(input: CalcInput, gas: GasDef, r: CalcResult): CalcStep[] {
  const steps: CalcStep[] = [];
  const b = r.vBreakdown;

  const parts = [`Mahal ${input.L}×${input.W}×${input.H} m = ${f(b.room)} m³`];
  if (b.floor > 0) parts.push(`döşeme +${f(b.floor)} m³`);
  if (b.ceil > 0) parts.push(`tavan +${f(b.ceil)} m³`);
  parts.push(`geçirimsiz −${f(input.deductM3)} m³`);
  steps.push({ no: 1, title: 'Net hacim', detail: `${parts.join(' · ')} → Vnet = ${f(r.vNet)} m³` });

  steps.push({
    no: 2,
    title: 'Tasarım konsantrasyonu',
    detail: `C = %${r.designC} (${input.standard} · ${input.hazard})${input.customC !== undefined ? ' [manuel]' : ' [tablo]'}`,
  });

  if (gas.category === 'halocarbon' && r.S !== null && gas.halocarbon) {
    steps.push({
      no: 3,
      title: 'Özgül hacim',
      detail: `S = k1 + k2·T = ${gas.halocarbon.k1} + ${gas.halocarbon.k2}×${input.tempC} = ${f(r.S, 4)} m³/kg`,
    });
    steps.push({
      no: 4,
      title: 'Gaz miktarı',
      detail: `W = (Vnet/S) × C/(100−C) × F = (${f(r.vNet)}/${f(r.S, 4)}) × ${r.designC}/${100 - r.designC} × ${f(r.altitudeFactor, 3)} = ${f(r.agentKg ?? 0)} kg`,
    });
  } else if (gas.category === 'co2') {
    steps.push({
      no: 3,
      title: 'Flooding factor (NFPA 12 Tablo 5.3.3(b))',
      detail: `Vnet = ${f(r.vNet)} m³ → q = ${f(r.floodingFactorKgM3 ?? 0, 3)} kg/m³`,
    });
    if (r.materialConversionFactor !== undefined && r.materialConversionFactor !== 1) {
      steps.push({
        no: 4,
        title: 'Malzeme dönüşüm faktörü (NFPA 12 §5.3.4)',
        detail: `f = ${f(r.materialConversionFactor, 3)} (C = %${r.designC} > %34)`,
      });
    }
    steps.push({
      no: steps.length + 1,
      title: 'CO₂ temel miktarı',
      detail: `W_temel = max(Vnet × q × f, min ${f(r.minQuantityKg ?? 0, 1)} kg) = ${f(r.baseAgentKg ?? r.agentKg ?? 0)} kg`,
    });
    if ((r.openingCompKg ?? 0) > 0) {
      steps.push({
        no: steps.length + 1,
        title: 'Açıklık telafisi (NFPA 12 §5.3.5.1 / A.5.5.2)',
        detail: `R = 60·C·ρ·A·√(2g(ρ1−ρ2)h/ρ1) · 1 dk = ${f(r.openingCompKg ?? 0)} kg`,
      });
    }
    if ((r.ventCompKg ?? 0) > 0) {
      steps.push({
        no: steps.length + 1,
        title: 'Havalandırma telafisi (NFPA 12 §5.3.5.2)',
        detail: `W_vent = (Q × t_deşarj) / v_f × f_malzeme = ${f(r.ventCompKg ?? 0)} kg`,
      });
    }
    steps.push({
      no: steps.length + 1,
      title: 'Toplam CO₂ miktarı',
      detail: `W = ${f(r.baseAgentKg ?? 0)}${
        (r.compensationKg ?? 0) > 0 ? ` + ${f(r.compensationKg ?? 0)} kg telafi` : ''
      } = ${f(r.agentKg ?? 0)} kg`,
    });
  } else {
    const k1 = gas.inertVolume?.k1;
    const k2 = gas.inertVolume?.k2;
    steps.push({
      no: 3,
      title: 'Özgül hacim (tasarım sıcaklığı)',
      detail: `S = k1 + k2·T = ${k1 ?? '?'} + ${k2 ?? '?'}×${input.tempC} = ${f(r.S ?? 0, 4)} m³/kg`,
    });
    steps.push({
      no: 4,
      title: 'İnert gaz kütlesi',
      detail: `m = (Vnet/S) × ln(100/(100−C)) × F = (${f(r.vNet)}/${f(r.S ?? 0, 4)}) × ln(100/${100 - r.designC}) × ${f(r.altitudeFactor, 3)} = ${f(r.agentKg ?? 0)} kg`,
    });
  }

  if (r.o2After !== null) {
    steps.push({
      no: steps.length + 1,
      title: 'Deşarj sonrası oksijen (O₂)',
      detail: `O₂ = 20.9 × (100−C)/100 = 20.9 × ${100 - r.designC}/100 = %${f(r.o2After)}`,
    });
  }

  if (r.dischargeTimeS !== undefined && r.ventAreaM2 !== undefined) {
    steps.push({
      no: steps.length + 1,
      title: 'Deşarj süresi ve tahliye kapağı (şematik)',
      detail: `t = ${r.dischargeTimeS} s · A_vent ≈ ${f(r.ventAreaM2, 3)} m² (EN ISO 21805 / NFPA §7.4 ile doğrulayın)`,
    });
  }

  return steps;
}

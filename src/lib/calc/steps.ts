import { isCo2Deep } from './engineering';
import { hazardText } from './hazards';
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

function ventStep(input: CalcInput, r: CalcResult): string {
  const area = f(r.ventAreaM2 ?? 0, 3);
  const pa = input.enclosurePa ?? 0;
  if (r.ventBasis === 'nfpa12') return `X = 239·Q/√P = ${area} m² (NFPA 12 §5.6.2.2, P = ${pa} Pa)`;
  if (r.ventBasis === 'debi') {
    return `A = ṁ·S·√(ρ/P) = ${area} m² (ṁ = ${f(r.peakFlowKgS ?? 0)} kg/s, saniyede kurulu gazın %${input.peakFlowPct ?? 0} kadarı, P = ${pa} Pa; ön hesap)`;
  }
  return `A_vent ≈ ${area} m² (EN ISO 21805 ile doğrulayın)`;
}

/**
 * Sayısal değerler yerine konmuş hesap adımları (saf fonksiyon).
 * Aynı veri hem ekranda hem raporda kullanılır. Değerler CalcResult'tan okunur,
 * böylece gösterilen denklem sonuçla tutarlıdır.
 */
export function buildCalcSteps(input: CalcInput, gas: GasDef, r: CalcResult): CalcStep[] {
  const steps: CalcStep[] = [];
  const b = r.vBreakdown;

  const parts = [
    `Mahal ${input.notch ? `(${input.L}×${input.W} − ${input.notch.l}×${input.notch.w})` : `${input.L}×${input.W}`}×${input.H} m = ${f(b.room)} m³`,
  ];
  if (b.floor > 0) parts.push(`döşeme +${f(b.floor)} m³`);
  if (b.ceil > 0) parts.push(`tavan +${f(b.ceil)} m³`);
  parts.push(`geçirimsiz −${f(input.deductM3)} m³`);
  steps.push({ no: 1, title: 'Net hacim', detail: `${parts.join(' · ')} → Vnet = ${f(r.vNet)} m³` });

  steps.push({
    no: 2,
    title: 'Tasarım konsantrasyonu',
    detail: `C = %${r.designC} (${input.standard} · ${hazardText(input)})${input.customC !== undefined ? ' [manuel]' : ' [tablo]'}`,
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
      detail: `W = (Vnet/S) × C/(100−C) × F = (${f(r.vNet)}/${f(r.S, 4)}) × ${r.designC}/${f(100 - r.designC)} × ${f(r.altitudeFactor, 3)} = ${f(r.agentKg ?? 0)} kg`,
    });
  } else if (gas.category === 'co2') {
    const deep = isCo2Deep(input.hazard);
    const add = (title: string, detail: string) => steps.push({ no: steps.length + 1, title, detail });
    const volumes = r.co2Volumes ?? [];
    add(
      deep ? 'Tablo miktarı (NFPA 12 Tablo 5.4.2.1)' : 'Flooding factor (NFPA 12 Tablo 5.3.3(b))',
      volumes
        .map(
          (v) => `${v.label}: max(${f(v.volumeM3)} m³ × ${f(v.q, 3)} kg/m³, min ${f(v.minKg, 1)} kg) = ${f(v.kg)} kg`,
        )
        .join(' · '),
    );
    const conversion = r.materialConversionFactor ?? 1;
    const tableKg = volumes.reduce((sum, v) => sum + v.kg, 0);
    add(
      deep ? 'CO₂ temel miktarı' : 'CO₂ temel miktarı (NFPA 12 §5.3.4)',
      `W_temel = ${f(tableKg)} × ${f(conversion, 3)} (C = %${r.designC}) = ${f(r.baseAgentKg ?? 0)} kg`,
    );
    if ((r.openingCompKg ?? 0) > 0) {
      add(
        `Açıklık telafisi (NFPA 12 ${deep ? '§5.4.4.1' : '§5.3.5.1'} / A.5.5.2)`,
        `R = 60·C·ρ·A·√(2g(ρ1−ρ2)h/ρ1) = ${f(r.openingLossKgPerMin ?? 0)} kg/dk × ${r.holdTimeUsedMin ?? 1} dk = ${f(r.openingCompKg ?? 0)} kg`,
      );
    }
    if ((r.ventCompKg ?? 0) > 0) {
      add(
        'Havalandırma telafisi (NFPA 12 §5.3.5.2)',
        `W_vent = Q × t_deşarj ÷ hacim faktörü × dönüşüm = ${f(r.ventCompKg ?? 0)} kg`,
      );
    }
    add(
      'Toplam CO₂ miktarı',
      `W = (${f(r.baseAgentKg ?? 0)}${
        (r.compensationKg ?? 0) > 0 ? ` + ${f(r.compensationKg ?? 0)} telafi` : ''
      }) × ${f(r.temperatureFactor ?? 1, 3)} (sıcaklık, §5.3.5.4) = ${f(r.agentKg ?? 0)} kg`,
    );
    if (r.firstTwoMinKg !== undefined) {
      add(
        'Deşarj hızı koşulu (NFPA 12 §5.5.2.3)',
        `İlk 2 dakikada %30 konsantrasyon için en az ≈ ${f(r.firstTwoMinKg)} kg; tasarım C'ye en geç 7 dakikada ulaşılmalı`,
      );
    }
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
      detail: `m = (Vnet/S) × ln(100/(100−C)) × F = (${f(r.vNet)}/${f(r.S ?? 0, 4)}) × ln(100/${f(100 - r.designC)}) × ${f(r.altitudeFactor, 3)} = ${f(r.agentKg ?? 0)} kg`,
    });
  }

  if (r.achieved) {
    const a = r.achieved;
    const unit = gas.category === 'inert' ? 'm³' : 'kg';
    const source =
      a.cylinders === null ? `${f(a.installed)} ${unit}` : `${a.cylinders} tüp, toplam ${f(a.installed)} ${unit}`;
    steps.push({
      no: steps.length + 1,
      title: 'Kurulu gazla ulaşılan konsantrasyon',
      detail: `${source}: ${input.tempC} °C'de %${f(a.atMinTemp)}, ${a.maxTempC} °C'de %${f(a.atMaxTemp)}`,
    });
  }

  if (r.o2After !== null) {
    const c = r.achieved?.atMaxTemp ?? r.designC;
    steps.push({
      no: steps.length + 1,
      title: 'Deşarj sonrası oksijen (O₂)',
      detail: `O₂ = 20.9 × (100−C)/100 = 20.9 × ${f(100 - c)}/100 = %${f(r.o2After)}`,
    });
  }

  if (r.dischargeTimeS !== undefined && r.ventAreaM2 !== undefined) {
    steps.push({
      no: steps.length + 1,
      title: r.ventBasis === 'sematik' ? 'Deşarj süresi ve tahliye kapağı (şematik)' : 'Deşarj süresi ve tahliye alanı',
      detail: `t = ${r.dischargeTimeS} s · ${ventStep(input, r)}`,
    });
  }

  if (r.holdTime) {
    const t = r.holdTime;
    steps.push({
      no: steps.length + 1,
      title: 'Tutma süresi (ISO 14520-1 Ek E)',
      detail:
        `Korunan yükseklik ${input.protectedHeightM ?? 0} m, süre sonunda en az %${f(t.minC)}, ` +
        `${t.model === 'karisim' ? 'karışan hava' : 'inen arayüz'} modeli → ` +
        (t.minutes === null ? '' : `t = ${f(t.minutes, 1)} dk · `) +
        `${t.targetMin} dk için izin verilen kaçak ≤ ${t.maxLeakAreaCm2} cm²`,
    });
  }

  return steps;
}

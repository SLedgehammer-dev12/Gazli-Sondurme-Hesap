import {
  buildCalcSteps,
  holdTimeAdvisory,
  isCo2Deep,
  minHoldTimeMin,
  type CalcInput,
  type CalcStep,
} from '../lib/calc';
import type { OkEvaluation } from '../lib/evaluate';
import { trText } from '../lib/format';
import { formatDecimal } from '../lib/parse';

export function calcSteps(input: CalcInput, ev: OkEvaluation): CalcStep[] {
  return buildCalcSteps(input, ev.gas, ev.result).map((s) => ({
    ...s,
    title: trText(s.title),
    detail: trText(s.detail),
  }));
}

/** Uyarıların tamamı, hesap adımları ve dayanaklar. */
export default function ResultDetails({ input, ev }: { input: CalcInput; ev: OkEvaluation }) {
  const { gas, result } = ev;
  const steps = calcSteps(input, ev);
  const holdAdvisory = holdTimeAdvisory(input.sealing ?? 'orta', input.holdTimeMin ?? 10, minHoldTimeMin(input.hazard));

  return (
    <>
      <code className="formula">{result.formula}</code>
      {result.S !== null && (
        <p className="muted">
          Özgül hacim S = {formatDecimal(result.S)} m³/kg · İrtifa katsayısı F = {formatDecimal(result.altitudeFactor)}
        </p>
      )}
      {result.co2Volumes !== undefined && (
        <p className="muted">
          CO₂ flooding factor q ={' '}
          {result.co2Volumes
            .map((v) => `${formatDecimal(v.q)} kg/m³${result.co2Volumes!.length > 1 ? ` (${v.label})` : ''}`)
            .join(', ')}{' '}
          (NFPA 12 {isCo2Deep(input.hazard) ? 'Tablo 5.4.2.1' : 'Tablo 5.3.3(b)'})
          {result.materialConversionFactor !== undefined &&
            result.materialConversionFactor !== 1 &&
            ` · malzeme dönüşüm faktörü = ${formatDecimal(result.materialConversionFactor)}`}
          {(result.temperatureFactor ?? 1) !== 1 && ` · sıcaklık faktörü = ${formatDecimal(result.temperatureFactor!)}`}
        </p>
      )}
      {(result.compensationKg ?? 0) > 0 && (
        <p className="muted">
          CO₂ telafi: temel {formatDecimal(result.baseAgentKg!)} kg
          {(result.openingCompKg ?? 0) > 0 && ` + açıklık ${formatDecimal(result.openingCompKg!)} kg`}
          {(result.ventCompKg ?? 0) > 0 && ` + havalandırma ${formatDecimal(result.ventCompKg!)} kg`}
          {(result.temperatureFactor ?? 1) !== 1 && ` × ${formatDecimal(result.temperatureFactor!)} (sıcaklık)`}
          {` = ${formatDecimal(result.agentKg!)} kg`}
        </p>
      )}
      {(result.vBreakdown.floor > 0 || result.vBreakdown.ceil > 0) && (
        <>
          <p className="muted">
            Hacim dökümü: mahal {formatDecimal(result.vBreakdown.room)} m³
            {result.vBreakdown.floor > 0 && ` + döşeme ${formatDecimal(result.vBreakdown.floor)} m³`}
            {result.vBreakdown.ceil > 0 && ` + tavan ${formatDecimal(result.vBreakdown.ceil)} m³`}
          </p>
          <p className="muted">
            Not: korumalı her boşluk için ayrı nozul zonu gerekir; deşarj süresi ve dağılım üretici onayına tabidir.
          </p>
        </>
      )}
      {((input.floorVoid && !input.floorVoid.protected) || (input.ceilingVoid && !input.ceilingVoid.protected)) && (
        <p className="muted">Not: korunmayan boşluk gaz almaz; 3D'de bu boşluğa boru ve nozul çizilmez.</p>
      )}
      {gas.category === 'co2' && (
        <p className="warnbox">
          <b>CO₂ güvenlik:</b> Toplam taşkın CO₂ insan için ölümcüldür; insanlı mahalde yeni sistem kurulamaz (NFPA 12
          §4.1.1; istisnalar §4.1.1.1–.5). Kapatılamayan açıklık/ventilasyon payı eklenir; uzatılmış deşarj sisteminin
          tasarımı bu ön hesapta yer almaz.
        </p>
      )}

      <p className="muted">
        Deşarj süresi (şematik): {result.dischargeTimeS} s · Tahliye kapağı (şematik): ≈{' '}
        {formatDecimal(result.ventAreaM2!)} m² — EN ISO 21805 / NFPA 2001 §7.4'e göre doğrulayın.
      </p>
      <p className={`safety ${holdAdvisory.level}`}>{holdAdvisory.message}</p>
      <div className="steps">
        <h3>Hesap adımları</h3>
        <ol>
          {steps.map((s) => (
            <li key={s.no}>
              <b>{s.title}</b>
              <code>{s.detail}</code>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

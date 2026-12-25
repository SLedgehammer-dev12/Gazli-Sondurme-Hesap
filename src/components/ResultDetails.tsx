import {
  buildCalcSteps,
  climateImpact,
  holdTimeAdvisory,
  isCo2Deep,
  minHoldTimeMin,
  type CalcInput,
  type CalcResult,
  type CalcStep,
  type GasDef,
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

/** Kapı fanı ölçümüyle süre ve izin verilen kaçak. */
export function holdTimeText(result: CalcResult): string | null {
  const t = result.holdTime;
  if (!t) return null;
  if (t.maxLeakAreaCm2 === 0) return 'Korunan nokta mahalin en üstünde: gaz bu yükseklikte tutulamaz.';
  const limit = `${formatDecimal(t.targetMin)} dk için izin verilen eşdeğer kaçak alanı en çok ${t.maxLeakAreaCm2} cm²`;
  if (t.minutes === null) return `${limit}. Kapı fanı testiyle ölçün.`;
  return `Tahmini tutma süresi ${formatDecimal(t.minutes)} dk, hedef ${formatDecimal(t.targetMin)} dk. ${limit}.`;
}

export const holdTimeFails = ({ holdTime: t }: CalcResult) =>
  !!t && (t.maxLeakAreaCm2 === 0 || (t.minutes !== null && t.minutes < t.targetMin));

function HoldTimeNote({ result }: { result: CalcResult }) {
  const text = holdTimeText(result);
  if (!text) return null;
  const level = holdTimeFails(result) ? 'risk' : result.holdTime?.minutes == null ? 'uyari' : 'ok';
  return (
    <p className={`safety ${level}`}>
      {text} ISO 14520-1 Ek E ön hesabı; fark basıncı sıfır varsayılır, sahadaki testin yerine geçmez.
    </p>
  );
}

export const ventTitle = (r: CalcResult) => (r.ventBasis === 'sematik' ? 'Tahliye kapağı (şematik)' : 'Tahliye alanı');

/** Boşalırken hem eksi hem artı basınç oluşturan gazlar (FIA basınç tahliyesi kılavuzu). */
const TWO_WAY_PRESSURE = ['FK-5-1-12', 'HFC-125', 'HFC-227ea'];

/** Tahliye alanı, dayanağı ve eksik bilgisi. */
export function ventText(input: CalcInput, gas: GasDef, r: CalcResult): string {
  const area = `${formatDecimal(r.ventAreaM2 ?? 0)} m²`;
  if (r.ventBasis === 'nfpa12') return `${area} (NFPA 12 §5.6.2)`;
  if (r.ventBasis === 'debi') {
    return `${area} net serbest alan (en yüksek debi ${formatDecimal(r.peakFlowKgS ?? 0)} kg/s, ${formatDecimal(input.enclosurePa ?? 0)} Pa). Ön hesaptır; EN ISO 21805'e göre doğrulayın, panjur kaybını ekleyin`;
  }
  const base = `≈ ${area}, EN ISO 21805'e göre doğrulayın`;
  if (gas.category === 'inert') return `${base}. Mahalin basınç dayanımı ve en yüksek debi girilirse alan hesaplanır`;
  return TWO_WAY_PRESSURE.includes(gas.id)
    ? `${base}. Bu gaz hem eksi hem artı basınç oluşturur; kapak iki yönde de açılmalıdır`
    : base;
}

/** Kurulu gazın çevre etkisi ve sızıntı kontrol aralığı. */
export function climateText(gas: GasDef, result: CalcResult): string {
  const gwp = gas.id === 'FK-5-1-12' ? "1'den küçük" : formatDecimal(gas.gwp);
  const base = `Küresel ısınma değeri: ${gwp}${gas.odp ? `, ozon tüketme değeri: ${formatDecimal(gas.odp)}` : ''} (NFPA 2001:2025 Tablo A.4.6)`;
  const kg = gas.category === 'halocarbon' ? (result.achieved?.installed ?? 0) : 0;
  if (kg === 0 || gas.gwp <= 1) return `${base}.`;
  const c = climateImpact(gas, kg);
  const total = `${base}. Kurulu ${formatDecimal(kg)} kg gaz ${formatDecimal(c.tonnesCo2e)} ton CO₂ eşdeğeridir`;
  if (!gas.id.startsWith('HFC-')) return `${total}.`;
  if (!c.leakCheck) return `${total}; 5 tonun altında olduğu için periyodik sızıntı kontrolü gerekmez.`;
  return (
    `${total}. Sızıntı kontrolü en geç ${c.leakCheck.months} ayda bir, kaçak algılama sistemi varsa ${c.leakCheck.withDetection} ayda bir` +
    ` (Florlu Sera Gazlarına İlişkin Yönetmelik md. 13).${c.detectionRequired ? ' Kaçak algılama sistemi zorunludur.' : ''}`
  );
}

function ClimateNote({ gas, result }: { gas: GasDef; result: CalcResult }) {
  if (gas.category === 'co2') return null;
  return <p className="muted">{climateText(gas, result)}</p>;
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
        Deşarj süresi: en çok {result.dischargeTimeS} s · {ventTitle(result)}: {ventText(input, gas, result)}
      </p>
      <HoldTimeNote result={result} />
      {result.holdTime?.minutes == null && <p className={`safety ${holdAdvisory.level}`}>{holdAdvisory.message}</p>}
      <ClimateNote gas={gas} result={result} />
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

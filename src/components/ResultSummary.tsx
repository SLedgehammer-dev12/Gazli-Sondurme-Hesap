import type { CalcInput } from '../lib/calc';
import { verdict, type Evaluation } from '../lib/evaluate';
import { formatDecimal } from '../lib/parse';
import { holdTimeFails, holdTimeText } from './ResultDetails';

export interface FieldProblem {
  id: string;
  message: string;
}

/** Hatalı alana gider; alan kapalı bir bölümdeyse bölümü açar. */
function goToField(id: string) {
  const el = document.getElementById(id);
  el?.closest('details')?.setAttribute('open', '');
  el?.scrollIntoView?.({ block: 'center' });
  el?.focus({ preventScroll: true });
}

interface Props {
  input: CalcInput;
  ev: Evaluation;
  problems: FieldProblem[];
  canSave: boolean;
  maxScenarios: number;
  onSave: () => void;
  onPrint: () => void;
}

/** Girdilerin yanında sabit duran sonuç: güvenlik durumu, miktar, tüp adedi. */
export default function ResultSummary({ input, ev, problems, canSave, maxScenarios, onSave, onPrint }: Props) {
  if (problems.length > 0 || !ev.ok) {
    return (
      <section id="sec4" className="card result">
        <h2>Sonuç</h2>
        <div className="error" role="alert">
          {problems.length > 0 ? (
            <>
              <p>Geçersiz giriş. Düzeltilince sonuç geri gelir:</p>
              {problems.map((p) => (
                <button key={p.id} type="button" className="ghost small" onClick={() => goToField(p.id)}>
                  {p.message}
                </button>
              ))}
            </>
          ) : (
            !ev.ok && <p>{ev.error}</p>
          )}
        </div>
      </section>
    );
  }

  const { result, gas } = ev;
  const v = verdict(result);
  return (
    <section id="sec4" className="card result" tabIndex={-1}>
      <h2 className="sr-only">Sonuç</h2>
      <div className="resulthead">
        <p className={`verdict ${result.safety.level}`}>
          <span aria-hidden="true">{v.icon}</span>
          {v.text}
        </p>
        <div className="btnrow">
          <button type="button" className="small" onClick={onSave} disabled={!canSave}>
            Senaryoyu kaydet
          </button>
          <button type="button" onClick={onPrint} className="ghost small">
            PDF / yazdır
          </button>
        </div>
      </div>
      <div className="kpi" aria-live="polite">
        <div className="main">
          <small>Gerekli gaz</small>
          <b>{ev.amount}</b>
          {gas.category === 'inert' && result.agentKg !== null && <small>≈ {formatDecimal(result.agentKg)} kg</small>}
        </div>
        <div className="main">
          <small>Tüp</small>
          <b>{ev.count} adet</b>
          <small>{ev.cylinder.label}</small>
        </div>
        {result.achieved && (
          <div>
            <small>Ulaşılan C ({formatDecimal(result.achieved.maxTempC)} °C)</small>
            <b>%{formatDecimal(result.achieved.atMaxTemp)}</b>
            <small>
              {formatDecimal(input.tempC)} °C'de %{formatDecimal(result.achieved.atMinTemp)}
            </small>
          </div>
        )}
        {result.o2After !== null && (
          <div>
            <small>Deşarj sonrası O₂</small>
            <b>%{formatDecimal(result.o2After)}</b>
          </div>
        )}
        <div>
          <small>Tasarım C</small>
          <b>%{formatDecimal(result.designC)}</b>
        </div>
        <div>
          <small>Net hacim</small>
          <b>{formatDecimal(result.vNet)} m³</b>
        </div>
      </div>
      <ul className={`safety ${result.safety.level}`}>
        {result.safety.messages.map((m, i) => (
          <li key={i}>{m}</li>
        ))}
      </ul>
      {holdTimeFails(result) && (
        <p className="safety risk" style={{ marginTop: 10 }}>
          {holdTimeText(result)}
        </p>
      )}
      {!canSave && (
        <p className="fieldwarn">
          {maxScenarios} senaryo sınırına ulaşıldı. Yenisini kaydetmek için Senaryolar sekmesinden birini silin.
        </p>
      )}
    </section>
  );
}

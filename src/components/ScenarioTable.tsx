import { hazardLabel, type CalcInput } from '../lib/calc';
import { gasList } from '../data/validate';
import { evaluate, verdict } from '../lib/evaluate';
import { formatDecimal } from '../lib/parse';
import type { Scenario } from '../store/useStore';

/** Sonuç sütunları; ekrandaki ve rapordaki karşılaştırma aynı hücreleri kullanır. */
export function ResultCells({ input }: { input: CalcInput }) {
  if (!gasList.some((g) => g.id === input.gasId)) return <td colSpan={5}>Gaz tanımı bulunamadı: {input.gasId}</td>;
  const ev = evaluate(input);
  if (!ev.ok) return <td colSpan={5}>Hesap hatası: {ev.error}</td>;
  const { result } = ev;
  const v = verdict(result);
  return (
    <>
      <td>{ev.amount}</td>
      <td>
        {ev.count} × {ev.cylinder.label}
      </td>
      <td>%{formatDecimal(result.designC)}</td>
      <td>{result.achieved ? `%${formatDecimal(result.achieved.atMaxTemp)}` : '—'}</td>
      <td>
        <span className={`chip ${result.safety.level}`}>
          {v.icon} {v.short}
        </span>
      </td>
    </>
  );
}

export function ResultHeadCells() {
  return (
    <>
      <th scope="col">Gerekli gaz</th>
      <th scope="col">Tüp</th>
      <th scope="col">Tasarım C</th>
      <th scope="col">Ulaşılan C</th>
      <th scope="col">İnsan güvenliği</th>
    </>
  );
}

interface Props {
  current: CalcInput | null;
  scenarios: Scenario[];
  onLoad: (id: number) => void;
  onRemove: (id: number) => void;
}

export default function ScenarioTable({ current, scenarios, onLoad, onRemove }: Props) {
  if (scenarios.length === 0) {
    return <p className="muted">Henüz kayıt yok. Farklı gaz, standart veya ölçü deneyip “Senaryoyu kaydet”e basın.</p>;
  }
  return (
    <div className="tablewrap">
      <table className="compare">
        <thead>
          <tr>
            <th scope="col">Senaryo</th>
            <ResultHeadCells />
            <th scope="col">
              <span className="sr-only">İşlem</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {current && (
            <tr className="selected">
              <th scope="row">
                Şu anki giriş
                <small>
                  {current.gasId}, {hazardLabel(current.standard, current.hazard)}
                </small>
              </th>
              <ResultCells input={current} />
              <td />
            </tr>
          )}
          {scenarios.map((s) => (
            <tr key={s.id}>
              <th scope="row">{s.label}</th>
              <ResultCells input={s.input} />
              <td>
                <div className="rowactions">
                  <button className="ghost small" type="button" onClick={() => onLoad(s.id)}>
                    Yükle
                  </button>
                  <button className="ghost small" type="button" onClick={() => onRemove(s.id)}>
                    Sil
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

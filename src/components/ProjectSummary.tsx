import { hazardLabel } from '../lib/calc';
import { evaluate } from '../lib/evaluate';
import { formatDecimal } from '../lib/parse';
import type { Room } from '../store/useStore';
import { ResultCells, ResultHeadCells } from './ScenarioTable';

interface Total {
  key: string;
  gas: string;
  cylinder: string;
  fill: string;
  count: number;
}

/** Aynı gaz, tüp ve dolumdaki tüpleri toplar. Sonucu olmayan mahaller ayrıca döner. */
export function projectTotals(rooms: Room[]): { totals: Total[]; missing: string[] } {
  const totals = new Map<string, Total>();
  const missing: string[] = [];
  for (const room of rooms) {
    const ev = evaluate(room.input);
    if (!ev.ok) {
      missing.push(room.name);
      continue;
    }
    const key = `${ev.gas.id}|${ev.cylinder.id}|${ev.fill}`;
    const old = totals.get(key);
    totals.set(key, {
      key,
      gas: ev.gas.name,
      cylinder: ev.cylinder.label,
      fill: `${formatDecimal(ev.fill)} ${ev.cylinder.unit}`,
      count: (old?.count ?? 0) + ev.count,
    });
  }
  return { totals: [...totals.values()], missing };
}

/** Projedeki bütün mahaller ve toplam tüp dökümü; ekranda ve raporda aynı içerik. */
export default function ProjectSummary({ rooms, onSelect }: { rooms: Room[]; onSelect?: (id: number) => void }) {
  const { totals, missing } = projectTotals(rooms);
  return (
    <>
      <div className="tablewrap">
        <table className="compare report-table">
          <thead>
            <tr>
              <th scope="col">Mahal</th>
              <ResultHeadCells />
            </tr>
          </thead>
          <tbody>
            {rooms.map((r) => (
              <tr key={r.id}>
                <th scope="row">
                  {onSelect ? (
                    <button type="button" className="linklike" onClick={() => onSelect(r.id)}>
                      {r.name || 'Adsız mahal'}
                    </button>
                  ) : (
                    r.name || 'Adsız mahal'
                  )}
                  <small>
                    {r.input.gasId}, {hazardLabel(r.input.standard, r.input.hazard)}
                  </small>
                </th>
                <ResultCells input={r.input} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Toplam tüp</h3>
      <table className="compare report-table">
        <thead>
          <tr>
            <th scope="col">Gaz</th>
            <th scope="col">Tüp</th>
            <th scope="col">Tüp başına</th>
            <th scope="col">Adet</th>
          </tr>
        </thead>
        <tbody>
          {totals.map((t) => (
            <tr key={t.key}>
              <td>{t.gas}</td>
              <td>{t.cylinder}</td>
              <td>{t.fill}</td>
              <td>
                <b>{t.count}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        Her mahalin kendi tüp grubu olduğu varsayılır; yönlendirme vanalı ortak tüp grubu ve yedek tüp hesaplanmaz.
        {missing.length > 0 && ` Toplama girmeyen mahaller: ${missing.join(', ')}.`}
      </p>
    </>
  );
}

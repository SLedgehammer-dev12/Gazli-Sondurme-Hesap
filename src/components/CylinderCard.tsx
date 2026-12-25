import { cylinderCount, type CalcInput } from '../lib/calc';
import type { Evaluation } from '../lib/evaluate';
import { formatDecimal } from '../lib/parse';
import NumberField from './NumberField';

interface Props {
  ev: Evaluation;
  set: (p: Partial<CalcInput>) => void;
}

/** Tüp tipi doğrudan adet tablosundan seçilir. Hatalı dolumda da düzeltilebilir kalır. */
export default function CylinderCard({ ev, set }: Props) {
  const { gas, fill, cylinder: cylSelected } = ev;
  const cylCount = ev.ok ? ev.count : 0;
  /** Aynı tüp sayısıyla tasarım miktarını karşılayan en az dolum (kg, yukarı yuvarlı). */
  const minFill = ev.ok && cylCount > 0 ? Math.ceil((ev.needed / cylCount) * 100 - 1e-6) / 100 : 0;
  const countFor = (id: string, capacity: number) =>
    ev.ok ? cylinderCount(ev.needed, id === cylSelected.id ? fill : capacity) : null;

  return (
    <section id="sec3" className="card">
      <h2>3 · Tüp</h2>
      <table className="cyl">
        <thead>
          <tr>
            <th scope="col">Tüp tipi</th>
            <th scope="col">Tam dolum</th>
            <th scope="col">Adet</th>
          </tr>
        </thead>
        <tbody>
          {ev.options.map((c) => (
            <tr key={c.id} className={c.id === cylSelected.id ? 'selected' : undefined}>
              <td>
                <label className="check">
                  <input
                    type="radio"
                    name="cylinder"
                    checked={c.id === cylSelected.id}
                    onChange={() => set({ cylinderId: c.id })}
                  />
                  {c.label}
                </label>
              </td>
              <td>
                {formatDecimal(c.capacity)} {c.unit}
              </td>
              <td>
                <b>{countFor(c.id, c.capacity) ?? '—'}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {gas.category === 'halocarbon' && (
        <NumberField
          label="Tüp başına dolum (kg)"
          value={fill}
          min={0.01}
          hint={`Boşsa tam kapasite (${formatDecimal(cylSelected.capacity)} kg).${cylCount > 0 ? ` ${cylCount} tüpte en az ${formatDecimal(minFill)} kg yeterlidir; üreticinin izin verdiği dolum aralığını kontrol edin.` : ''}`}
          onChange={(v) => set({ fillKg: v })}
          onClear={() => set({ fillKg: undefined })}
        />
      )}
    </section>
  );
}

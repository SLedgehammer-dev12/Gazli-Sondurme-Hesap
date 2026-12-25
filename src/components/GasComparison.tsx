import { gasesForStandard, hazardText, type CalcInput, type GasDef } from '../lib/calc';
import { gasList } from '../data/validate';
import { evaluate } from '../lib/evaluate';
import { formatDecimal } from '../lib/parse';
import { ResultCells, ResultHeadCells } from './ScenarioTable';

/** Aynı mahalin başka gazla girdisi. Gaza özel seçimler (elle C, dolum) taşınmaz, tablo değeri kullanılır. */
export function inputForGas(input: CalcInput, gas: GasDef): CalcInput {
  return gas.id === input.gasId ? input : { ...input, gasId: gas.id, customC: undefined, fillKg: undefined };
}

/** Kurulu gazın CO₂ eşdeğeri (ton); gaz atmosfer kaynaklıysa 0. */
function climateTonnes(input: CalcInput, gas: GasDef): string {
  const ev = evaluate(input);
  const kg = ev.ok && gas.category === 'halocarbon' ? ev.result.achieved?.installed : undefined;
  if (gas.category === 'inert') return '0';
  return kg === undefined ? '—' : formatDecimal(Math.round((kg * gas.gwp) / 100) / 10);
}

/** Seçili mahal için standardın kapsadığı bütün gazlar yan yana. */
export default function GasComparison({ input, onSelect }: { input: CalcInput; onSelect: (gasId: string) => void }) {
  const gases = gasesForStandard(gasList, input.standard);
  if (gases.length < 2) return <p className="muted">Bu standart tek gazı kapsar; karşılaştırılacak başka gaz yok.</p>;
  return (
    <>
      <div className="tablewrap">
        <table className="compare">
          <thead>
            <tr>
              <th scope="col">Gaz</th>
              <ResultHeadCells />
              <th scope="col">CO₂ eşdeğeri (ton)</th>
              <th scope="col">
                <span className="sr-only">İşlem</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {gases.map((gas) => {
              const own = inputForGas(input, gas);
              const ev = evaluate(own);
              const active = gas.id === input.gasId;
              return (
                <tr key={gas.id} className={active ? 'selected' : undefined}>
                  <th scope="row">
                    {gas.name}
                    {ev.ok && own.customC !== undefined && <small>Konsantrasyon elle girildi</small>}
                    {ev.ok && own.customC === undefined && !ev.result.designVerified && (
                      <small>Tasarım değeri doğrulanmadı</small>
                    )}
                  </th>
                  <ResultCells input={own} />
                  <td>{climateTonnes(own, gas)}</td>
                  <td>
                    {active ? (
                      'Seçili'
                    ) : (
                      <button type="button" className="ghost small" onClick={() => onSelect(gas.id)}>
                        Bu gazı seç
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted">
        {input.standard}, {hazardText(input)}. Diğer gazlarda standardın tasarım değeri ve tam dolu tüp kullanılır; tüp
        tipi değiştikçe adet ve ulaşılan konsantrasyon değişir. Fiyat, onay belgesi ve üretici bulunurluğu burada
        yoktur.
      </p>
    </>
  );
}

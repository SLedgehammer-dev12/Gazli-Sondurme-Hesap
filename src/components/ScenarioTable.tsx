import { calculate, selectedCylinder } from '../lib/calc';
import { gasList } from '../data/validate';
import { trText } from '../lib/format';

export default function ScenarioCard({
  s,
  onRemove,
  onLoad,
}: {
  s: { id: number; label: string; input: Parameters<typeof calculate>[0] };
  onRemove: () => void;
  onLoad: () => void;
}) {
  const gas = gasList.find((g) => g.id === s.input.gasId);
  let text = '';
  try {
    if (!gas) throw new Error(`gaz tanımı bulunamadı (${s.input.gasId})`);
    const r = calculate(s.input, gas, selectedCylinder(s.input, gas).fill);
    const reached = r.achieved ? ` · ${r.achieved.maxTempC} °C'de %${r.achieved.atMaxTemp}` : '';
    text =
      gas.category === 'inert'
        ? `${r.agentM3} m³ (≈${r.agentKg} kg) · C %${r.designC}${reached} · O₂ %${r.o2After}`
        : `${r.agentKg} kg · C %${r.designC}${reached}`;
  } catch (e) {
    text = `hesap hatası: ${(e as Error).message}`;
  }
  return (
    <div className="scenario">
      <b>{s.label}</b>
      <span>{trText(text)}</span>
      <div className="btnrow">
        <button className="ghost small" type="button" onClick={onLoad}>
          Yükle
        </button>
        <button className="ghost small" type="button" onClick={onRemove}>
          Sil
        </button>
      </div>
    </div>
  );
}

import { co2MaterialList, gasList } from '../data/validate';
import {
  designTrace,
  designValue,
  fuelOptions,
  gasesForStandard,
  hazardsForStandard,
  INERTING,
  OTHER_FUEL,
  type CalcInput,
  type GasDef,
  type StandardId,
} from '../lib/calc';
import { trText } from '../lib/format';
import { formatDecimal } from '../lib/parse';
import NumberField from './NumberField';

export const STANDARDS = [
  { id: 'NFPA2001', title: 'NFPA 2001', desc: 'Clean Agent Fire Extinguishing Systems' },
  { id: 'EN15004', title: 'EN 15004', desc: 'Gazlı söndürme – tasarım, montaj, bakım (ISO 14520 uyarlaması)' },
  { id: 'ISO14520', title: 'ISO 14520', desc: 'Gaseous fire-extinguishing systems – uluslararası çerçeve' },
  { id: 'NFPA12', title: 'NFPA 12', desc: 'Carbon Dioxide Extinguishing Systems' },
] as const;

const STD_GUIDE: Partial<Record<StandardId, string>> = {
  NFPA2001: "NFPA 2001'e göre tasarım konsantrasyonları",
  EN15004: "EN 15004-1'e göre tasarım konsantrasyonları",
  ISO14520: "ISO 14520-1'e göre tasarım konsantrasyonları",
  NFPA12: "NFPA 12'ye göre CO₂ tasarım konsantrasyonları",
};

/** Gazın seçili standarttaki bölüm referansı. */
export function gasRef(g: GasDef, s: StandardId): string {
  if (s === 'EN15004') return g.enPart;
  if (s === 'ISO14520') return g.isoPart ?? 'ISO 14520';
  if (s === 'NFPA12') return 'NFPA 12';
  return 'NFPA 2001';
}

interface Props {
  input: CalcInput;
  gas: GasDef;
  set: (p: Partial<CalcInput>) => void;
  setStandard: (s: StandardId) => void;
}

/** Standart, tehlike sınıfı, gaz ve tasarım konsantrasyonu. */
export default function GasCard({ input, gas, set, setStandard }: Props) {
  const coveredGases = gasesForStandard(gasList, input.standard);
  const stdHazards = hazardsForStandard(input.standard);
  const design = designValue(input, gas);
  const tableC = design?.c ?? null;
  const traceRaw = designTrace(input, gas);
  const trace = traceRaw === null ? null : trText(traceRaw);
  /** Seçeneklerde gösterilen otomatik C; derin A sınıfında standart değer yoktur. */
  const hazardC = (hazard: string) => {
    if (hazard === INERTING) return 'C yakıta göre';
    const c = designValue({ ...input, hazard, fuel: undefined, energizedAbove480V: undefined }, gas)?.c;
    return c == null ? 'C test/üretici verisiyle' : `C %${formatDecimal(c)}`;
  };

  const inerting = input.hazard === INERTING;
  const fuels = fuelOptions(gas, input.standard, input.hazard);

  return (
    <section id="sec1" className="card">
      <h2>1 · Standart ve gaz</h2>
      <div className="stdcards" role="radiogroup" aria-label="Standart">
        {STANDARDS.map((s) => (
          <label key={s.id} className={`stdcard${input.standard === s.id ? ' active' : ''}`}>
            <input
              type="radio"
              name="standard"
              value={s.id}
              checked={input.standard === s.id}
              onChange={() => setStandard(s.id)}
            />
            <span>
              <b>{s.title}</b> <small>{gasesForStandard(gasList, s.id).length} gaz</small>
            </span>
          </label>
        ))}
      </div>
      <p className="muted">{STANDARDS.find((s) => s.id === input.standard)?.desc}</p>
      <label className="field">
        <span>Tehlike sınıfı — {STD_GUIDE[input.standard]}</span>
        <select value={input.hazard} onChange={(e) => set({ hazard: e.target.value })}>
          {stdHazards.map((h) => (
            <option key={h.id} value={h.id}>
              {h.label} — {hazardC(h.id)}
            </option>
          ))}
        </select>
        <small>{trText(stdHazards.find((h) => h.id === input.hazard)?.desc ?? '')}</small>
      </label>
      {input.hazard === 'A-derin' && (
        <p className="warnbox">
          Derin/köz yangını: yüksek konsantrasyon <b>ve uzatılmış bekleme süresi</b> gerekir; bazı gazlarda kısıtlıdır.
          Sistem tek başına yetersiz kalabilir – üretici onayı ve ek test gerekir.
        </p>
      )}
      {(input.standard === 'EN15004' || input.standard === 'ISO14520') && (
        <p className="muted">
          Not: EN 2 ve ISO sınıflandırmasında C sınıfı elektrik değil yanıcı <b>gaz</b> yangınıdır; bunun için “Yanıcı
          gaz veya patlama riski” seçin. Elektrik mahallerinde A – Yüksek risk koşullarını kontrol edin.
        </p>
      )}
      {(input.hazard === 'B' || inerting) && (
        <label className="field">
          <span>Yanıcı madde</span>
          <select
            value={input.fuel ?? ''}
            onChange={(e) => set({ fuel: e.target.value || undefined, customC: undefined })}
          >
            <option value="">{inerting ? 'Seçin' : 'Heptan (standardın referans yakıtı)'}</option>
            {fuels.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label} — %{formatDecimal(f.designC)}
              </option>
            ))}
            {input.fuel !== undefined && input.fuel !== OTHER_FUEL && !fuels.some((f) => f.id === input.fuel) && (
              <option value={input.fuel}>Bu gazda değeri olmayan yakıt</option>
            )}
            <option value={OTHER_FUEL}>Listede yok, C değerini gireceğim</option>
          </select>
          <small>Birden çok yakıt varsa en yüksek değeri vereni seçin.</small>
        </label>
      )}
      {inerting && (
        <p className="warnbox">
          Yanan gaz kaçağını, gaz akışını kesmeden söndürmek patlamaya yol açabilir. Önce gaz beslemesi kesilmelidir.
        </p>
      )}
      {input.standard === 'NFPA2001' && input.hazard === 'C-elektrik' && (
        <label className="check">
          <input
            type="checkbox"
            checked={input.energizedAbove480V ?? false}
            onChange={(e) => set({ energizedAbove480V: e.target.checked || undefined, customC: undefined })}
          />
          480 V üstünde olup boşalma sonrasında da enerjili kalan ekipman var
        </label>
      )}
      <label className="field">
        <span>
          Söndürme gazı ({coveredGases.length} gaz {input.standard} kapsamında)
        </span>
        <select value={input.gasId} onChange={(e) => set({ gasId: e.target.value })}>
          {coveredGases.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name} — {gasRef(g, input.standard)}
            </option>
          ))}
        </select>
        <small>
          {gas.formula} · Mol kütlesi {formatDecimal(gas.molarMass)} g/mol · {gasRef(gas, input.standard)} kapsamında ·{' '}
          {trText({ NFPA2001: gas.sourceNfpa, EN15004: gas.sourceEn }[input.standard as string] ?? gas.source)}
        </small>
      </label>
      {input.standard === 'NFPA2001' && input.hazard === 'A-yuzey' && (
        <label className="field">
          <span>Çalıştırma şekli</span>
          <select
            value={input.actuation ?? 'auto'}
            onChange={(e) => set({ actuation: e.target.value as 'auto' | 'manual', customC: undefined })}
          >
            <option value="auto">Otomatik algılama ve çalıştırma (MEC × 1,2)</option>
            <option value="manual">Yalnız elle çalıştırma (MEC × 1,3)</option>
          </select>
        </label>
      )}
      {gas.category === 'co2' && input.hazard === 'Surface' && (
        <label className="field">
          <span>Yanıcı malzeme (NFPA 12 Tablo 5.3.2.2)</span>
          <select
            value={input.co2Material ?? ''}
            onChange={(e) => set({ co2Material: e.target.value || undefined, customC: undefined })}
          >
            <option value="">Belirtilmedi – asgari %34</option>
            {co2MaterialList.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} — %{formatDecimal(m.designC)}
              </option>
            ))}
          </select>
        </label>
      )}
      {design && !design.verified && input.customC === undefined && design.c !== null && (
        <p className="warnbox">
          <b>DOĞRULANMADI:</b> Değer, seçili standardın kendi tablosundan doğrulanamadı.
          {design.source && ` Değer ${design.source} kaynağından alındı.`} UL/FM listeleme veya üretici verisiyle
          doğrulamadan projede kullanmayın.
        </p>
      )}
      <NumberField
        label={`Tasarım konsantrasyonu C (%) — tablo önerisi %${tableC === null ? '—' : formatDecimal(tableC)}`}
        value={input.customC ?? tableC ?? NaN}
        hint={
          tableC === null
            ? (design?.missing ?? 'Test veya üretici verisindeki C değerini girin')
            : 'Boş bırakılırsa tablo değeri kullanılır; yazılan değer tablonun yerine geçer'
        }
        onChange={(v) => set({ customC: v })}
        onClear={() => set({ customC: undefined })}
      />
      {trace !== null && <p className="muted">İzlenebilirlik: {trace}</p>}
      {input.customC !== undefined && (
        <button type="button" className="ghost small" onClick={() => set({ customC: undefined })}>
          Tablo değerine sıfırla
        </button>
      )}
    </section>
  );
}

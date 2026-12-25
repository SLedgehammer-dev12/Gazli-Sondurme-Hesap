import {
  DEFAULT_LEAK_EXPONENT,
  MAX_ALTITUDE_M,
  MAX_TEMP_C,
  MIN_TEMP_C,
  floorAreaM2,
  minHoldTimeMin,
  round2,
  volumeBreakdown,
  type CalcInput,
  type GasDef,
  type SealingLevel,
  type VoidSpace,
} from '../lib/calc';
import { formatDecimal } from '../lib/parse';
import NumberField from './NumberField';

function VoidEditor({
  label,
  v,
  onChange,
}: {
  label: string;
  v: VoidSpace | undefined;
  onChange: (v: VoidSpace | undefined) => void;
}) {
  return (
    <div className="void">
      <label className="check">
        <input
          type="checkbox"
          checked={!!v}
          onChange={(e) => onChange(e.target.checked ? { heightM: 0.5, protected: true } : undefined)}
        />
        {label} var
      </label>
      {v && (
        <div className="voidrow">
          <NumberField
            label="Yükseklik (m)"
            value={v.heightM}
            min={0}
            usualMax={3}
            onChange={(h) => onChange({ ...v, heightM: h })}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={v.protected}
              onChange={(e) => onChange({ ...v, protected: e.target.checked })}
            />
            Aynı sistemle korunuyor (hesaba katılır)
          </label>
        </div>
      )}
    </div>
  );
}

interface Props {
  name: string;
  /** Tek mahal varsa verilmez. */
  onRemove?: () => void;
  onRename: (name: string) => void;
  input: CalcInput;
  gas: GasDef;
  set: (p: Partial<CalcInput>) => void;
}

/** Mahal: insan bulunması, ölçüler, ortam koşulları, boşluklar ve sızdırmazlık. */
export default function RoomCard({ name, onRename, onRemove, input, gas, set }: Props) {
  const minHold = minHoldTimeMin(input.hazard);
  const gross = volumeBreakdown(input);
  const grossM3 = gross.room + gross.floor + gross.ceil;

  return (
    <section id="sec2" className="card">
      <div className="projecthead">
        <h2>2 · Mahal</h2>
        {onRemove && (
          <button type="button" className="ghost small" onClick={onRemove}>
            Bu mahali sil
          </button>
        )}
      </div>
      <label className="field">
        <span>Mahal adı</span>
        <input type="text" maxLength={120} value={name} onChange={(e) => onRename(e.target.value)} />
      </label>
      <fieldset className="choice">
        <legend>Mahalde insan bulunur mu?</legend>
        {([true, false] as const).map((yes) => (
          <label key={String(yes)} className="check">
            <input
              type="radio"
              name="occupied"
              checked={input.occupied === yes}
              onChange={() => set({ occupied: yes })}
            />
            {yes ? 'Evet' : 'Hayır'}
          </label>
        ))}
        <small className="muted">Güvenlik kontrolünün kurallarını belirler.</small>
      </fieldset>
      <h3>Ölçüler</h3>
      <div className="row3">
        <NumberField label="Uzunluk L (m)" value={input.L} above={0} usualMax={200} onChange={(v) => set({ L: v })} />
        <NumberField label="Genişlik W (m)" value={input.W} above={0} usualMax={200} onChange={(v) => set({ W: v })} />
        <NumberField label="Yükseklik H (m)" value={input.H} above={0} usualMax={30} onChange={(v) => set({ H: v })} />
      </div>
      <label className="field">
        <span>Mahal biçimi</span>
        <select
          value={input.notch ? 'L' : ''}
          onChange={(e) =>
            set({ notch: e.target.value ? { l: round2(input.L / 3), w: round2(input.W / 3) } : undefined })
          }
        >
          <option value="">Dikdörtgen</option>
          <option value="L">L biçimli (bir köşesi eksik)</option>
        </select>
      </label>
      {input.notch && (
        <>
          <div className="row2">
            <NumberField
              label="Eksik köşenin boyu, L yönünde (m)"
              value={input.notch.l}
              above={0}
              problem={input.notch.l >= input.L ? 'uzunluktan küçük olmalı' : null}
              onChange={(l) => set({ notch: { ...input.notch!, l } })}
            />
            <NumberField
              label="Eksik köşenin eni, W yönünde (m)"
              value={input.notch.w}
              above={0}
              problem={input.notch.w >= input.W ? 'genişlikten küçük olmalı' : null}
              onChange={(w) => set({ notch: { ...input.notch!, w } })}
            />
          </div>
          <p className="muted">
            Uzunluk ve genişlik dıştan dışa en büyük ölçülerdir. Taban alanı {formatDecimal(round2(floorAreaM2(input)))}{' '}
            m².
          </p>
        </>
      )}
      <div className="row2">
        <NumberField
          label="Geçirimsiz hacim (m³)"
          value={input.deductM3}
          min={0}
          problem={input.deductM3 >= grossM3 ? `mahal hacminden (${formatDecimal(grossM3)} m³) küçük olmalı` : null}
          hint="Kolon, tank, sabit ekipman"
          onChange={(v) => set({ deductM3: v })}
        />
        <NumberField
          label="Rakım (m)"
          value={input.altitudeM}
          min={0}
          max={MAX_ALTITUDE_M}
          onChange={(v) => set({ altitudeM: v })}
        />
      </div>
      <fieldset className="voids">
        <legend>Yükseltilmiş döşeme ve asma tavan</legend>
        {(input.floorVoid || input.ceilingVoid) && (
          <small className="muted">
            Yükseklik H, döşeme ile asma tavan arasındaki net yüksekliktir. Boşluk yüksekliklerini burada ayrıca girin;
            taban alanı oda ile aynı sayılır.
          </small>
        )}
        <VoidEditor label="Yükseltilmiş döşeme" v={input.floorVoid} onChange={(v) => set({ floorVoid: v })} />
        <VoidEditor label="Asma tavan" v={input.ceilingVoid} onChange={(v) => set({ ceilingVoid: v })} />
      </fieldset>
      <h3>Ortam koşulları</h3>
      <div className="row2">
        <NumberField
          label="En düşük sıcaklık (°C)"
          value={input.tempC}
          min={MIN_TEMP_C}
          max={MAX_TEMP_C}
          hint="gaz miktarını belirler"
          onChange={(v) => set({ tempC: v })}
        />
        <NumberField
          label="En yüksek sıcaklık (°C)"
          value={input.maxTempC ?? input.tempC}
          min={MIN_TEMP_C}
          max={MAX_TEMP_C}
          problem={(input.maxTempC ?? input.tempC) < input.tempC ? 'en düşük sıcaklıktan küçük olamaz' : null}
          hint="insan güvenliği kontrolünü belirler"
          onChange={(v) => set({ maxTempC: v })}
        />
      </div>
      {gas.category === 'co2' && (
        <details className="voids">
          <summary>
            CO₂ açıklık / ventilasyon telafisi <small>(NFPA 12 §5.3.5.1/.2 – yalnız CO₂)</small>
          </summary>
          <p className="muted">
            Kapatılamayan açıklıklar için tasarım konsantrasyonunda 1 dakikalık öngörülen kayıp (A.5.5.2 denklemi; derin
            yangında tutma süresi boyunca), kapatılamayan havalandırma için deşarj süresince taşınan hacim ÷ hacim
            faktörü eklenir. Sıfır = telafi yok.
          </p>
          <div className="row3">
            <NumberField
              label="Kapatılamayan açıklık alanı (m²)"
              value={input.openingAreaM2 ?? 0}
              min={0}
              hint="akış katsayısı dahil etkin alan"
              onChange={(v) => set({ openingAreaM2: v })}
            />
            <NumberField
              label="Açıklık taban kotu (m)"
              value={input.openingHeightM ?? 0}
              min={0}
              hint="h = H − kot; tavan açıklığında kayıp ≈ 0"
              onChange={(v) => set({ openingHeightM: v })}
            />
            <NumberField
              label="Havalandırma debisi (m³/dk)"
              value={input.ventAirflowM3Min ?? 0}
              min={0}
              hint="kapatılamayan/kapatılmayan sistem debisi"
              onChange={(v) => set({ ventAirflowM3Min: v })}
            />
          </div>
          <NumberField
            label="Mahalin dayanabileceği basınç (Pa)"
            value={input.enclosurePa ?? NaN}
            above={0}
            hint="Girilirse tahliye alanı NFPA 12 §5.6.2 ile hesaplanır; değeri yapı mühendisi verir"
            onChange={(v) => set({ enclosurePa: v })}
            onClear={() => set({ enclosurePa: undefined })}
          />
        </details>
      )}
      {gas.category === 'inert' && (
        <details className="voids">
          <summary>Basınç tahliyesi</summary>
          <p className="muted">
            İkisi de girilirse tahliye alanı hesaplanır. Ortalama debi kullanmayın: boşalmanın başındaki en yüksek debi
            ortalamadan birkaç kat büyük olabilir.
          </p>
          <div className="row2">
            <NumberField
              label="Mahalin dayanabileceği basınç (Pa)"
              value={input.enclosurePa ?? NaN}
              above={0}
              hint="Değeri yapı mühendisi verir"
              onChange={(v) => set({ enclosurePa: v })}
              onClear={() => set({ enclosurePa: undefined })}
            />
            <NumberField
              label="En yüksek debi (saniyede %)"
              value={input.peakFlowPct ?? NaN}
              above={0}
              max={100}
              hint="Kurulu gazın bir saniyede boşalan en büyük payı; üretici akış hesabından"
              onChange={(v) => set({ peakFlowPct: v })}
              onClear={() => set({ peakFlowPct: undefined })}
            />
          </div>
        </details>
      )}
      <h3>Sızdırmazlık ve tutma süresi</h3>

      <label className="field">
        <span>Mahal sızdırmazlığı</span>
        <select value={input.sealing ?? 'orta'} onChange={(e) => set({ sealing: e.target.value as SealingLevel })}>
          <option value="iyi">İyi: ölçülmüş, tüm geçişler kapalı</option>
          <option value="orta">Orta: ölçülmemiş, belirgin açıklık yok</option>
          <option value="zayif">Zayıf: görünür boşluk veya geçiş var</option>
        </select>
      </label>
      <NumberField
        label="Hedef tutma süresi (dk)"
        value={input.holdTimeMin ?? 10}
        min={1}
        hint={`standart minimum ${minHold} dk`}
        onChange={(v) => set({ holdTimeMin: v })}
      />
      {gas.category !== 'co2' && (
        <>
          <NumberField
            label="Korunan en yüksek nokta (m)"
            value={input.protectedHeightM ?? NaN}
            above={0}
            problem={(input.protectedHeightM ?? 0) > input.H ? 'mahal yüksekliğini aşamaz' : null}
            hint="Mahal döşemesinden en yüksek ekipmanın üstüne. Girilirse tutma süresi hesaplanır"
            onChange={(v) => set({ protectedHeightM: v })}
            onClear={() => set({ protectedHeightM: undefined })}
          />
          {input.protectedHeightM !== undefined && (
            <>
              <div className="row2">
                <NumberField
                  label="Ölçülen eşdeğer kaçak alanı (cm²)"
                  value={input.leakAreaCm2 ?? NaN}
                  above={0}
                  hint="Kapı fanı testinden, 10 Pa; boşsa izin verilen kaçak gösterilir"
                  onChange={(v) => set({ leakAreaCm2: v })}
                  onClear={() => set({ leakAreaCm2: undefined })}
                />
                <NumberField
                  label="Kaçak akış üssü n"
                  value={input.leakExponent ?? DEFAULT_LEAK_EXPONENT}
                  min={0.5}
                  max={1}
                  hint="Test raporundan"
                  onChange={(v) => set({ leakExponent: v })}
                />
              </div>
              <label className="field">
                <span>Tutma süresince hava karıştıran cihaz çalışıyor mu?</span>
                <select
                  value={input.airMixing ?? ''}
                  onChange={(e) => set({ airMixing: (e.target.value || undefined) as CalcInput['airMixing'] })}
                >
                  <option value="">Bilinmiyor (kısa olan süre alınır)</option>
                  <option value="hayir">Hayır, klima ve fanlar duruyor</option>
                  <option value="evet">Evet, hava sürekli karışıyor</option>
                </select>
              </label>
            </>
          )}
        </>
      )}
    </section>
  );
}

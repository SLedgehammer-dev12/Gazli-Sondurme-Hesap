import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import {
  buildCalcSteps,
  MAX_ALTITUDE_M,
  MAX_TEMP_C,
  MIN_TEMP_C,
  volumeBreakdown,
  calculate,
  cylinderCount,
  cylinderOptions,
  gasesForStandard,
  hazardsForStandard,
  holdTimeAdvisory,
  designTrace,
  selectedCylinder,
  designValue,
  isCo2Deep,
  minHoldTimeMin,
  type CylinderOption,
  type GasDef,
  type SealingLevel,
  type StandardId,
  type VoidSpace,
} from './lib/calc';
import { formatDecimal } from './lib/parse';
import { trText } from './lib/format';
import type { SectionAxis } from './lib/scene/geometry';
import { MAX_DRAWN_CYLINDERS, type SceneView } from './lib/scene/layout';
import { checkForUpdate, type UpdateInfo } from './lib/update';
import { APP_VERSION } from './lib/version';
import NumberField, { FormValidityContext } from './components/NumberField';
import ReportView from './components/ReportView';
import Toast from './components/Toast';
import { ROOM_LABEL, roomKindForHazard, type RoomKind } from './lib/scene/layout';
import { co2MaterialList } from './data/validate';
import { gasList, MAX_SCENARIOS, useStore } from './store/useStore';
import './index.css';

const Scene3D = lazy(() => import('./components/Scene3D'));

const VIEWS: { id: SceneView; label: string }[] = [
  { id: 'genel', label: 'Genel' },
  { id: 'ic', label: 'İçeriden' },
  { id: 'ust', label: 'Üstten' },
  { id: 'tup', label: 'Tüp odası' },
];

/** 3D modülü çökerse tüm sayfa beyaz ekrana düşmesin diye hata sınırı. */
class SceneErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(err: unknown) {
    console.error('3D sahne hatası:', err);
  }
  override render() {
    if (this.state.failed) {
      return (
        <div className="scenefallback">
          3D önizleme yüklenemedi (ekran kartı/sürücü sorunu olabilir). Hesap sonuçları yukarıda çalışmaya devam eder.{' '}
          <button className="ghost small" onClick={() => this.setState({ failed: false })}>
            Tekrar dene
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

/** Beklenmeyen render hatasında tüm sayfa beyaz ekrana düşmesin. */
class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(err: unknown) {
    console.error('Uygulama hatası:', err);
  }
  override render() {
    if (this.state.failed) {
      return (
        <div className="page">
          <div className="scenefallback">
            Beklenmeyen bir hata oluştu. Girdilerinizi kontrol edip sayfayı yenileyin.
            <button className="ghost small" onClick={() => this.setState({ failed: false })}>
              Tekrar dene
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const STANDARDS = [
  { id: 'NFPA2001', title: 'NFPA 2001', desc: 'Clean Agent Fire Extinguishing Systems' },
  { id: 'EN15004', title: 'EN 15004', desc: 'Gazlı söndürme – tasarım, montaj, bakım (ISO 14520 uyarlaması)' },
  { id: 'ISO14520', title: 'ISO 14520', desc: 'Gaseous fire-extinguishing systems – uluslararası çerçeve' },
  { id: 'NFPA12', title: 'NFPA 12', desc: 'Carbon Dioxide Extinguishing Systems' },
] as const;

/** Yalnız insan güvenliği sonucudur; sistemin uygun olduğu anlamına gelmez. */
const VERDICT = {
  ok: { icon: '✓', text: 'İnsan güvenliği: gaz sınırların içinde' },
  uyari: { icon: '!', text: 'İnsan güvenliği: önlem gerekli' },
  risk: { icon: '✕', text: 'İnsan güvenliği: mahalde insan varken kullanılamaz' },
} as const;

const STD_GUIDE: Partial<Record<StandardId, string>> = {
  NFPA2001: "NFPA 2001'e göre tasarım konsantrasyonları",
  EN15004: "EN 15004-1'e göre tasarım konsantrasyonları",
  ISO14520: "ISO 14520-1'e göre tasarım konsantrasyonları",
  NFPA12: "NFPA 12'ye göre CO₂ tasarım konsantrasyonları",
};

/** Gazın seçili standarttaki bölüm referansı. */
function gasRef(g: GasDef, s: StandardId): string {
  if (s === 'EN15004') return g.enPart;
  if (s === 'ISO14520') return g.isoPart ?? 'ISO 14520';
  if (s === 'NFPA12') return 'NFPA 12';
  return 'NFPA 2001';
}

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

function AppInner() {
  const {
    input,
    set,
    setStandard,
    notices,
    dismissNotices,
    formVersion,
    reset,
    scenarios,
    addScenario,
    removeScenario,
    loadScenario,
    discharged,
    toggleDischarge,
    gasDef,
    undo,
    undoLast,
    dismissUndo,
  } = useStore();
  const gas = gasDef();
  const coveredGases = gasesForStandard(gasList, input.standard);
  const stdHazards = hazardsForStandard(input.standard);

  // Okunamayan alan varsa eski değerle sonuç gösterilmez.
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const reportField = useCallback((fieldId: string, message: string | null) => {
    setFieldErrors((prev) => {
      if ((prev[fieldId] ?? null) === message) return prev;
      const next = { ...prev };
      if (message === null) delete next[fieldId];
      else next[fieldId] = message;
      return next;
    });
  }, []);
  const validity = useMemo(() => ({ report: reportField, formVersion }), [reportField, formVersion]);

  const cylOptions = useMemo(() => cylinderOptions(gas), [gas]);
  const { option: cylSelected, fill } = useMemo(() => selectedCylinder(input, gas), [input, gas]);

  const result = useMemo(() => {
    const invalid = Object.values(fieldErrors);
    if (invalid.length > 0) return { ok: false as const, error: `Geçersiz giriş – ${invalid.join('; ')}` };
    try {
      if (fill > cylSelected.capacity) {
        throw new Error(`Tüp başına dolum, ${cylSelected.label} kapasitesini (${cylSelected.capacity} kg) aşamaz`);
      }
      const value = calculate(input, gas, fill);
      const safety = { ...value.safety, messages: value.safety.messages.map(trText) };
      return { ok: true as const, value: { ...value, safety, formula: trText(value.formula) } };
    } catch (e) {
      return { ok: false as const, error: trText((e as Error).message) };
    }
  }, [input, gas, fill, cylSelected, fieldErrors]);
  const gross = volumeBreakdown(input);
  const grossM3 = gross.room + gross.floor + gross.ceil;
  const needed = result.ok ? (gas.category === 'inert' ? result.value.agentM3! : result.value.agentKg!) : 0;
  const cylCount = result.ok ? cylinderCount(needed, fill) : 0;
  /** Aynı tüp sayısıyla tasarım miktarını karşılayan en az dolum (kg, yukarı yuvarlı). */
  const minFill = cylCount > 0 ? Math.ceil((needed / cylCount) * 100 - 1e-6) / 100 : 0;

  const scenariosFull = scenarios.length >= MAX_SCENARIOS;

  const design = designValue(input, gas);
  const tableC = design?.c ?? null;
  const traceRaw = designTrace(input, gas);
  const trace = traceRaw === null ? null : trText(traceRaw);
  const minHold = minHoldTimeMin(input.hazard);
  /** Seçeneklerde gösterilen otomatik C; derin A sınıfında standart değer yoktur. */
  const hazardC = (hazard: string) => {
    const c = designValue({ ...input, hazard }, gas)?.c;
    return c == null ? 'C test/üretici verisiyle' : `C %${formatDecimal(c)}`;
  };

  // Hesap adımları + sızdırmazlık değerlendirmesi (aynı veri raporda da kullanılır)
  const steps = result.ok
    ? buildCalcSteps(input, gas, result.value).map((s) => ({ ...s, title: trText(s.title), detail: trText(s.detail) }))
    : [];
  const holdAdvisory = holdTimeAdvisory(input.sealing ?? 'orta', input.holdTimeMin ?? 10, minHold);
  const standardTitle = STANDARDS.find((s) => s.id === input.standard)?.title ?? input.standard;

  // 3D görünüm durumu (hesaba girmez)
  const [closed, setClosed] = useState(false);
  const [equipment, setEquipment] = useState(true);
  const [roomChoice, setRoomChoice] = useState<RoomKind | 'auto'>('auto');
  const autoRoom = roomKindForHazard(input.hazard) ?? 'pano';
  const [roof, setRoof] = useState(true);
  const [people, setPeople] = useState(true);
  const [view, setView] = useState<{ id: SceneView; nonce: number }>({ id: 'genel', nonce: 0 });
  const [sectionAxis, setSectionAxis] = useState<SectionAxis>('off');
  const [sectionT, setSectionT] = useState(0);
  // Rapor yalnızca yazdırma anında DOM'a girer (ekranda çift metin olmaz). Tarayıcının kendi
  // yazdırma komutu (Ctrl+P) da aynı olaydan geçer.
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);

  const sceneRef = useRef<HTMLElement>(null);
  const handleDischarge = () => {
    if (!discharged) sceneRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    toggleDischarge();
  };

  // Güncelleme kontrolü (GitHub Releases API; çevrimdışı/hata → sessiz)
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const handleUpdateCheck = () => {
    setCheckingUpdate(true);
    void checkForUpdate().then((u) => {
      setUpdate(u);
      setCheckingUpdate(false);
    });
  };

  return (
    <FormValidityContext.Provider value={validity}>
      <div className="page">
        <header className="hero">
          <div>
            <h1>Gazlı Söndürme Hesap Aracı</h1>
            <p>NFPA 2001 · NFPA 12 · EN 15004 / ISO 14520 — toplam taşkın (total flooding) ön hesabı</p>
            {update && (
              <p className="muted" role="status">
                {update.status === 'newer' ? (
                  <>
                    <b>Yeni sürüm v{update.latestVersion} hazır.</b>{' '}
                    <a href={update.releaseUrl} target="_blank" rel="noreferrer">
                      İndir / sürüm notları
                    </a>
                  </>
                ) : update.status === 'current' ? (
                  <>En güncel sürümü kullanıyorsunuz (v{update.currentVersion}).</>
                ) : (
                  <>Güncelleme kontrol edilemedi (çevrimdışı olabilir).</>
                )}
              </p>
            )}
          </div>
          <div className="badges">
            <span className="badge">v{APP_VERSION}</span>
            <span className="badge">{input.standard}</span>
            <span className="badge">{gasRef(gas, input.standard)}</span>
            <button className="ghost small" type="button" onClick={handleUpdateCheck} disabled={checkingUpdate}>
              {checkingUpdate ? 'Kontrol ediliyor…' : 'Güncelleme kontrol et'}
            </button>
            <button className="ghost small" type="button" onClick={reset}>
              Formu sıfırla
            </button>
          </div>
        </header>

        {notices.length > 0 && (
          <div className="warnbox" role="alert">
            {notices.map((n) => (
              <p key={n}>{n}</p>
            ))}
            <button className="ghost small" type="button" onClick={dismissNotices}>
              Tamam
            </button>
          </div>
        )}

        <nav className="secnav" aria-label="Bölümler">
          <a href="#sec1">1 Standart</a>
          <a href="#sec2">2 Mahal</a>
          <a href="#sec3">3 Tehlike & Gaz</a>
          <a href="#sec4">4 Sonuç</a>
          <a href="#sec5">5 3D</a>
          <a href="#sec6">6 Senaryolar</a>
        </nav>

        <main className="grid">
          {/* 1 – Standart */}
          <section id="sec1" className="card wide">
            <h2>
              1 · Standart <small>önce standardı seçin – tehlike sınıfları ve gazlar buna göre listelenir</small>
            </h2>
            <div className="stdcards">
              {STANDARDS.map((s) => (
                <label key={s.id} className={`stdcard${input.standard === s.id ? ' active' : ''}`}>
                  <input
                    type="radio"
                    name="standard"
                    value={s.id}
                    checked={input.standard === s.id}
                    onChange={() => setStandard(s.id)}
                  />
                  <div>
                    <b>{s.title}</b>
                    <small>
                      {s.desc} · {gasesForStandard(gasList, s.id).length} gaz tabi
                    </small>
                  </div>
                </label>
              ))}
            </div>
          </section>

          {/* 2 – Mahal */}
          <section id="sec2" className="card">
            <h2>2 · Mahal</h2>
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
            <div className="row3">
              <NumberField
                label="Uzunluk L (m)"
                value={input.L}
                above={0}
                usualMax={200}
                onChange={(v) => set({ L: v })}
              />
              <NumberField
                label="Genişlik W (m)"
                value={input.W}
                above={0}
                usualMax={200}
                onChange={(v) => set({ W: v })}
              />
              <NumberField
                label="Yükseklik H (m)"
                value={input.H}
                above={0}
                usualMax={30}
                onChange={(v) => set({ H: v })}
              />
            </div>
            <div className="row3">
              <NumberField
                label="Geçirimsiz hacim (m³)"
                value={input.deductM3}
                min={0}
                problem={
                  input.deductM3 >= grossM3 ? `mahal hacminden (${formatDecimal(grossM3)} m³) küçük olmalı` : null
                }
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
              <NumberField
                label="Duvar kalınlığı (m)"
                value={input.wallT ?? 0.2}
                min={0}
                hint="yalnızca 3D görsel, hesaba girmez"
                onChange={(v) => set({ wallT: v })}
              />
              <label className="field">
                <span>Mahal sızdırmazlığı</span>
                <select
                  value={input.sealing ?? 'orta'}
                  onChange={(e) => set({ sealing: e.target.value as SealingLevel })}
                >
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
            </div>
            <fieldset className="voids">
              <legend>Yükseltilmiş döşeme ve asma tavan</legend>
              <small className="muted">
                Yükseklik H, döşeme ile asma tavan arasındaki net yüksekliktir. Boşluk yüksekliklerini burada ayrıca
                girin; taban alanı oda ile aynı sayılır.
              </small>
              <VoidEditor label="Yükseltilmiş döşeme" v={input.floorVoid} onChange={(v) => set({ floorVoid: v })} />
              <VoidEditor label="Asma tavan" v={input.ceilingVoid} onChange={(v) => set({ ceilingVoid: v })} />
            </fieldset>
            {gas.category === 'co2' && (
              <details className="voids">
                <summary>
                  CO₂ açıklık / ventilasyon telafisi <small>(NFPA 12 §5.3.5.1/.2 – yalnız CO₂)</small>
                </summary>
                <p className="muted">
                  Kapatılamayan açıklıklar için tasarım konsantrasyonunda 1 dakikalık öngörülen kayıp (A.5.5.2 denklemi;
                  derin yangında tutma süresi boyunca), kapatılamayan havalandırma için deşarj süresince taşınan hacim ÷
                  hacim faktörü eklenir. Sıfır = telafi yok.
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
              </details>
            )}
          </section>

          {/* 3 – Tehlike sınıfı ve gaz */}
          <section id="sec3" className="card">
            <h2>
              3 · Tehlike Sınıfı ve Gaz <small>{input.standard} kapsamında</small>
            </h2>
            <label className="field">
              <span>Tehlike sınıfı — {STD_GUIDE[input.standard]}</span>
              <select value={input.hazard} onChange={(e) => set({ hazard: e.target.value })}>
                {stdHazards.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.label} — {hazardC(h.id)}
                  </option>
                ))}
              </select>
              <small>{stdHazards.find((h) => h.id === input.hazard)?.desc}</small>
            </label>
            {(input.standard === 'EN15004' || input.standard === 'ISO14520') && (
              <p className="muted">
                Not: EN 2 / ISO sınıflandırmasına göre C sınıfı yanıcı <b>gaz</b> yangınlarıdır; gazlı toplam taşkın bu
                sınıf için standart kapsamda değildir. Elektrik mahallerinde A-yüzey; yoğun kablo demeti/tavası veya 5
                kW üstü enerjili ekipman varsa A – Yüksek risk seçin (
                {input.standard === 'EN15004' ? 'EN 15004-1 §7.5.1.3' : 'ISO 14520-1 §7.6.1.3'}).
              </p>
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
                {gas.formula} · Mol kütlesi {gas.molarMass} g/mol · {gasRef(gas, input.standard)} kapsamında ·{' '}
                {input.standard === 'NFPA2001' ? gas.sourceNfpa : gas.source}
              </small>
            </label>
            {input.standard === 'NFPA2001' && input.hazard === 'A-yuzey' && (
              <label className="field">
                <span>Çalıştırma şekli</span>
                <select
                  value={input.actuation ?? 'auto'}
                  onChange={(e) => set({ actuation: e.target.value as 'auto' | 'manual', customC: undefined })}
                >
                  <option value="auto">Otomatik algılama ve çalıştırma (MEC × 1.2)</option>
                  <option value="manual">Yalnız elle çalıştırma (MEC × 1.3)</option>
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
                <b>DOĞRULANMADI:</b> Bu gaz ve tehlike sınıfı için standartta tablo değeri yok. UL/FM listeleme veya
                üretici verisiyle doğrulamadan projede kullanmayın.
              </p>
            )}
            <NumberField
              label={`Tasarım konsantrasyonu C (%) — tablo önerisi %${tableC === null ? '—' : formatDecimal(tableC)}`}
              value={input.customC ?? tableC ?? NaN}
              hint={
                tableC === null
                  ? 'Standart otomatik değer vermez; test veya üretici verisindeki C değerini girin'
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
            {/* Sonuç bölümünün dışında: hatalı dolumda da düzeltilebilir kalmalı */}
            <label className="field">
              <span>Tüp tipi (3D'de bu tip dizilir)</span>
              <select value={cylSelected.id} onChange={(e) => set({ cylinderId: e.target.value })}>
                {cylOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} — {formatDecimal(c.capacity)} {c.unit}
                  </option>
                ))}
              </select>
            </label>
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

          {/* 4 – Sonuç */}
          <section id="sec4" className="card result">
            <h2>4 · Sonuç</h2>
            {result.ok ? (
              <>
                <p className={`verdict ${result.value.safety.level}`}>
                  <span aria-hidden="true">{VERDICT[result.value.safety.level].icon}</span>
                  {VERDICT[result.value.safety.level].text}
                </p>
                <div className="kpi" aria-live="polite">
                  <div>
                    <small>Net hacim</small>
                    <b>{formatDecimal(result.value.vNet)} m³</b>
                  </div>
                  <div>
                    <small>Tasarım C</small>
                    <b>%{formatDecimal(result.value.designC)}</b>
                  </div>
                  <div>
                    <small>Gerekli gaz</small>
                    <b>
                      {gas.category === 'inert'
                        ? `${formatDecimal(result.value.agentM3!)} m³`
                        : `${formatDecimal(result.value.agentKg!)} kg`}
                    </b>
                    {gas.category === 'inert' && result.value.agentKg !== null && (
                      <small>≈ {formatDecimal(result.value.agentKg)} kg</small>
                    )}
                  </div>
                  {result.value.achieved && (
                    <div>
                      <small>Ulaşılan C ({formatDecimal(result.value.achieved.maxTempC)} °C)</small>
                      <b>%{formatDecimal(result.value.achieved.atMaxTemp)}</b>
                      <small>
                        {formatDecimal(input.tempC)} °C'de %{formatDecimal(result.value.achieved.atMinTemp)}
                      </small>
                    </div>
                  )}
                  {result.value.o2After !== null && (
                    <div>
                      <small>Deşarj sonrası O₂</small>
                      <b>%{formatDecimal(result.value.o2After)}</b>
                    </div>
                  )}
                </div>
                <ul className={`safety ${result.value.safety.level}`}>
                  {result.value.safety.messages.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
                <code className="formula">{result.value.formula}</code>
                {result.value.S !== null && (
                  <p className="muted">
                    Özgül hacim S = {formatDecimal(result.value.S)} m³/kg · İrtifa katsayısı F ={' '}
                    {formatDecimal(result.value.altitudeFactor)}
                  </p>
                )}
                {result.value.co2Volumes !== undefined && (
                  <p className="muted">
                    CO₂ flooding factor q ={' '}
                    {result.value.co2Volumes
                      .map(
                        (v) =>
                          `${formatDecimal(v.q)} kg/m³${result.value.co2Volumes!.length > 1 ? ` (${v.label})` : ''}`,
                      )
                      .join(', ')}{' '}
                    (NFPA 12 {isCo2Deep(input.hazard) ? 'Tablo 5.4.2.1' : 'Tablo 5.3.3(b)'})
                    {result.value.materialConversionFactor !== undefined &&
                      result.value.materialConversionFactor !== 1 &&
                      ` · malzeme dönüşüm faktörü = ${formatDecimal(result.value.materialConversionFactor)}`}
                    {(result.value.temperatureFactor ?? 1) !== 1 &&
                      ` · sıcaklık faktörü = ${formatDecimal(result.value.temperatureFactor!)}`}
                  </p>
                )}
                {(result.value.compensationKg ?? 0) > 0 && (
                  <p className="muted">
                    CO₂ telafi: temel {formatDecimal(result.value.baseAgentKg!)} kg
                    {(result.value.openingCompKg ?? 0) > 0 &&
                      ` + açıklık ${formatDecimal(result.value.openingCompKg!)} kg`}
                    {(result.value.ventCompKg ?? 0) > 0 &&
                      ` + havalandırma ${formatDecimal(result.value.ventCompKg!)} kg`}
                    {(result.value.temperatureFactor ?? 1) !== 1 &&
                      ` × ${formatDecimal(result.value.temperatureFactor!)} (sıcaklık)`}
                    {` = ${formatDecimal(result.value.agentKg!)} kg`}
                  </p>
                )}
                {(result.value.vBreakdown.floor > 0 || result.value.vBreakdown.ceil > 0) && (
                  <>
                    <p className="muted">
                      Hacim dökümü: mahal {formatDecimal(result.value.vBreakdown.room)} m³
                      {result.value.vBreakdown.floor > 0 &&
                        ` + döşeme ${formatDecimal(result.value.vBreakdown.floor)} m³`}
                      {result.value.vBreakdown.ceil > 0 && ` + tavan ${formatDecimal(result.value.vBreakdown.ceil)} m³`}
                    </p>
                    <p className="muted">
                      Not: korumalı her boşluk için ayrı nozul zonu gerekir; deşarj süresi ve dağılım üretici onayına
                      tabidir.
                    </p>
                  </>
                )}
                {((input.floorVoid && !input.floorVoid.protected) ||
                  (input.ceilingVoid && !input.ceilingVoid.protected)) &&
                  result.ok && (
                    <p className="muted">Not: korunmayan boşluk gaz almaz; 3D'de bu boşluğa boru ve nozul çizilmez.</p>
                  )}
                {gas.category === 'co2' && (
                  <p className="warnbox">
                    <b>CO₂ güvenlik:</b> Toplam taşkın CO₂ insan için ölümcüldür; insanlı mahalde yeni sistem kurulamaz
                    (NFPA 12 §4.1.1; istisnalar §4.1.1.1–.5). Kapatılamayan açıklık/ventilasyon payı eklenir; uzatılmış
                    deşarj sisteminin tasarımı bu ön hesapta yer almaz.
                  </p>
                )}
                {input.hazard === 'A-derin' && (
                  <p className="warnbox">
                    Derin/köz yangını: yüksek konsantrasyon <b>ve uzatılmış bekleme süresi</b> gerekir; bazı gazlarda
                    kısıtlıdır. Sistem tek başına yetersiz kalabilir – üretici onayı ve ek test gerekir.
                  </p>
                )}
                <p className="muted">
                  Deşarj süresi (şematik): {result.value.dischargeTimeS} s · Tahliye kapağı (şematik): ≈{' '}
                  {formatDecimal(result.value.ventAreaM2!)} m² — EN ISO 21805 / NFPA 2001 §7.4'e göre doğrulayın.
                </p>
                <p className={`safety ${holdAdvisory.level}`}>{holdAdvisory.message}</p>
                <details className="steps">
                  <summary>Hesap adımları</summary>
                  <ol>
                    {steps.map((s) => (
                      <li key={s.no}>
                        <b>{s.title}</b>
                        <code>{s.detail}</code>
                      </li>
                    ))}
                  </ol>
                </details>
                <CylInfo needed={needed} options={cylOptions} />
                <div className="btnrow">
                  <button type="button" onClick={addScenario} disabled={scenariosFull}>
                    Senaryoyu kaydet / karşılaştır
                  </button>
                  <button onClick={handleDischarge} className="ghost">
                    {discharged ? 'Deşarjı sıfırla' : '3D deşarjı çalıştır'}
                  </button>
                  <button onClick={() => window.print()} className="ghost">
                    PDF / yazdır
                  </button>
                </div>
                {scenariosFull && (
                  <p className="fieldwarn">
                    {MAX_SCENARIOS} senaryo sınırına ulaşıldı. Yenisini kaydetmek için <a href="#sec6">listeden</a>{' '}
                    birini silin.
                  </p>
                )}
              </>
            ) : (
              <p className="error" role="alert">
                {result.error}
              </p>
            )}
          </section>

          {/* 5 – 3D */}
          <section id="sec5" className="card scene" ref={sceneRef}>
            <h2>
              5 · 3D Mahal Önizleme <small>(şematik – CFD/hidrolik yerine geçmez)</small>
            </h2>
            {result.ok && (
              <p className="muted">
                Seçili tüp:{' '}
                <b>
                  {cylSelected.label} × {cylCount} adet
                </b>{' '}
                — bank ve temsili borulama aşağıda dizilir.
                {cylCount > MAX_DRAWN_CYLINDERS && ` Çizimde ilk ${MAX_DRAWN_CYLINDERS} tüp gösterilir.`}
              </p>
            )}
            <div className="secrow">
              <div className="btnrow" role="group" aria-label="Kamera görünümü">
                {VIEWS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className={view.id === v.id ? 'small' : 'ghost small'}
                    aria-pressed={view.id === v.id}
                    onClick={() => setView((old) => ({ id: v.id, nonce: old.nonce + 1 }))}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
              <label className="field inline">
                <span>Mahal tipi</span>
                <select value={roomChoice} onChange={(e) => setRoomChoice(e.target.value as RoomKind | 'auto')}>
                  <option value="auto">Otomatik: {ROOM_LABEL[autoRoom]}</option>
                  {(Object.keys(ROOM_LABEL) as RoomKind[]).map((k) => (
                    <option key={k} value={k}>
                      {ROOM_LABEL[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="check">
                <input type="checkbox" checked={equipment} onChange={(e) => setEquipment(e.target.checked)} />
                Mahal içi donanım
              </label>
              <label className="check">
                <input type="checkbox" checked={people} onChange={(e) => setPeople(e.target.checked)} />
                Personel
              </label>
              <label className="check">
                <input type="checkbox" checked={roof} onChange={(e) => setRoof(e.target.checked)} />
                Çatı
              </label>
              <label className="check">
                <input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} />
                Duvar ve tavanı kapat
              </label>
              <label className="field inline">
                <span>Kesit</span>
                <select value={sectionAxis} onChange={(e) => setSectionAxis(e.target.value as SectionAxis)}>
                  <option value="off">Kapalı</option>
                  <option value="x">X ekseni</option>
                  <option value="z">Z ekseni</option>
                </select>
              </label>
              {sectionAxis !== 'off' && (
                <>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={Math.round(sectionT * 100)}
                    onChange={(e) => setSectionT(Number(e.target.value) / 100)}
                    aria-label="Kesit konumu"
                  />
                  <span className="secvalue">%{Math.round((sectionT + 1) * 50)}</span>
                </>
              )}
            </div>
            <p className="orbithint">
              Fare ile sürükleyin: döndür · tekerlek: yakınlaştır · sağ tık / iki parmak: kaydır.
            </p>
            <SceneErrorBoundary>
              <Suspense fallback={<div className="scenefallback">3D yükleniyor…</div>}>
                <Scene3D
                  L={input.L}
                  W={input.W}
                  H={input.H}
                  floorH={input.floorVoid?.heightM ?? 0}
                  floorOn={!!input.floorVoid?.protected}
                  ceilH={input.ceilingVoid?.heightM ?? 0}
                  ceilOn={!!input.ceilingVoid?.protected}
                  cylId={cylSelected.id}
                  cylCount={cylCount}
                  category={gas.category}
                  ventAreaM2={result.ok ? (result.value.ventAreaM2 ?? 0) : 0}
                  wallT={input.wallT ?? 0.2}
                  closed={closed}
                  equipment={equipment}
                  roomKind={roomChoice === 'auto' ? autoRoom : roomChoice}
                  roof={roof}
                  people={people}
                  occupied={input.occupied}
                  view={view.id}
                  viewNonce={view.nonce}
                  sectionAxis={sectionAxis}
                  sectionT={sectionT}
                  discharged={discharged}
                  level={result.ok ? result.value.safety.level : 'uyari'}
                />
              </Suspense>
            </SceneErrorBoundary>
            <p className="muted legend">
              <span>
                <i className="dot" style={{ background: '#c4161c' }} /> tüp bankı ve borulama
              </span>
              <span>
                <i className="dot" style={{ background: '#b9c0c6' }} /> nozul ve kablo tavası
              </span>
              <span>
                <i className="dot" style={{ background: '#d9772b' }} /> tahliye kapağı
              </span>
              <span>
                <i className="dot" style={{ background: '#f4f8fb' }} /> deşarj bulutu
              </span>
            </p>
            <p className="muted">
              Mahal tipi ve içindeki donanım, tüp odası, çatı, kapılar, aydınlatma ve personel temsilidir; yerleşimleri
              ve hacimleri hesaba girmez. Katı ekipman hacmini “Geçirimsiz hacim” alanına yazın.
            </p>
          </section>

          {/* 6 – Karşılaştırma */}
          <section id="sec6" className="card wide">
            <h2>
              6 · Senaryo Karşılaştırma <small>(en fazla 6)</small>
            </h2>
            {scenarios.length === 0 && (
              <p className="muted">Henüz kayıt yok – farklı gaz/standart/hacim deneyip “Senaryoyu kaydet”e basın.</p>
            )}
            <div className="scenarios">
              {scenarios.map((s) => (
                <ScenarioCard
                  key={s.id}
                  s={s}
                  onRemove={() => removeScenario(s.id)}
                  onLoad={() => loadScenario(s.id)}
                />
              ))}
            </div>
          </section>
        </main>

        <details className="steps">
          <summary>Terim sözlüğü</summary>
          <ul>
            <li>
              <b>MEC</b>: Minimum söndürme konsantrasyonu (extinguishing concentration).
            </li>
            <li>
              <b>NOAEL / LOAEL</b>: Olumsuz etki gözlenmeyen / en düşük olumsuz etki gözlenen konsantrasyon. İnert
              gazlarda irtifaya göre düşer (ISO 14520-1 Tablo 3).
            </li>
            <li>
              <b>Flooding factor (q)</b>: Birim hacme gereken CO₂ kütlesi (kg/m³) – NFPA 12 Tablo 5.3.3(b).
            </li>
            <li>
              <b>Hold time</b>: Tasarım konsantrasyonunun korunması gereken süre (standart minimum 10 dk).
            </li>
            <li>
              <b>İrtifa katsayısı F</b>: P(h)/P0; yüksekte hava inceldiği için aynı hacim %'ye daha az gaz gerekir.
            </li>
            <li>
              <b>Sızdırmazlık</b>: Mahal kaçak seviyesi; door-fan testi ile doğrulanır.
            </li>
          </ul>
        </details>

        <footer>
          <p>
            <b>Yasal uyarı:</b> Bu araç ön mühendislik hesabıdır. Konsantrasyon değerleri ilgili NFPA/EN/ISO
            bölümlerinden alınmıştır; yine de gerçek projelendirmede satın alınmış güncel standartlar, üretici onaylı
            akış (flow calculation) yazılımı, sızdırmazlık (door-fan) testi ve yetkili mühendis onayı zorunludur.
          </p>
        </footer>
      </div>
      {undo && <Toast message={undo.message} onUndo={undoLast} onClose={dismissUndo} />}
      {printing && !result.ok && (
        <div className="report">
          <h1>Gazlı Söndürme Hesap Raporu</h1>
          <p>Rapor oluşturulamadı: {result.error}</p>
        </div>
      )}
      {printing && result.ok && (
        <ReportView
          input={input}
          gas={gas}
          standardLabel={standardTitle}
          gasRefLabel={gasRef(gas, input.standard)}
          steps={steps}
          result={result.value}
          cylOptions={cylOptions}
          cylCount={cylCount}
          cylSelectedLabel={cylSelected.label}
          generatedAt={new Date().toLocaleString('tr-TR')}
        />
      )}
    </FormValidityContext.Provider>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppInner />
    </AppErrorBoundary>
  );
}

function CylInfo({ needed, options }: { needed: number; options: CylinderOption[] }) {
  return (
    <table className="cyl">
      <thead>
        <tr>
          <th>Tüp</th>
          <th>Kapasite</th>
          <th>Adet</th>
        </tr>
      </thead>
      <tbody>
        {options.map((c) => (
          <tr key={c.id}>
            <td>{c.label}</td>
            <td>
              {formatDecimal(c.capacity)} {c.unit}
            </td>
            <td>
              <b>{cylinderCount(needed, c.capacity)}</b>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ScenarioCard({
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

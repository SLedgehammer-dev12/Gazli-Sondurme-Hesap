import { Component, Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  buildCalcSteps,
  calculate,
  cylinderCount,
  cylinderOptions,
  gasesForStandard,
  hazardsForStandard,
  holdTimeAdvisory,
  mecFor,
  safetyFactorFor,
  type CylinderOption,
  type GasDef,
  type SealingLevel,
  type StandardId,
  type VoidSpace,
} from './lib/calc';
import type { SectionAxis } from './lib/scene/geometry';
import { checkForUpdate, type UpdateInfo } from './lib/update';
import { APP_VERSION } from './lib/version';
import ReportView from './components/ReportView';
import { gasList, useStore } from './store/useStore';
import './index.css';

const Scene3D = lazy(() => import('./components/Scene3D'));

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
  { id: 'ISO6183', title: 'ISO 6183', desc: 'CO₂ extinguishing systems – design and installation' },
] as const;

const STD_GUIDE: Record<StandardId, string> = {
  NFPA2001: "NFPA 2001'e göre tasarım konsantrasyonları",
  EN15004: "EN 15004-1'e göre tasarım konsantrasyonları",
  ISO14520: "ISO 14520-1'e göre tasarım konsantrasyonları",
  NFPA12: "NFPA 12'ye göre CO₂ tasarım konsantrasyonları",
  ISO6183: "ISO 6183'e göre CO₂ tasarım konsantrasyonları",
};

/** Gazın seçili standarttaki bölüm referansı. */
function gasRef(g: GasDef, s: StandardId): string {
  if (s === 'EN15004') return g.enPart;
  if (s === 'ISO14520') return g.isoPart ?? 'ISO 14520';
  if (s === 'NFPA12') return 'NFPA 12';
  if (s === 'ISO6183') return g.isoPart ?? 'ISO 6183';
  return 'NFPA 2001';
}

function Num(props: {
  label: string;
  value: number;
  min?: number;
  step?: number;
  onChange: (v: number) => void;
  hint?: string;
}) {
  // Metin tabanlı durum: "10." gibi ara değerlerin yazılmasına izin verir
  // (type=number ile ondalık yazım bozuluyordu).
  const [text, setText] = useState<string>(() => String(props.value));
  useEffect(() => {
    setText((prev) => (parseFloat(prev) === props.value ? prev : String(props.value)));
  }, [props.value]);
  return (
    <label className="field">
      <span>{props.label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const n = parseFloat(e.target.value);
          if (Number.isFinite(n)) props.onChange(n);
        }}
        onBlur={() => {
          if (!Number.isFinite(parseFloat(text))) setText(String(props.value));
        }}
      />
      {props.hint && <small>{props.hint}</small>}
    </label>
  );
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
          <Num label="Yükseklik (m)" value={v.heightM} step={0.1} onChange={(h) => onChange({ ...v, heightM: h })} />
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
    reset,
    scenarios,
    addScenario,
    removeScenario,
    loadScenario,
    discharged,
    toggleDischarge,
    gasDef,
  } = useStore();
  const gas = gasDef();
  const coveredGases = gasesForStandard(gasList, input.standard);
  const stdHazards = hazardsForStandard(input.standard);

  /** Standart değişince: kapsam dışı gaz/tehlike seçiliyse ilk geçerli değere geç. */
  const changeStandard = (s: StandardId) => {
    const covered = gasesForStandard(gasList, s);
    const keep = covered.some((g) => g.id === input.gasId) ? input.gasId : covered[0].id;
    set({ standard: s, gasId: keep, hazard: hazardsForStandard(s)[0].id });
  };

  const result = useMemo(() => {
    try {
      return { ok: true as const, value: calculate(input, gas) };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
  }, [input, gas]);

  const cylOptions: CylinderOption[] = cylinderOptions(gas);

  // Seçili tüp tipi (seçim gaz kategorisi değişince otomatik ilk tipe döner)
  const [cylId, setCylId] = useState<string | null>(null);
  const cylSelected: CylinderOption = cylOptions.find((c) => c.id === cylId) ?? cylOptions[0];
  const needed = result.ok ? (gas.category === 'inert' ? result.value.agentM3! : result.value.agentKg!) : 0;
  const cylCount = result.ok ? cylinderCount(needed, cylSelected.capacity) : 0;

  // MEC × güvenlik faktörü izlenebilirliği
  const mec = mecFor(gas, input.hazard);
  const sFactor = safetyFactorFor(input.standard, input.hazard);
  const mecDesign = mec !== null && sFactor !== null ? Math.round(mec * sFactor * 10) / 10 : null;
  const designVerified = gas.designVerified === true;
  const tableC = gas.designC[input.standard]?.[input.hazard];

  // Hesap adımları + sızdırmazlık değerlendirmesi (aynı veri raporda da kullanılır)
  const steps = result.ok ? buildCalcSteps(input, gas, result.value) : [];
  const holdAdvisory = holdTimeAdvisory(input.sealing ?? 'orta', input.holdTimeMin ?? 10);
  const standardTitle = STANDARDS.find((s) => s.id === input.standard)?.title ?? input.standard;

  // 3D görünüm durumu (hesaba girmez)
  const [coated, setCoated] = useState(true);
  const [sectionAxis, setSectionAxis] = useState<SectionAxis>('off');
  const [sectionT, setSectionT] = useState(0);
  // Rapor yalnızca yazdırma anında DOM'a girer (ekranda çift metin olmaz)
  const [printing, setPrinting] = useState(false);
  const handlePrint = () => {
    setPrinting(true);
    window.setTimeout(() => {
      window.print();
      setPrinting(false);
    }, 150);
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
    <>
      <div className="page">
        <header className="hero">
          <div>
            <h1>Gazlı Söndürme Hesap Aracı</h1>
            <p>NFPA 2001 · NFPA 12 · EN 15004 / ISO 14520 / ISO 6183 — toplam taşkın (total flooding) ön hesabı</p>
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
                    onChange={() => changeStandard(s.id)}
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
            <div className="row3">
              <Num label="Uzunluk L (m)" value={input.L} onChange={(v) => set({ L: v })} />
              <Num label="Genişlik W (m)" value={input.W} onChange={(v) => set({ W: v })} />
              <Num label="Yükseklik H (m)" value={input.H} onChange={(v) => set({ H: v })} />
            </div>
            <div className="row3">
              <Num
                label="Geçirimsiz hacim (m³)"
                value={input.deductM3}
                hint="Kolon, tank, sabit ekipman"
                onChange={(v) => set({ deductM3: v })}
              />
              <Num label="Rakım (m)" value={input.altitudeM} step={10} onChange={(v) => set({ altitudeM: v })} />
              <Num label="Tasarım sıcaklığı (°C)" value={input.tempC} onChange={(v) => set({ tempC: v })} />
            </div>
            <div className="row3">
              <Num
                label="Duvar kalınlığı (m)"
                value={input.wallT ?? 0.2}
                min={0}
                step={0.05}
                hint="yalnızca 3D görsel, hesaba girmez"
                onChange={(v) => set({ wallT: v })}
              />
              <label className="field">
                <span>Mahal sızdırmazlığı</span>
                <select
                  value={input.sealing ?? 'orta'}
                  onChange={(e) => set({ sealing: e.target.value as SealingLevel })}
                >
                  <option value="iyi">İyi</option>
                  <option value="orta">Orta</option>
                  <option value="zayif">Zayıf</option>
                </select>
              </label>
              <Num
                label="Hedef tutma süresi (dk)"
                value={input.holdTimeMin ?? 10}
                min={1}
                step={1}
                hint="standart minimum 10 dk"
                onChange={(v) => set({ holdTimeMin: v })}
              />
            </div>
            <details className="voids">
              <summary>
                Yükseltilmiş döşeme / asma tavan boşlukları <small>(taban oda ile aynı sayılır)</small>
              </summary>
              <VoidEditor label="Yükseltilmiş döşeme" v={input.floorVoid} onChange={(v) => set({ floorVoid: v })} />
              <VoidEditor label="Asma tavan" v={input.ceilingVoid} onChange={(v) => set({ ceilingVoid: v })} />
            </details>
            {gas.category === 'co2' && (
              <details className="voids">
                <summary>
                  CO₂ açıklık / ventilasyon telafisi <small>(NFPA 12 §5.3.5.1/.2 – yalnız CO₂)</small>
                </summary>
                <p className="muted">
                  Kapatılamayan açıklıklar için tasarım konsantrasyonunda 1 dakikalık öngörülen kayıp (A.5.5.2
                  denklemi), kapatılamayan havalandırma için deşarj süresince taşınan hacim ÷ hacim faktörü eklenir.
                  Sıfır = telafi yok.
                </p>
                <div className="row3">
                  <Num
                    label="Kapatılamayan açıklık alanı (m²)"
                    value={input.openingAreaM2 ?? 0}
                    min={0}
                    step={0.01}
                    hint="akış katsayısı dahil etkin alan"
                    onChange={(v) => set({ openingAreaM2: v })}
                  />
                  <Num
                    label="Açıklık taban kotu (m)"
                    value={input.openingHeightM ?? 0}
                    min={0}
                    step={0.1}
                    hint="h = H − kot; tavan açıklığında kayıp ≈ 0"
                    onChange={(v) => set({ openingHeightM: v })}
                  />
                  <Num
                    label="Havalandırma debisi (m³/dk)"
                    value={input.ventAirflowM3Min ?? 0}
                    min={0}
                    step={10}
                    hint="kapatılamayan/kapatılmayan sistem debisi"
                    onChange={(v) => set({ ventAirflowM3Min: v })}
                  />
                </div>
              </details>
            )}
            <label className="check">
              <input type="checkbox" checked={input.occupied} onChange={(e) => set({ occupied: e.target.checked })} />
              İnsanlı mahal (NOAEL/O₂ kontrolü uygulanır)
            </label>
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
                    {h.label} — C %{gas.designC[input.standard]?.[h.id]}
                  </option>
                ))}
              </select>
              <small>{stdHazards.find((h) => h.id === input.hazard)?.desc}</small>
            </label>
            {(input.standard === 'EN15004' || input.standard === 'ISO14520') && (
              <p className="muted">
                Not: EN 2 / ISO sınıflandırmasına göre C sınıfı yanıcı <b>gaz</b> yangınlarıdır; gazlı toplam taşkın bu
                sınıf için standart kapsamda değildir. Elektrik teçhizatı bulunan mahaller A-yüzey değerleriyle
                projelendirilir.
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
                {gas.source}
              </small>
            </label>
            {!designVerified && (
              <p className="warnbox">
                <b>DOĞRULANMADI:</b> Bu gazın tasarım konsantrasyonları örnek değerlerdir
                {gas.designEdition ? ` (${gas.designEdition})` : ''}. Yayınlanmış standart + üretici verisiyle
                doğrulanmadan projede kullanmayın.
              </p>
            )}
            <Num
              label={`Tasarım konsantrasyonu C (%) — tablo önerisi %${tableC ?? '—'}`}
              value={input.customC ?? tableC ?? 0}
              step={0.1}
              hint="Boş bırakılırsa tablo değeri kullanılır; yazarsan manuel override olur"
              onChange={(v) => set({ customC: v })}
            />
            {mec !== null && sFactor !== null && (
              <p className="muted">
                İzlenebilirlik: MEC %{mec} × güvenlik faktörü {sFactor} = %{mecDesign}
                {mecDesign !== null && mecDesign !== tableC
                  ? ' (tablo değerinden farklı – standarttan doğrulayın)'
                  : ''}
                {mecDesign !== null && (
                  <button type="button" className="ghost small" onClick={() => set({ customC: mecDesign })}>
                    MEC×faktörü uygula
                  </button>
                )}
              </p>
            )}
            {input.customC !== undefined && (
              <button type="button" className="ghost small" onClick={() => set({ customC: undefined })}>
                Tablo değerine sıfırla
              </button>
            )}
          </section>

          {/* 4 – Sonuç */}
          <section id="sec4" className="card result">
            <h2>4 · Sonuç</h2>
            {result.ok ? (
              <>
                <div className="kpi" aria-live="polite">
                  <div>
                    <small>Net hacim</small>
                    <b>{result.value.vNet} m³</b>
                  </div>
                  <div>
                    <small>Tasarım C</small>
                    <b>%{result.value.designC}</b>
                  </div>
                  <div>
                    <small>Gerekli gaz</small>
                    <b>{gas.category === 'inert' ? `${result.value.agentM3} m³` : `${result.value.agentKg} kg`}</b>
                    {gas.category === 'inert' && result.value.agentKg !== null && (
                      <small>≈ {result.value.agentKg} kg</small>
                    )}
                  </div>
                  {result.value.o2After !== null && (
                    <div>
                      <small>Deşarj sonrası O₂</small>
                      <b>%{result.value.o2After}</b>
                    </div>
                  )}
                </div>
                <code className="formula">{result.value.formula}</code>
                {result.value.S !== null && (
                  <p className="muted">
                    Özgül hacim S = {result.value.S} m³/kg · İrtifa katsayısı F = {result.value.altitudeFactor}
                  </p>
                )}
                {result.value.floodingFactorKgM3 !== undefined && (
                  <p className="muted">
                    CO₂ flooding factor q = {result.value.floodingFactorKgM3} kg/m³ (NFPA 12 Tablo 5.3.3(b))
                    {result.value.materialConversionFactor !== undefined &&
                      result.value.materialConversionFactor !== 1 &&
                      ` · malzeme dönüşüm faktörü = ${result.value.materialConversionFactor}`}
                    {result.value.minQuantityKg !== undefined &&
                      result.value.minQuantityKg > 0 &&
                      ` · tablo min ${result.value.minQuantityKg} kg`}
                  </p>
                )}
                {(result.value.compensationKg ?? 0) > 0 && (
                  <p className="muted">
                    CO₂ telafi: temel {result.value.baseAgentKg} kg
                    {(result.value.openingCompKg ?? 0) > 0 && ` + açıklık ${result.value.openingCompKg} kg`}
                    {(result.value.ventCompKg ?? 0) > 0 && ` + havalandırma ${result.value.ventCompKg} kg`}
                    {` = ${result.value.agentKg} kg`}
                  </p>
                )}
                {(result.value.vBreakdown.floor > 0 || result.value.vBreakdown.ceil > 0) && (
                  <>
                    <p className="muted">
                      Hacim dökümü: mahal {result.value.vBreakdown.room} m³
                      {result.value.vBreakdown.floor > 0 && ` + döşeme ${result.value.vBreakdown.floor} m³`}
                      {result.value.vBreakdown.ceil > 0 && ` + tavan ${result.value.vBreakdown.ceil} m³`}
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
                    <p className="muted">Not: korunmayan boşluk gaz almaz; 3D'de hattı gri temsili çizilir.</p>
                  )}
                <ul className={`safety ${result.value.safety.level}`}>
                  {result.value.safety.messages.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
                {input.hazard === 'A-yuksek' && !designVerified && (
                  <p className="warnbox">
                    Yüksek risk konsantrasyonu örnek değerdir –{' '}
                    {input.standard === 'EN15004' ? 'EN 15004-1 §7.6.1.3' : 'ISO 14520-1 §7.6.1.3'}'e göre doğrulayın.
                  </p>
                )}
                {gas.category === 'co2' && (
                  <p className="warnbox">
                    <b>CO₂ güvenlik:</b> Toplam taşkın CO₂ insan için ölümcüldür; insanlı mahalde yeni sistem kurulamaz
                    (NFPA 12 §4.1 / ISO 6183). Kapatılamayan açıklık/ventilasyon payı §5.3.5.1/.2 ile eklenir; uzatılmış
                    deşarj ve derin yangın tutma süresi (§5.4) bu ön hesapta yer almaz.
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
                  {result.value.ventAreaM2} m² — EN ISO 21805 / NFPA 2001 §7.4'e göre doğrulayın.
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
                <label className="field">
                  <span>Tüp tipi (3D'de bu tip dizilir)</span>
                  <select value={cylSelected.id} onChange={(e) => setCylId(e.target.value)}>
                    {cylOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label} — {c.capacity} {c.unit}
                      </option>
                    ))}
                  </select>
                </label>
                <CylInfo needed={needed} options={cylOptions} />
                <div className="btnrow">
                  <button onClick={addScenario}>Senaryoyu kaydet / karşılaştır</button>
                  <button onClick={toggleDischarge} className="ghost">
                    {discharged ? 'Deşarjı sıfırla' : '3D deşarjı çalıştır'}
                  </button>
                  <button onClick={handlePrint} className="ghost">
                    PDF / yazdır
                  </button>
                </div>
              </>
            ) : (
              <p className="error" role="alert">
                {result.error}
              </p>
            )}
          </section>

          {/* 5 – 3D */}
          <section id="sec5" className="card scene">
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
              </p>
            )}
            <div className="secrow">
              <label className="check">
                <input type="checkbox" checked={coated} onChange={(e) => setCoated(e.target.checked)} />
                Kaplama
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
                  cylCount={cylCount}
                  wallT={input.wallT ?? 0.2}
                  coated={coated}
                  sectionAxis={sectionAxis}
                  sectionT={sectionT}
                  discharged={discharged}
                  level={result.ok ? result.value.safety.level : 'uyari'}
                />
              </Suspense>
            </SceneErrorBoundary>
            <p className="muted legend">
              <span>
                <i className="dot" style={{ background: '#22c55e' }} /> gaz dolgusu (güvenlik rengi)
              </span>
              <span>
                <i className="dot" style={{ background: '#dc2626' }} /> tüp bankı
              </span>
              <span>
                <i className="dot" style={{ background: '#38bdf8' }} /> borulama
              </span>
              <span>
                <i className="dot" style={{ background: '#94a3b8' }} /> nozul (alana göre şematik)
              </span>
              <span>
                <i className="dot" style={{ background: '#64748b' }} /> korumasız boşluk hattı
              </span>
              <span>
                <i className="dot" style={{ background: '#f97316' }} /> tahliye kapağı
              </span>
              <span>
                <i className="dot" style={{ background: '#475569' }} /> korunmayan boşluk
              </span>
              <span>
                <i className="dot" style={{ background: '#d9d2c5' }} /> duvar / plak kaplaması
              </span>
            </p>
            <p className="muted">
              Oda ölçüsüne göre ölçekli kutu · deşarj animasyonu gaz dolumunu temsil eder · renk: yeşil güvenli / sarı
              uyarı / kırmızı risk. Kapı, pencere ve çatı şematik gösterimdir.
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
    </>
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
              {c.capacity} {c.unit}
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
  const gas = gasList.find((g) => g.id === s.input.gasId)!;
  let text = '';
  try {
    const r = calculate(s.input, gas);
    text =
      gas.category === 'inert'
        ? `${r.agentM3} m³ (≈${r.agentKg} kg) · C %${r.designC} · O₂ %${r.o2After}`
        : `${r.agentKg} kg · C %${r.designC}`;
  } catch {
    text = 'hesap hatası';
  }
  return (
    <div className="scenario">
      <b>{s.label}</b>
      <span>{text}</span>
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

import { useCallback, useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import CylinderCard from './components/CylinderCard';
import { AppErrorBoundary } from './components/ErrorBoundaries';
import GasCard from './components/GasCard';
import { FormValidityContext } from './components/NumberField';
import PlanDrawing from './components/PlanDrawing';
import GasComparison from './components/GasComparison';
import ProjectCard from './components/ProjectCard';
import ProjectSummary from './components/ProjectSummary';
import ProjectReport from './components/ProjectReport';
import ResultDetails from './components/ResultDetails';
import ResultSummary from './components/ResultSummary';
import RoomCard from './components/RoomCard';
import ScenarioTable from './components/ScenarioTable';
import ScenePanel from './components/ScenePanel';
import Tabs from './components/Tabs';
import Toast from './components/Toast';
import { bankCountFor } from './lib/banks';
import { evaluate, verdict } from './lib/evaluate';
import { checkForUpdate, type UpdateInfo } from './lib/update';
import { APP_VERSION } from './lib/version';
import { currentRooms, MAX_SCENARIOS, useStore } from './store/useStore';
import './index.css';

type TabId = '3d' | 'plan' | 'gazlar' | 'hesap' | 'senaryo' | 'proje';

function UpdateNotice({ update }: { update: UpdateInfo }) {
  return (
    <span role="status">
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
    </span>
  );
}

function Glossary() {
  return (
    <details className="steps">
      <summary>Terim sözlüğü</summary>
      <ul>
        <li>
          <b>MEC</b>: Minimum söndürme konsantrasyonu (extinguishing concentration).
        </li>
        <li>
          <b>NOAEL / LOAEL</b>: Olumsuz etki gözlenmeyen / en düşük olumsuz etki gözlenen konsantrasyon. İnert gazlarda
          irtifaya göre düşer (ISO 14520-1 Tablo 3).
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
    project,
    rooms: storedRooms,
    activeRoom,
    selectRoom,
    renameRoom,
    removeRoom,
    setBank,
    setReserve,
    reserve,
    addScenario,
    removeScenario,
    loadScenario,
    discharged,
    toggleDischarge,
    undo,
    undoLast,
    dismissUndo,
  } = useStore();
  const ev = useMemo(() => evaluate(input), [input]);
  const rooms = useMemo(
    () => currentRooms({ rooms: storedRooms, activeRoom, input }),
    [storedRooms, activeRoom, input],
  );
  const roomName = rooms.find((r) => r.id === activeRoom)?.name ?? '';
  const [tab, setTab] = useState<TabId>('3d');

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
  const problems = Object.entries(fieldErrors).map(([id, message]) => ({ id, message }));
  const bankCount = bankCountFor(rooms, activeRoom, ev);
  const invalidRoom = problems.length > 0 ? activeRoom : null;
  /** Ekrandaki alanlarla tutarlı, geçerli sonuç; yoksa null. */
  const shown = problems.length === 0 && ev.ok ? ev : null;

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

  const goToResult = () => document.getElementById('sec4')?.scrollIntoView?.({ behavior: 'smooth' });
  const openTab = (id: TabId) => {
    setTab(id);
    // Dar ekranda sekmeler sonucun altındadır
    document.getElementById('sec5')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  };

  return (
    <FormValidityContext.Provider value={validity}>
      <a className="skiplink" href="#sec4">
        Sonuca geç
      </a>
      <div className="page">
        <main className="layout">
          <div className="inputs">
            <header className="hero">
              <div>
                <h1>Gazlı Söndürme Hesap Aracı</h1>
                <p>Toplam taşkın (total flooding) ön hesabı</p>
              </div>
              <div className="btnrow">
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
              <a href="#sec1">1 Gaz</a>
              <a href="#sec2">2 Mahal</a>
              <a href="#sec3">3 Tüp</a>
              <a href="#sec4">4 Sonuç</a>
              <a href="#sec5">5 3D</a>
            </nav>

            <ProjectCard invalidRoom={invalidRoom} />
            <GasCard input={input} gas={ev.gas} set={set} setStandard={setStandard} />
            <RoomCard
              name={roomName}
              onRename={renameRoom}
              onRemove={rooms.length > 1 ? removeRoom : undefined}
              input={input}
              gas={ev.gas}
              set={set}
            />
            <CylinderCard ev={ev} set={set} />
          </div>

          <div className="work">
            <ResultSummary
              input={input}
              ev={ev}
              problems={problems}
              canSave={scenarios.length < MAX_SCENARIOS}
              maxScenarios={MAX_SCENARIOS}
              onSave={() => {
                addScenario();
                openTab('senaryo');
              }}
              onPrint={() => window.print()}
            />
            <section id="sec5" className="card workpanel" aria-label="3D, hesap ve senaryolar">
              <Tabs<TabId>
                label="Sonuç görünümleri"
                active={tab === 'proje' && rooms.length < 2 ? '3d' : tab}
                onChange={setTab}
                tabs={[
                  {
                    id: '3d',
                    label: '3D görünüm',
                    content: (
                      <ScenePanel
                        input={input}
                        ev={ev}
                        bankCount={bankCount}
                        set={set}
                        discharged={discharged}
                        onDischarge={toggleDischarge}
                      />
                    ),
                  },
                  {
                    id: 'plan',
                    label: '2D plan',
                    content: shown ? (
                      <PlanDrawing input={input} cylId={shown.cylinder.id} bankCount={bankCount} fileName={roomName} />
                    ) : (
                      <p className="muted">Geçerli bir sonuç yok.</p>
                    ),
                  },
                  {
                    id: 'hesap',
                    label: 'Hesap ve uyarılar',
                    content: shown ? (
                      <ResultDetails input={input} ev={shown} />
                    ) : (
                      <p className="muted">Geçerli bir sonuç yok.</p>
                    ),
                  },
                  {
                    id: 'gazlar',
                    label: 'Gaz karşılaştırma',
                    // kapalıyken her tuşta bütün gazlar hesaplanmasın
                    content:
                      tab !== 'gazlar' ? null : problems.length > 0 ? (
                        <p className="muted">Formda geçersiz giriş var; düzeltilince tablo gelir.</p>
                      ) : (
                        <GasComparison input={input} onSelect={(gasId) => set({ gasId })} />
                      ),
                  },
                  {
                    id: 'senaryo',
                    label: `Senaryolar${scenarios.length > 0 ? ` (${scenarios.length})` : ''}`,
                    content: (
                      <ScenarioTable
                        current={shown ? input : null}
                        scenarios={scenarios}
                        onLoad={loadScenario}
                        onRemove={removeScenario}
                      />
                    ),
                  },
                  ...(rooms.length > 1
                    ? [
                        {
                          id: 'proje' as const,
                          label: `Proje özeti (${rooms.length} mahal)`,
                          content: (
                            <ProjectSummary
                              rooms={rooms}
                              reserve={reserve}
                              invalidRoom={invalidRoom}
                              actions={{ select: selectRoom, setBank, setReserve }}
                            />
                          ),
                        },
                      ]
                    : []),
                ]}
              />
            </section>
          </div>
        </main>

        <Glossary />

        <footer>
          <p>
            <b>Yasal uyarı:</b> Bu araç ön mühendislik hesabıdır. Konsantrasyon değerleri ilgili NFPA/EN/ISO
            bölümlerinden alınmıştır; yine de gerçek projelendirmede satın alınmış güncel standartlar, üretici onaylı
            akış (flow calculation) yazılımı, sızdırmazlık (door-fan) testi ve yetkili mühendis onayı zorunludur.
          </p>
          <div className="btnrow">
            <span className="badge">v{APP_VERSION}</span>
            <button className="ghost small" type="button" onClick={handleUpdateCheck} disabled={checkingUpdate}>
              {checkingUpdate ? 'Kontrol ediliyor…' : 'Güncelleme kontrol et'}
            </button>
            {update && <UpdateNotice update={update} />}
          </div>
        </footer>
      </div>

      <button type="button" className={`mobilebar ${shown?.result.safety.level ?? ''}`} onClick={goToResult}>
        {shown ? (
          <>
            <b>
              {shown.amount} · {shown.count} tüp
            </b>
            <span>
              {verdict(shown.result).icon} {verdict(shown.result).short}
            </span>
          </>
        ) : (
          <b>Giriş hatası var, sonucu göster</b>
        )}
      </button>

      {undo && <Toast message={undo.message} onUndo={undoLast} onClose={dismissUndo} />}
      {printing && (
        <ProjectReport
          project={project}
          rooms={rooms}
          activeRoom={activeRoom}
          scenarios={scenarios}
          reserve={reserve}
          activeError={problems.map((p) => p.message).join('; ') || null}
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

import { Suspense, lazy, useState } from 'react';
import type { CalcInput } from '../lib/calc';
import type { Evaluation } from '../lib/evaluate';
import type { SectionAxis } from '../lib/scene/geometry';
import { MAX_DRAWN_CYLINDERS, ROOM_LABEL, roomKindForHazard, type RoomKind, type SceneView } from '../lib/scene/layout';
import { SceneErrorBoundary } from './ErrorBoundaries';
import NumberField from './NumberField';

const Scene3D = lazy(() => import('./Scene3D'));

const VIEWS: { id: SceneView; label: string }[] = [
  { id: 'genel', label: 'Genel' },
  { id: 'ic', label: 'İçeriden' },
  { id: 'ust', label: 'Üstten' },
  { id: 'tup', label: 'Tüp odası' },
];

/** Saydamlık kaydırıcısı, yüzde olarak. */
function Transparency({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="field inline">
      <span>{label}</span>
      <input
        type="range"
        min={0}
        max={90}
        step={5}
        value={Math.round(value * 100)}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
      />
      <span className="secvalue">%{Math.round(value * 100)}</span>
    </label>
  );
}

interface Props {
  input: CalcInput;
  ev: Evaluation;
  /** Tüp odasında çizilen tüp sayısı; ortak grupta grubun tamamı. */
  bankCount: number;
  set: (p: Partial<CalcInput>) => void;
  discharged: boolean;
  onDischarge: () => void;
}

/** 3D görünüm ve ayarları; buradaki hiçbir seçim hesaba girmez. */
export default function ScenePanel({ input, ev, bankCount, set, discharged, onDischarge }: Props) {
  const { gas, cylinder: cylSelected } = ev;
  const cylCount = ev.ok ? ev.count : 0;
  const [settings, setSettings] = useState(false);
  const [closed, setClosed] = useState(false);
  const [equipment, setEquipment] = useState(true);
  const [roomChoice, setRoomChoice] = useState<RoomKind | 'auto'>('auto');
  const autoRoom = roomKindForHazard(input.hazard) ?? 'pano';
  const [roof, setRoof] = useState(true);
  const [transparency, setTransparency] = useState(0);
  // döşeme altı borular ilk açılışta da görünsün
  const [floorTransparency, setFloorTransparency] = useState(0.7);
  const [people, setPeople] = useState(true);
  const [view, setView] = useState<{ id: SceneView; nonce: number }>({ id: 'genel', nonce: 0 });
  const [sectionAxis, setSectionAxis] = useState<SectionAxis>('off');
  const [sectionT, setSectionT] = useState(0);

  return (
    <>
      <div className="scenebar">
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
        <button
          type="button"
          className="ghost small"
          aria-expanded={settings}
          aria-controls="scene-settings"
          onClick={() => setSettings((x) => !x)}
        >
          Görünüm ayarları
        </button>
        <button type="button" className="small" onClick={onDischarge} disabled={!ev.ok}>
          {discharged ? 'Deşarjı sıfırla' : '3D deşarjı çalıştır'}
        </button>
      </div>
      <div className="scenesettings" id="scene-settings" hidden={!settings}>
        <div className="secrow">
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
        <div className="secrow">
          <Transparency label="Duvar, tavan ve çatı saydamlığı" value={transparency} onChange={setTransparency} />
          {input.floorVoid?.protected && (
            <Transparency
              label="Yükseltilmiş döşeme saydamlığı"
              value={floorTransparency}
              onChange={setFloorTransparency}
            />
          )}
        </div>
        {input.floorVoid && !input.floorVoid.protected && (
          <p className="muted">
            Döşeme altı “Aynı sistemle korunuyor” işaretli olmadığı için bu boşluğa boru ve nozul çizilmez.
          </p>
        )}
        <NumberField
          label="Duvar kalınlığı (m)"
          value={input.wallT ?? 0.2}
          min={0}

          onChange={(v) => set({ wallT: v })}
        />
        <p className="muted">
          Mahal tipi ve içindeki donanım, tüp odası, çatı, kapılar, aydınlatma ve personel temsilidir; yerleşimleri ve
          hacimleri hesaba girmez. Katı ekipman hacmini “Geçirimsiz hacim” alanına yazın.
        </p>
        {input.notch && (
          <p className="muted">Eksik köşe 3D'de arka sağda dolu blok olarak çizilir; gerçek yönü farklı olabilir.</p>
        )}
        <p className="orbithint">Fare ile sürükleyin: döndür · tekerlek: yakınlaştır · sağ tık / iki parmak: kaydır.</p>
      </div>
      <SceneErrorBoundary>
        <Suspense fallback={<div className="scenefallback">3D yükleniyor…</div>}>
          <Scene3D
            L={input.L}
            W={input.W}
            H={input.H}
            corner={input.notch}
            floorH={input.floorVoid?.heightM ?? 0}
            floorOn={!!input.floorVoid?.protected}
            ceilH={input.ceilingVoid?.heightM ?? 0}
            ceilOn={!!input.ceilingVoid?.protected}
            cylId={cylSelected.id}
            cylCount={bankCount}
            category={gas.category}
            ventAreaM2={ev.ok ? (ev.result.ventAreaM2 ?? 0) : 0}
            wallT={input.wallT ?? 0.2}
            closed={closed}
            equipment={equipment}
            roomKind={roomChoice === 'auto' ? autoRoom : roomChoice}
            roof={roof}
            transparency={transparency}
            floorTransparency={input.floorVoid?.protected ? floorTransparency : 0}
            people={people}
            occupied={input.occupied}
            view={view.id}
            viewNonce={view.nonce}
            sectionAxis={sectionAxis}
            sectionT={sectionT}
            discharged={discharged}
            level={ev.ok ? ev.result.safety.level : 'uyari'}
          />
        </Suspense>
      </SceneErrorBoundary>
      {ev.ok && (
        <p className="muted">
          Seçili tüp:{' '}
          <b>
            {cylSelected.label} × {cylCount} adet
          </b>{' '}
          · şematik, akış hesabının yerine geçmez.
          {bankCount > cylCount && ` Tüp odasında ortak grubun ${bankCount} tüpü çizilir.`}
          {bankCount > MAX_DRAWN_CYLINDERS && ` Çizimde ilk ${MAX_DRAWN_CYLINDERS} tüp gösterilir.`}
        </p>
      )}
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
    </>
  );
}

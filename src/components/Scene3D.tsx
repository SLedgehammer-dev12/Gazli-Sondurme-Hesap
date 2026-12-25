import { useEffect, useMemo, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as THREE from 'three';
import { nozzleData } from '../data/validate';
import type { GasCategory, NozzleDef } from '../lib/calc';
import {
  buildPipePlan,
  doorLayout,
  roomNozzles,
  nozzleLevels,
  nozzleTiers,
  sectionPlane,
  type Corner,
  type SectionAxis,
  type V3,
} from '../lib/scene/geometry';
import {
  bankLayout,
  cameraPose,
  cylinderShape,
  personnelLayout,
  roofLayout,
  roomLayout,
  storeRoomLayout,
  withoutCorner,
  type SceneDims,
  type RoomKind,
  type SceneView,
} from '../lib/scene/layout';
import Bank from './scene/Bank';
import Building from './scene/Building';
import GasCloud from './scene/GasCloud';
import { createKit, Instances, Pipes, useDisposable, type Placement } from './scene/Instances';
import RoomEquipment from './scene/RoomEquipment';
import People, { EVACUATION_S } from './scene/People';
import StoreRoomShell from './scene/StoreRoom';
import { concreteTexture } from './scene/textures';

const NOZZLE: NozzleDef = nozzleData.models.find((m) => m.id === nozzleData.defaultModel) ?? nozzleData.models[0];
const BACKGROUND = '#56626f';
/** İnert gazlar görünür buhar oluşturmaz; bulut bu yüzden daha seyrek çizilir. */
const CLOUD_OPACITY: Record<GasCategory, number> = { halocarbon: 0.24, co2: 0.32, inert: 0.1 };
const LEVEL_TEXT: Record<string, string> = { ok: 'UYGUN', uyari: 'UYARI', risk: 'RİSK' };

/**
 * WebGL yoksa (headless/eski tarayıcı) false döner.
 * Sonuç MODÜL düzeyinde bir kez hesaplanır ve önbelleklenir: her render'da yeni
 * canvas/context açıp tarayıcının context limitini doldurmasını engeller.
 */
let webglSupportCache: boolean | null = null;
export function supportsWebGL(): boolean {
  if (webglSupportCache !== null) return webglSupportCache;
  try {
    if (typeof document === 'undefined') {
      webglSupportCache = false;
      return false;
    }
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    // test amaçlı açılan context'i serbest bırak
    const lose = gl?.getExtension('WEBGL_lose_context');
    lose?.loseContext();
    webglSupportCache = !!gl;
  } catch {
    webglSupportCache = false;
  }
  return webglSupportCache;
}

/** Test/ortam değişiminde önbelleği sıfırlar. */
export function resetWebGLSupportCache(): void {
  webglSupportCache = null;
}

export interface Scene3DProps {
  L: number;
  W: number;
  H: number;
  /** L biçimli mahalin eksik köşesi */
  corner?: Corner;
  floorH: number;
  ceilH: number;
  floorOn: boolean;
  ceilOn: boolean;
  cylId: string;
  cylCount: number;
  category: GasCategory;
  wallT: number;
  ventAreaM2: number;
  /** Duvar ve tavan hep çizilsin (dış görünüm) */
  closed: boolean;
  /** Pano, kablo tavası ve paspaslar */
  equipment: boolean;
  /** Çizilen mahal tipi */
  roomKind: RoomKind;
  roof: boolean;
  /** Duvar, tavan ve çatı saydamlığı (0-1) */
  transparency: number;
  /** Yükseltilmiş döşeme saydamlığı (0-1) */
  floorTransparency: number;
  /** Personel çizilsin mi; mahal içindekiler yalnız `occupied` iken */
  people: boolean;
  occupied: boolean;
  view: SceneView;
  /** Aynı görünüm yeniden istendiğinde kamerayı sıfırlamak için artar */
  viewNonce: number;
  sectionAxis: SectionAxis;
  sectionT: number;
  discharged: boolean;
  level: string;
}

function Clipper({ plane }: { plane: THREE.Plane | null }) {
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  // her commit sonrası çalışır (depsiz) – sonradan eklenen mesh'leri de yakalar
  useEffect(() => {
    scene.traverse((o) => {
      if (o.name === '__ground') return;
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m) return;
      (Array.isArray(m) ? m : [m]).forEach((mm) => {
        mm.clippingPlanes = plane ? [plane] : null;
        mm.clipShadows = true;
        // kesilen parçanın içi de görünsün (yarım boru, tüp)
        const side = plane ? THREE.DoubleSide : THREE.FrontSide;
        if (mm instanceof THREE.MeshStandardMaterial && mm.side !== side) {
          mm.side = side;
          mm.needsUpdate = true;
        }
      });
    });
    invalidate();
  });
  return null;
}

/** Kamera: görünüm veya mahal ölçüsü değişince yeniden kadrajlanır, sonra kullanıcıya bırakılır. */
function CameraRig({ view, nonce, dims }: { view: SceneView; nonce: number; dims: SceneDims }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  const [controls, setControls] = useState<OrbitControls | null>(null);
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.maxPolarAngle = Math.PI * 0.52;
    c.addEventListener('change', () => invalidate());
    setControls(c);
    return () => c.dispose();
  }, [camera, gl, invalidate]);
  const { l, w, total, roomBottom, roomH, storeMinX, storeHalfZ, roofH, cornerW } = dims;
  useEffect(() => {
    if (!controls) return;
    const pose = cameraPose(view, { l, w, total, roomBottom, roomH, storeMinX, storeHalfZ, roofH, cornerW }, aspect);
    const size = Math.max(l - storeMinX, w, total);
    camera.position.set(...pose.position);
    camera.fov = pose.fov;
    camera.near = view === 'ic' ? 0.05 : Math.max(0.1, size / 200);
    camera.far = size * 20 + 100;
    camera.updateProjectionMatrix();
    controls.target.set(...pose.target);
    controls.minDistance = 0.3;
    controls.maxDistance = size * 5 + 10;
    controls.update();
    invalidate();
  }, [
    controls,
    camera,
    invalidate,
    aspect,
    view,
    nonce,
    l,
    w,
    total,
    roomBottom,
    roomH,
    storeMinX,
    storeHalfZ,
    roofH,
    cornerW,
  ]);
  return null;
}

/** Metal ve boya yüzeylerine yansıma veren ortam ışığı (dosya indirmez). */
function EnvironmentLight() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = pmrem.fromScene(room, 0.04);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.38;
    return () => {
      scene.environment = null;
      target.dispose();
      room.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

function SceneContent(p: Scene3DProps & { gasOn: boolean; onInside: (inside: boolean) => void }) {
  const l = Math.max(0.5, p.L);
  const w = Math.max(0.5, p.W);
  const h = Math.max(0.5, p.H);
  const fh = Math.max(0, p.floorH);
  const ch = Math.max(0, p.ceilH);
  const wt = Math.max(0.05, p.wallT);
  const slabT = Math.max(0.1, wt);
  const total = fh + h + ch;
  const y0 = -total / 2;
  const roomBottom = y0 + fh;
  const groundY = y0 - slabT;
  const kit = useDisposable(createKit, []);
  const ground = useDisposable(() => {
    const map = concreteTexture();
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(60, 60);
    return { map, mat: new THREE.MeshStandardMaterial({ map, roughness: 0.95 }) };
  }, []);

  const { roomKind } = p;
  const cornerL = p.corner?.l ?? 0;
  const cornerW = p.corner?.w ?? 0;
  const corner = useMemo(
    () => (cornerL > 0 && cornerL < l && cornerW > 0 && cornerW < w ? { l: cornerL, w: cornerW } : undefined),
    [cornerL, cornerW, l, w],
  );
  const { nozzles: grid, mainZ } = useMemo(
    () => roomNozzles(l, w, corner, NOZZLE.maxAreaM2, NOZZLE.maxSpacingM),
    [l, w, corner],
  );
  const room = useMemo(() => withoutCorner(roomLayout(roomKind, l, w, h), l, w, corner), [roomKind, l, w, h, corner]);
  const shape = cylinderShape(p.cylId);
  const riserX = -(l / 2 + wt + 0.16);
  const bank = useMemo(() => bankLayout(p.cylCount, shape, w, riserX, y0), [p.cylCount, shape, w, riserX, y0]);
  const store = useMemo(
    () => storeRoomLayout(bank, { w, wallX: -(l / 2 + wt), floorY: y0, topY: total / 2 }),
    [bank, w, l, wt, y0, total],
  );
  const minX = store ? store.x0 - wt : -(l / 2 + wt);

  const { floorOn, ceilOn } = p;
  const layers = useMemo(() => {
    return [
      { yBottom: y0, h: fh, on: floorOn },
      { yBottom: roomBottom, h, on: true },
      { yBottom: roomBottom + h, h: ch, on: ceilOn },
    ]
      .filter((x) => x.h > 0 && x.on)
      .map((x) => {
        const levels = nozzleLevels(x.yBottom, x.h, nozzleTiers(x.h, NOZZLE.maxHeightM), 0.24);
        return {
          ...x,
          ceilingY: x.yBottom + x.h - Math.min(0.09, x.h * 0.2),
          nozzles: grid,
          levels,
          points: grid.flatMap(([nx, nz]) => levels.map((y): V3 => [nx, y, nz])),
        };
      });
  }, [grid, h, fh, ch, y0, roomBottom, floorOn, ceilOn]);
  const pipes = useMemo(
    () => buildPipePlan({ riserX, manifoldY: bank.manifoldY, layers, mainZ }),
    [riserX, bank.manifoldY, layers, mainZ],
  );
  const nozzles = useMemo(() => {
    const pts = layers.flatMap((x) => x.points);
    return {
      bodies: pts.map(([x, y, z]): Placement => ({ p: [x, y, z], s: [0.03, 0.08, 0.03] })),
      heads: pts.map(([x, y, z]): Placement => ({ p: [x, y - 0.05, z], s: [0.045, 0.03, 0.045] })),
    };
  }, [layers]);

  const clipPlane = useMemo(() => {
    if (p.sectionAxis === 'off') return null;
    const s = sectionPlane(p.sectionAxis, p.sectionT, l, w);
    return new THREE.Plane(new THREE.Vector3(...s.normal), s.constant);
  }, [p.sectionAxis, p.sectionT, l, w]);

  const door = useMemo(() => doorLayout(l, h), [l, h]);
  const people = useMemo(
    () =>
      personnelLayout({
        l,
        w,
        h,
        wallT: wt,
        occupied: p.occupied,
        roomBottom,
        groundY,
        doorX: door?.x ?? null,
        rows: p.equipment ? room.rows : [],
        unitD: room.unitD,
        store,
        corner,
      }),
    [l, w, h, wt, p.occupied, roomBottom, groundY, door, p.equipment, room, store, corner],
  );
  const inside = p.people && people.some((x) => x.path.length > 1);
  const { onInside } = p;
  useEffect(() => onInside(inside), [onInside, inside]);
  // üstten bakışta çatı yerleşimi örtmesin
  const roof = p.roof && (p.closed || p.view !== 'ust');
  const roofH = roof ? slabT + roofLayout(l, w, wt, true).rise : 0;
  const span = Math.max(l / 2 - minX, w, 2 * (store?.halfZ ?? 0), total);
  return (
    <>
      <color attach="background" args={[BACKGROUND]} />
      <fog attach="fog" args={[BACKGROUND, span * 3, span * 9 + 40]} />
      <EnvironmentLight />
      <hemisphereLight args={['#ffffff', '#5f666e', 0.35]} />
      <directionalLight
        key={span}
        position={[span * 0.35, span * 1.3, span * 0.55]}
        intensity={2.1}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-span}
        shadow-camera-right={span}
        shadow-camera-top={span}
        shadow-camera-bottom={-span}
        shadow-camera-far={span * 4}
      />
      <CameraRig
        view={p.view}
        nonce={p.viewNonce}
        dims={{
          l,
          w,
          total,
          roomBottom,
          roomH: h,
          storeMinX: minX,
          storeHalfZ: (store?.halfZ ?? 0) + wt,
          roofH,
          cornerW,
        }}
      />
      <Building
        l={l}
        w={w}
        total={total}
        roomBottom={roomBottom}
        roomH={h}
        floorVoidH={fh}
        ceilVoidH={ch}
        wallT={wt}
        slabT={slabT}
        closed={p.closed}
        roof={roof}
        transparency={p.transparency}
        floorTransparency={p.floorTransparency}
        alarm={p.discharged}
        doorOpen={p.discharged && !p.gasOn}
        door={door}
        corner={corner}
        ventAreaM2={p.ventAreaM2}
        kit={kit}
      />
      {p.equipment && <RoomEquipment plan={room} y={roomBottom} kit={kit} />}
      <Bank plan={bank} shape={shape} category={p.category} groundY={y0} kit={kit} />
      {store && (
        <StoreRoomShell
          room={store}
          wallT={wt}
          slabT={slabT}
          closed={p.closed}
          transparency={p.transparency}
          kit={kit}
        />
      )}
      <Pipes segs={pipes} kit={kit} />
      <Instances geometry={kit.cyl} material={kit.steel} items={nozzles.bodies} shadow={false} />
      <Instances geometry={kit.cyl} material={kit.steel} items={nozzles.heads} shadow={false} />
      {p.people && <People people={people} evacuating={p.discharged} kit={kit} />}
      {p.gasOn &&
        layers.map((x) => (
          <GasCloud
            key={x.yBottom}
            nozzles={x.points}
            corner={corner}
            l={l}
            w={w}
            h={x.h}
            yBottom={x.yBottom}
            opacity={CLOUD_OPACITY[p.category]}
          />
        ))}
      <mesh
        name="__ground"
        rotation-x={-Math.PI / 2}
        position={[0, groundY - 0.01, 0]}
        material={ground.mat}
        receiveShadow
      >
        <planeGeometry args={[span * 24, span * 24]} />
      </mesh>
      <Clipper plane={clipPlane} />
    </>
  );
}

export default function Scene3D(props: Scene3DProps) {
  // insanlı mahalde önce tahliye, sonra gaz (süre şematiktir)
  const [evacuate, setInside] = useState(false);
  const { discharged } = props;
  const [evacuated, setEvacuated] = useState(false);
  useEffect(() => {
    if (!discharged || !evacuate) return;
    const id = window.setTimeout(() => setEvacuated(true), EVACUATION_S * 1000);
    return () => {
      window.clearTimeout(id);
      setEvacuated(false);
    };
  }, [discharged, evacuate]);
  const gasOn = discharged && (!evacuate || evacuated);
  if (!supportsWebGL()) {
    return (
      <div className="scenefallback">
        3D önizleme bu tarayıcıda kullanılamıyor (WebGL yok). Hesap sonuçları yukarıda çalışmaya devam eder.
      </div>
    );
  }
  return (
    <div className="canvaswrap" role="img" aria-label="Mahal, tüp bankı ve borulamanın 3D önizlemesi">
      <Canvas
        shadows
        dpr={[1, 2]}
        // hareket yokken ekran kartını çalıştırma
        frameloop={props.discharged ? 'always' : 'demand'}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.localClippingEnabled = true;
        }}
      >
        <SceneContent {...props} gasOn={gasOn} onInside={setInside} />
      </Canvas>
      {props.discharged && (
        <div className={`scenechip ${props.level}`} role="status">
          {gasOn ? 'Gaz boşaltılıyor' : 'Ön alarm: personel mahalli terk ediyor'} (şematik) · insan güvenliği:{' '}
          {LEVEL_TEXT[props.level] ?? LEVEL_TEXT['uyari']}
        </div>
      )}
    </div>
  );
}

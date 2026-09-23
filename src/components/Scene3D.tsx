import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as THREE from 'three';
import { nozzleData } from '../data/validate';
import type { NozzleDef } from '../lib/calc';
import {
  buildPipePlan,
  cylinderBankLayout,
  nozzleLayout,
  nozzleLevels,
  nozzleTiers,
  openingsLayout,
  ROOF_OVERHANG,
  ROOF_PITCH_DEG,
  roofGeometry,
  sectionPlane,
  slabsForLayers,
  type SectionAxis,
  type V3,
} from '../lib/scene/geometry';

const NOZZLE_MODELS = nozzleData;
const DEFAULT_NOZZLE: NozzleDef =
  NOZZLE_MODELS.models.find((m) => m.id === NOZZLE_MODELS.defaultModel) ?? NOZZLE_MODELS.models[0];

const COLORS: Record<string, string> = { ok: '#22c55e', uyari: '#f59e0b', risk: '#ef4444' };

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

function Clipper({ plane }: { plane: THREE.Plane | null }) {
  const scene = useThree((s) => s.scene);
  // her commit sonrası çalışır (depsiz) – sonradan eklenen mesh'leri de yakalar
  useEffect(() => {
    scene.traverse((o) => {
      if (o.name === '__grid' || o.name === '__ground') return;
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m) return;
      (Array.isArray(m) ? m : [m]).forEach((mm) => {
        mm.clippingPlanes = plane ? [plane] : null;
      });
    });
  });
  return null;
}

function Controls() {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const ctl = new OrbitControls(camera, gl.domElement);
    return () => ctl.dispose();
  }, [camera, gl]);
  return null;
}

/** Kalınlıklı duvarlar: iç ölçülere dıştan eklenir (yalnızca görsel). */
function ThickWalls({
  l,
  h,
  w,
  yCenter,
  t,
  coated,
}: {
  l: number;
  h: number;
  w: number;
  yCenter: number;
  t: number;
  coated: boolean;
}) {
  const tt = Math.max(0, t);
  const outer = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(l + 2 * tt, h, w + 2 * tt)), [l, h, w, tt]);
  useEffect(() => () => outer.dispose(), [outer]);
  if (tt <= 0) return <Shell l={l} h={h} w={w} y={yCenter} />;
  const mat = coated
    ? { color: '#d9d2c5', transparent: false, opacity: 1, roughness: 0.95 }
    : { color: '#0f172a', transparent: true, opacity: 0.25, roughness: 0.9 };
  return (
    <group position={[0, yCenter, 0]}>
      {[-1, 1].map((s) => (
        <mesh key={`fb${s}`} position={[0, 0, (s * (w + tt)) / 2]} castShadow>
          <boxGeometry args={[l + 2 * tt, h, tt]} />
          <meshStandardMaterial
            color={mat.color}
            transparent={mat.transparent}
            opacity={mat.opacity}
            roughness={mat.roughness}
          />
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={`lr${s}`} position={[(s * (l + tt)) / 2, 0, 0]} castShadow>
          <boxGeometry args={[tt, h, w]} />
          <meshStandardMaterial
            color={mat.color}
            transparent={mat.transparent}
            opacity={mat.opacity}
            roughness={mat.roughness}
          />
        </mesh>
      ))}
      <lineSegments geometry={outer}>
        <lineBasicMaterial color="#64748b" />
      </lineSegments>
    </group>
  );
}

/** Döşeme plağı (yalnızca görsel). */
function FloorSlab({ l, w, yTop, th, coated }: { l: number; w: number; yTop: number; th: number; coated: boolean }) {
  const t = Math.max(0, th);
  return (
    <mesh position={[0, yTop - t / 2, 0]} receiveShadow castShadow>
      <boxGeometry args={[l + 2 * t, t, w + 2 * t]} />
      <meshStandardMaterial color={coated ? '#8a8f98' : '#1c2942'} roughness={0.9} />
    </mesh>
  );
}

function Shell({ l, h, w, y }: { l: number; h: number; w: number; y: number }) {
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(l, h, w)), [l, h, w]);
  useEffect(() => () => edges.dispose(), [edges]);
  return (
    <group position={[0, y, 0]}>
      <mesh>
        <boxGeometry args={[l, h, w]} />
        <meshStandardMaterial color="#0f172a" transparent opacity={0.25} roughness={0.9} />
      </mesh>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color="#64748b" />
      </lineSegments>
    </group>
  );
}

/** Katman dolgusu: tabandan yukarı doğru animasyonla yükselir. */
function Fill({
  L,
  W,
  H,
  yBottom,
  discharged,
  color,
  active,
}: {
  L: number;
  W: number;
  H: number;
  yBottom: number;
  discharged: boolean;
  color: string;
  active: boolean;
}) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    const target = !active ? 0.04 : discharged ? 1 : 0.02;
    const s = THREE.MathUtils.lerp(m.scale.y, target, Math.min(1, dt * 1.2));
    m.scale.y = s;
    m.position.y = yBottom + (H * s) / 2;
    (m.material as THREE.MeshStandardMaterial).opacity = !active ? 0.05 : discharged ? 0.55 : 0.08;
  });
  return (
    <mesh ref={ref} scale={[1, 0.02, 1]}>
      <boxGeometry args={[L, H, W]} />
      <meshStandardMaterial color={active ? color : '#475569'} transparent opacity={0.1} depthWrite={false} />
    </mesh>
  );
}

function Nozzle({
  position,
  showCone,
  active = true,
}: {
  position: [number, number, number];
  showCone?: boolean;
  active?: boolean;
}) {
  return (
    <group position={position}>
      <mesh>
        <cylinderGeometry args={[0.03, 0.09, 0.18, 16]} />
        <meshStandardMaterial color={active ? '#94a3b8' : '#64748b'} />
      </mesh>
      {showCone && (
        <mesh position={[0, -0.45, 0]}>
          <coneGeometry args={[0.9, 0.9, 24, 1, true]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

function Door({
  x,
  yBottom,
  zFront,
  w,
  h,
  wallT,
}: {
  x: number;
  yBottom: number;
  zFront: number;
  w: number;
  h: number;
  wallT: number;
}) {
  const tt = Math.max(0, wallT);
  return (
    <group position={[x, 0, zFront]}>
      {/* kasa – duvar kalınlığına gömülü */}
      <mesh position={[0, yBottom + h / 2, tt / 2]} castShadow>
        <boxGeometry args={[w + 0.14, h + 0.07, tt + 0.08]} />
        <meshStandardMaterial color="#334155" />
      </mesh>
      {/* kanat */}
      <mesh position={[0, yBottom + h / 2, tt + 0.025]}>
        <boxGeometry args={[w, h, 0.05]} />
        <meshStandardMaterial color="#b45309" roughness={0.8} />
      </mesh>
      {/* kol */}
      <mesh position={[w / 2 - 0.12, yBottom + h * 0.5, tt + 0.1]}>
        <sphereGeometry args={[0.035, 12, 12]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.6} roughness={0.3} />
      </mesh>
    </group>
  );
}

function Window({
  z,
  yBottom,
  xWall,
  w,
  h,
  wallT,
}: {
  z: number;
  yBottom: number;
  xWall: number;
  w: number;
  h: number;
  wallT: number;
}) {
  const tt = Math.max(0, wallT);
  return (
    <group position={[xWall, 0, z]} rotation={[0, Math.PI / 2, 0]}>
      {/* çerçeve – duvar kalınlığına gömülü */}
      <mesh position={[0, yBottom + h / 2, tt / 2]}>
        <boxGeometry args={[w + 0.12, h + 0.12, tt + 0.08]} />
        <meshStandardMaterial color="#e2e8f0" />
      </mesh>
      {/* cam */}
      <mesh position={[0, yBottom + h / 2, tt + 0.02]}>
        <boxGeometry args={[w, h, 0.04]} />
        <meshStandardMaterial color="#7dd3fc" transparent opacity={0.45} roughness={0.1} metalness={0.1} />
      </mesh>
      {/* orta kayıt */}
      <mesh position={[0, yBottom + h / 2, tt + 0.045]}>
        <boxGeometry args={[0.05, h, 0.02]} />
        <meshStandardMaterial color="#e2e8f0" />
      </mesh>
    </group>
  );
}

/** Beşik çatı sabitleri. */
/** Beşik (mahyalı) çatı: iki eğimli yüzey + mahya hattı + alın üçgenleri. */
function Roof({ l, w, yTop, coated }: { l: number; w: number; yTop: number; coated: boolean }) {
  const p = (ROOF_PITCH_DEG * Math.PI) / 180;
  const g = roofGeometry(l, w);
  const runHalf = w / 2 + ROOF_OVERHANG;
  const yC = g.rise - Math.tan(p) * (runHalf / 2);
  const tile = coated ? '#9a3412' : '#1e293b';
  const gableShape = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(0, g.rise);
    s.closePath();
    return new THREE.ShapeGeometry(s);
  }, [w, g.rise]);
  useEffect(() => () => gableShape.dispose(), [gableShape]);
  return (
    <group position={[0, yTop, 0]}>
      {/* eğimli yüzeyler */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0, yC, (s * runHalf) / 2]} rotation={[s * p, 0, 0]} castShadow>
          <boxGeometry args={[g.panelLen, 0.12, g.slopeLen]} />
          <meshStandardMaterial color={tile} roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {/* mahya hattı */}
      <mesh position={[0, g.rise + 0.03, 0]} castShadow>
        <boxGeometry args={[g.panelLen, 0.12, 0.34]} />
        <meshStandardMaterial color={coated ? '#7c2d12' : '#0f172a'} roughness={0.9} />
      </mesh>
      {/* alın üçgenleri */}
      {[-1, 1].map((s) => (
        <mesh key={`g${s}`} geometry={gableShape} position={[(s * l) / 2, 0, 0]} rotation={[0, (s * Math.PI) / 2, 0]}>
          <meshStandardMaterial
            color={coated ? '#d9d2c5' : '#0f172a'}
            transparent={!coated}
            opacity={coated ? 1 : 0.25}
            roughness={0.95}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}

/** İki nokta arası boru (silindir, quaternion ile yönlendirilir). */
function Pipe({ a, b, r = 0.045, color = '#38bdf8' }: { a: V3; b: V3; r?: number; color?: string }) {
  const { mid, quat, len } = useMemo(() => {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const mid = va.add(vb).multiplyScalar(0.5);
    return { mid, quat, len };
  }, [a, b]);
  if (len < 1e-6) return null;
  return (
    <mesh position={mid} quaternion={quat}>
      <cylinderGeometry args={[r, r, len, 12]} />
      <meshStandardMaterial color={color} roughness={0.4} metalness={0.3} />
    </mesh>
  );
}

function GasCylinder({ position }: { position: V3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.03, 0]}>
        <cylinderGeometry args={[0.3, 0.32, 0.06, 20]} />
        <meshStandardMaterial color="#7f1d1d" />
      </mesh>
      <mesh position={[0, 0.86, 0]}>
        <cylinderGeometry args={[0.28, 0.28, 1.6, 20]} />
        <meshStandardMaterial color="#dc2626" roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[0, 1.66, 0]}>
        <sphereGeometry args={[0.28, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#dc2626" roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[0, 1.78, 0]}>
        <cylinderGeometry args={[0.07, 0.07, 0.24, 12]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.3} />
      </mesh>
    </group>
  );
}

export default function Scene3D({
  L,
  W,
  H,
  floorH,
  ceilH,
  floorOn,
  ceilOn,
  cylCount,
  wallT,
  coated,
  sectionAxis,
  sectionT,
  discharged,
  level,
}: {
  L: number;
  W: number;
  H: number;
  floorH: number;
  ceilH: number;
  floorOn: boolean;
  ceilOn: boolean;
  cylCount: number;
  wallT: number;
  coated: boolean;
  sectionAxis: SectionAxis;
  sectionT: number;
  discharged: boolean;
  level: string;
}) {
  const webgl = supportsWebGL();
  const l = Math.max(0.5, L),
    w = Math.max(0.5, W),
    h = Math.max(0.5, H);
  const fh = Math.max(0, floorH),
    ch = Math.max(0, ceilH);
  const color = COLORS[level] ?? COLORS['uyari'];
  // alt boşluk / mahal / üst boşluk katmanları (yüksekliği 0 olan çizilmez)
  const placed = useMemo(() => {
    const layers = [
      { kind: 'floor', h: fh, on: floorOn },
      { kind: 'room', h, on: true },
      { kind: 'ceil', h: ch, on: ceilOn },
    ].filter((x) => x.h > 0);
    const total = layers.reduce((a, x) => a + x.h, 0);
    let cursor = -total / 2;
    return layers.map((x) => {
      const yBottom = cursor;
      const yCenter = cursor + x.h / 2;
      cursor += x.h;
      return { ...x, yBottom, yCenter };
    });
  }, [fh, h, ch, floorOn, ceilOn]);
  const total = useMemo(() => placed.reduce((a, x) => a + x.h, 0), [placed]);
  const room = placed.find((p) => p.kind === 'room');
  const wt = Math.max(0, wallT);
  const slabT = Math.max(0.1, wt);
  const maxDim = Math.max(l + 2 * wt, w + 2 * wt, total);
  const openings = useMemo(() => openingsLayout(l, h, w), [l, h, w]);
  // tüp bankı: odanın solunda, zemin kotunda (döşeme plağı yanında)
  const stackBottom = -total / 2;
  const groundY = stackBottom - slabT;
  const bankX = -(l / 2 + 1.8);
  const bank = useMemo(() => cylinderBankLayout(cylCount), [cylCount]);
  const bankTopY = groundY + 1.9;
  const clipPlane = useMemo(() => {
    if (sectionAxis === 'off') return null;
    const p = sectionPlane(sectionAxis, sectionT, l, w);
    return new THREE.Plane(new THREE.Vector3(...p.normal), p.constant);
  }, [sectionAxis, sectionT, l, w]);
  // dinamik nozul yerleşimi: mahal alanına göre ızgara + yükseklik kırılımı
  const nozzleGrid = useMemo(() => nozzleLayout(l, w, DEFAULT_NOZZLE.maxAreaM2, DEFAULT_NOZZLE.maxSpacingM), [l, w]);
  const layerPlans = useMemo(
    () =>
      placed.map((p) => ({
        on: p.on,
        ceilingY: p.yBottom + p.h - 0.06,
        nozzles: nozzleGrid,
        levels: nozzleLevels(p.yBottom, p.h, nozzleTiers(p.h, DEFAULT_NOZZLE.maxHeightM)),
      })),
    [placed, nozzleGrid],
  );
  // bağlantılı borulama: bank → sürekli yükseltici → katman hatları → nozul inişleri
  const pipes = useMemo(
    () => buildPipePlan({ l, bankX, bankTopY, layers: layerPlans }),
    [l, bankX, bankTopY, layerPlans],
  );
  // tüm hook'lar çağrıldıktan SONRA koşullu dönüş (hook sırası korunur)
  if (!webgl) {
    return (
      <div className="scenefallback">
        3D önizleme bu tarayıcıda kullanılamıyor (WebGL yok). Hesap sonuçları yukarıda çalışmaya devam eder.
      </div>
    );
  }
  return (
    <div className="canvaswrap">
      <Canvas
        shadows
        camera={{ position: [maxDim * 1.4, maxDim * 0.9, maxDim * 1.4], fov: 45 }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.localClippingEnabled = true;
        }}
      >
        <hemisphereLight args={['#d8ecff', '#20293a', 0.55]} />
        <ambientLight intensity={0.35} />
        <directionalLight
          position={[maxDim, maxDim * 1.2, maxDim * 0.6]}
          intensity={1.4}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-maxDim * 1.5}
          shadow-camera-right={maxDim * 1.5}
          shadow-camera-top={maxDim * 1.5}
          shadow-camera-bottom={-maxDim * 1.5}
        />
        <Clipper plane={clipPlane} />
        {placed.map((x, i) => (
          <group key={i}>
            {/* tüm katmanlar kalın duvar alır (boşluklar dahil) */}
            <ThickWalls l={l} h={x.h} w={w} yCenter={x.yCenter} t={wt} coated={coated} />
            <Fill L={l} W={w} H={x.h} yBottom={x.yBottom} discharged={discharged} color={color} active={x.on} />
            {/* dinamik nozullar: alan ızgarası × yükseklik sıraları */}
            {layerPlans[i].nozzles.flatMap(([nx, nz], ni) =>
              layerPlans[i].levels.map((ny, li) => (
                <Nozzle key={`nz-${ni}-${li}`} position={[nx, ny, nz]} showCone={x.on} active={x.on} />
              )),
            )}
          </group>
        ))}
        {/* katman taban plakları (en alt: zemin plağı) */}
        {slabsForLayers(
          placed.map((p) => p.yBottom),
          slabT,
        ).map((s, i) => (
          <FloorSlab key={i} l={l} w={w} yTop={s.yTop} th={s.th} coated={coated} />
        ))}
        {room && (
          <>
            {/* tahliye kapağı – arka cephe (pencerelerle çakışmasın) */}
            <mesh position={[-l / 4, room.yCenter, -(w / 2 + wt) - 0.02]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[Math.min(1.2, room.h * 0.4), Math.min(1.2, room.h * 0.4)]} />
              <meshBasicMaterial color="#f97316" side={THREE.DoubleSide} />
            </mesh>
            {/* kapı – ön cephe */}
            {openings.door && (
              <Door
                x={openings.door.x}
                yBottom={room.yBottom + openings.door.yOff}
                zFront={w / 2}
                w={openings.door.w}
                h={openings.door.h}
                wallT={wt}
              />
            )}
            {/* pencereler – sağ cephe */}
            {openings.windows.map((win, i) => (
              <Window
                key={i}
                z={win.z}
                yBottom={room.yBottom + win.yOff}
                xWall={l / 2}
                w={win.w}
                h={win.h}
                wallT={wt}
              />
            ))}
          </>
        )}
        {/* beşik çatı – en üst katmanın üstü */}
        <Roof l={l} w={w} yTop={total / 2} coated={coated} />
        {/* tüp bankı – hesaplanan adet */}
        <group position={[bankX, groundY, 0]}>
          {bank.map(([dx, dz], i) => (
            <GasCylinder key={i} position={[dx, 0, dz]} />
          ))}
          {bank.length > 1 && (
            <Pipe
              a={[bank[0][0], bankTopY - groundY, bank[0][1]]}
              b={[bank[bank.length - 1][0], bankTopY - groundY, bank[bank.length - 1][1]]}
              r={0.06}
            />
          )}
        </group>
        {/* temsili borulama (mavi: aktif hat, gri: korumasız boşluktaki hat) */}
        {pipes.map((p, i) => (
          <Pipe key={i} a={p.a} b={p.b} color={p.active ? '#38bdf8' : '#64748b'} />
        ))}
        <mesh name="__ground" rotation-x={-Math.PI / 2} position={[0, groundY - 0.02, 0]} receiveShadow>
          <planeGeometry args={[maxDim * 4, maxDim * 4]} />
          <shadowMaterial opacity={0.35} />
        </mesh>
        <gridHelper
          name="__grid"
          args={[Math.ceil(maxDim * 2), Math.ceil(maxDim * 2), '#33507e', '#1e293b']}
          position={[0, groundY - 0.06, 0]}
        />
        <Controls />
      </Canvas>
    </div>
  );
}

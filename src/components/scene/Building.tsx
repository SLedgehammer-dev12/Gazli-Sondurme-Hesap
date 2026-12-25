import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Corner, DoorOpening, V3 } from '../../lib/scene/geometry';
import { roofLayout, spread } from '../../lib/scene/layout';
import { Instances, useDisposable, type Kit, type Placement } from './Instances';
import Roof from './Roof';
import { Box, CutAway, useTransparency } from './parts';
import { epoxyTexture, raisedFloorTexture, signTexture } from './textures';

export interface BuildingProps {
  l: number;
  w: number;
  /** Tüm katmanların toplam yüksekliği; taban -total/2 */
  total: number;
  roomBottom: number;
  roomH: number;
  floorVoidH: number;
  ceilVoidH: number;
  wallT: number;
  slabT: number;
  closed: boolean;
  /** Çatı çizilsin mi (maket görünümünde yalnız sağ uç) */
  roof: boolean;
  alarm: boolean;
  /** Tahliye sırasında kapı açık */
  doorOpen: boolean;
  /** Duvar, tavan ve çatı saydamlığı (0-1) */
  transparency: number;
  /** Yükseltilmiş döşeme saydamlığı (0-1) */
  floorTransparency: number;
  door: DoorOpening | null;
  /** L biçimli mahalin eksik köşesi: dolu blok olarak çizilir */
  corner?: Corner;
  ventAreaM2: number;
  kit: Kit;
}

export default function Building(b: BuildingProps) {
  const {
    l,
    w,
    total,
    roomBottom,
    roomH,
    floorVoidH,
    ceilVoidH,
    wallT: t,
    slabT,
    closed,
    roof,
    alarm,
    doorOpen,
    door,
    corner,
    kit,
  } = b;
  const y0 = -total / 2;
  const y1 = total / 2;
  const roomTop = roomBottom + roomH;
  const res = useDisposable(() => {
    const raised = raisedFloorTexture();
    const epoxy = epoxyTexture();
    for (const x of [raised, epoxy]) x.wrapS = x.wrapT = THREE.RepeatWrapping;
    raised.repeat.set(l / 1.2, w / 1.2);
    epoxy.repeat.set(l / 2, w / 2);
    const gasSign = signTexture(['GAZ BOŞALDI', 'GİRMEYİN'], '#b3161b', '#ffffff');
    const exitSign = signTexture(['ÇIKIŞ'], '#0b8f47', '#ffffff');
    return {
      raised,
      epoxy,
      gasSign,
      exitSign,
      wall: new THREE.MeshStandardMaterial({ color: '#d3d8d8', roughness: 0.92 }),
      skirting: new THREE.MeshStandardMaterial({ color: '#5d6b78', roughness: 0.7 }),
      slab: new THREE.MeshStandardMaterial({ color: '#8b8f93', roughness: 0.95 }),
      floor: new THREE.MeshStandardMaterial({ map: floorVoidH > 0 ? raised : epoxy, roughness: 0.42, metalness: 0.05 }),
      panel: new THREE.MeshStandardMaterial({ color: '#b9c0c6', roughness: 0.35, metalness: 0.85 }),
      ceiling: new THREE.MeshStandardMaterial({ color: '#eef0f0', roughness: 0.95 }),
      door: new THREE.MeshStandardMaterial({ color: '#66788a', roughness: 0.45, metalness: 0.35 }),
      vent: new THREE.MeshStandardMaterial({ color: '#d9772b', roughness: 0.5, metalness: 0.3 }),
      light: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#f3f8ff', emissiveIntensity: 1.6 }),
      exit: new THREE.MeshBasicMaterial({ map: exitSign }),
      edges: new THREE.EdgesGeometry(new THREE.BoxGeometry(l + 2 * t, total, w + 2 * t)),
      edgeMat: new THREE.LineBasicMaterial({ color: '#7f8ea3', transparent: true, opacity: 0.45 }),
    };
  }, [l, w, t, total, floorVoidH > 0]);

  useTransparency([res.wall, res.skirting, res.ceiling, res.door], b.transparency);
  // boşluk yoksa döşeme beton plağın üstündedir; saydamlaştırmanın anlamı yok
  const floorClear = floorVoidH > 0 ? b.floorTransparency : 0;
  useTransparency([res.floor], floorClear);
  // alttaki taşıyıcı sac ikinci bir perde oluşturup boruyu soldurmasın
  useTransparency([res.panel], floorClear > 0 ? 1 : 0);

  const lights = useMemo(
    () =>
      // armatürler nozul sıralarının arasına denk gelir
      spread(Math.max(l - 3, 0.1), 2.6, 20).flatMap((x) =>
        spread(w, 2.8, 12).map((z): Placement => ({ p: [x, roomTop - 0.05, z], s: [1.25, 0.05, 0.16] })),
      ),
    [l, w, roomTop],
  );
  const detectors = useMemo(
    () =>
      spread(l, 5, 14).flatMap((x) =>
        spread(w, 5, 10).map((z): Placement => ({
          p: [x + 1.1 * Math.min(1, l / 6), roomTop - 0.03, z],
          s: [0.055, 0.05, 0.055],
        })),
      ),
    [l, w, roomTop],
  );
  const pedestals = useMemo(() => {
    if (floorVoidH <= 0) return [];
    const pitch = Math.max(0.6, Math.sqrt((l * w) / 1500));
    return spread(l, pitch, 200).flatMap((x) =>
      spread(w, pitch, 200).map((z): Placement => ({ p: [x, y0 + floorVoidH / 2, z], s: [0.016, floorVoidH, 0.016] })),
    );
  }, [l, w, floorVoidH, y0]);

  /** Asma tavan taşıyıcı ızgarası: levhalar gizliyken de tavan kotunu gösterir. */
  const tBars = useMemo((): Placement[] => {
    const step = Math.max(0.6, Math.max(l, w) / 40);
    return [
      ...spread(l, step, 60).map((x): Placement => ({ p: [x, roomTop, 0], s: [0.018, 0.018, w] })),
      ...spread(w, step, 60).map((z): Placement => ({ p: [0, roomTop, z], s: [l, 0.018, 0.018] })),
    ];
  }, [l, w, roomTop]);

  const cutX = roofLayout(l, w, t, false).x0;
  const wallMat = res.wall;
  const vent = Math.min(1.2, roomH * 0.35, Math.max(0.2, Math.sqrt(Math.max(0, b.ventAreaM2))));
  const ventY = roomTop - 0.15 - vent / 2;
  const cast = closed;
  // arka duvardaki parçalar eksik köşenin solunda kalır
  const backRight = corner ? l / 2 - corner.l : l / 2;
  const ventX = Math.max(-l / 2 + vent / 2, Math.min(-l / 4, backRight - vent / 2 - 0.1));

  return (
    <>
      <lineSegments geometry={res.edges} material={res.edgeMat} />
      {/* zemin plağı ve bitmiş döşeme */}
      <Box p={[0, y0 - slabT / 2, 0]} s={[l + 2 * t, slabT, w + 2 * t]} mat={res.slab} kit={kit} cast />
      {floorVoidH > 0 && <Box p={[0, roomBottom - 0.02, 0]} s={[l, 0.035, w]} mat={res.panel} kit={kit} />}
      <Instances geometry={kit.cyl} material={kit.steel} items={pedestals} shadow={false} />
      <mesh rotation-x={-Math.PI / 2} position={[0, roomBottom + 0.002, 0]} material={res.floor} receiveShadow>
        <planeGeometry args={[l, w]} />
      </mesh>

      {/* arka duvar (−Z): tahliye kapağı ve siren */}
      <CutAway point={[0, 0, -w / 2 - t]} normal={[0, 0, -1]} closed={closed}>
        <Box p={[0, 0, -w / 2 - t / 2]} s={[l + 2 * t, total, t]} mat={wallMat} kit={kit} cast={cast} />
        <Box p={[0, roomBottom + 0.05, -w / 2 + 0.006]} s={[l, 0.1, 0.012]} mat={res.skirting} kit={kit} />
        <group position={[ventX, ventY, -w / 2 - t / 2]}>
          <Box p={[0, 0, 0]} s={[vent + 0.08, vent + 0.08, t + 0.04]} mat={kit.dark} kit={kit} />
          {[0, 1, 2, 3, 4].map((i) => (
            <mesh
              key={i}
              geometry={kit.box}
              material={res.vent}
              position={[0, vent * (-0.4 + i * 0.2), t / 2 + 0.02]}
              rotation={[alarm ? -1.2 : -0.35, 0, 0]}
              scale={[vent, vent * 0.17, 0.012]}
            />
          ))}
        </group>
        <Beacon
          p={[Math.min(l / 4, backRight - 0.2), roomTop - Math.min(0.45, roomH * 0.2), -w / 2 + 0.05]}
          on={alarm}
          kit={kit}
        />
      </CutAway>

      {corner && (
        <Box
          p={[l / 2 - corner.l / 2, 0, -w / 2 + corner.w / 2]}
          s={[corner.l, total, corner.w]}
          mat={wallMat}
          kit={kit}
          cast={cast}
        />
      )}

      {/* sol duvar (−X): boru geçişi */}
      <CutAway point={[-l / 2 - t, 0, 0]} normal={[-1, 0, 0]} closed={closed}>
        <Box p={[-l / 2 - t / 2, 0, 0]} s={[t, total, w]} mat={wallMat} kit={kit} cast={cast} />
        <Box p={[-l / 2 + 0.006, roomBottom + 0.05, 0]} s={[0.012, 0.1, w]} mat={res.skirting} kit={kit} />
      </CutAway>

      {/* sağ duvar (+X) */}
      <CutAway point={[l / 2 + t, 0, 0]} normal={[1, 0, 0]} closed={closed}>
        <Box p={[l / 2 + t / 2, 0, 0]} s={[t, total, w]} mat={wallMat} kit={kit} cast={cast} />
        <Box p={[l / 2 - 0.006, roomBottom + 0.05, 0]} s={[0.012, 0.1, w]} mat={res.skirting} kit={kit} />
      </CutAway>

      {/* ön duvar (+Z): kapı, uyarı levhası, söndürme kontrol paneli */}
      <CutAway point={[0, 0, w / 2 + t]} normal={[0, 0, 1]} closed={closed}>
        <Box p={[0, 0, w / 2 + t / 2]} s={[l + 2 * t, total, t]} mat={wallMat} kit={kit} cast={cast} />
        {door && (
          <group position={[door.x, roomBottom, w / 2 + t / 2]}>
            <Box p={[0, door.h / 2, 0]} s={[door.w + 0.14, door.h + 0.07, t + 0.05]} mat={kit.dark} kit={kit} />
            <DoorLeaf door={door} wallT={t} open={doorOpen} animate={alarm} mat={res.door} kit={kit} />
            {/* içte çıkış, dışta gaz uyarısı */}
            <mesh
              position={[0, door.h + 0.2, -t / 2 - 0.03]}
              rotation-y={Math.PI}
              scale={[0.5, 0.19, 1]}
              material={res.exit}
            >
              <planeGeometry />
            </mesh>
            <mesh position={[0, door.h + 0.22, t / 2 + 0.04]} scale={[0.7, 0.26, 1]}>
              <planeGeometry />
              <meshBasicMaterial map={res.gasSign} color={alarm ? '#ffffff' : '#5a5050'} />
            </mesh>
            {/* söndürme kontrol paneli: içte ve dışta görülebilir */}
            {[-1, 1].map((s) => (
              <group key={s} position={[door.w / 2 + 0.45, Math.min(1.45, roomH * 0.55), s * (t / 2 + 0.05)]}>
                <Box p={[0, 0, 0]} s={[0.36, 0.42, 0.1]} mat={kit.red} kit={kit} />
                <Box p={[0, 0.08, s * 0.055]} s={[0.26, 0.12, 0.01]} mat={kit.dark} kit={kit} />
                <Box p={[-0.08, -0.1, s * 0.06]} s={[0.08, 0.08, 0.03]} mat={kit.white} kit={kit} />
                <Box p={[0.08, -0.1, s * 0.06]} s={[0.08, 0.08, 0.03]} mat={res.vent} kit={kit} />
              </group>
            ))}
          </group>
        )}
      </CutAway>

      {/* aydınlatma ve dedektörler tavanla birlikte değil, hep görünür */}
      <Instances geometry={kit.box} material={res.light} items={lights} shadow={false} />
      <Instances geometry={kit.cyl} material={kit.white} items={detectors} shadow={false} />

      {ceilVoidH > 0 && (
        <CutAway point={[0, roomTop, 0]} normal={[0, 1, 0]} closed={closed}>
          <Box p={[0, roomTop + 0.012, 0]} s={[l, 0.02, w]} mat={res.ceiling} kit={kit} />
        </CutAway>
      )}
      {ceilVoidH > 0 && <Instances geometry={kit.box} material={kit.white} items={tBars} shadow={false} />}
      {/* çatı kapalı binada tavan plağını da çizer */}
      {!(roof && closed) && (
        <CutAway point={[0, y1, 0]} normal={[0, 1, 0]} closed={closed}>
          <Box p={[0, y1 + slabT / 2, 0]} s={[l + 2 * t, slabT, w + 2 * t]} mat={res.ceiling} kit={kit} cast={cast} />
        </CutAway>
      )}
      {/* çatının örttüğü uçta asma tavan levhaları da görünür */}
      {roof && !closed && ceilVoidH > 0 && (
        <Box p={[(cutX + l / 2) / 2, roomTop + 0.014, 0]} s={[l / 2 - cutX, 0.016, w]} mat={res.ceiling} kit={kit} />
      )}
      {roof && (
        <Roof transparency={b.transparency} l={l} w={w} wallT={t} baseY={y1} slabT={slabT} closed={closed} kit={kit} />
      )}
    </>
  );
}

/** Dışa açılan kaçış kapısı; duvar dolu kutu olduğundan iç yüz ayrı parçadır ve kapı açıkken gizlenir. */
function DoorLeaf({
  door,
  wallT: t,
  open,
  animate,
  mat,
  kit,
}: {
  door: DoorOpening;
  wallT: number;
  open: boolean;
  animate: boolean;
  mat: THREE.Material;
  kit: Kit;
}) {
  const hinge = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (!hinge.current) return;
    const target = open ? -1.65 : 0;
    // animasyon yalnız deşarj canlandırmasında sürer; sıfırlanınca kapı hemen kapanır
    hinge.current.rotation.y = animate ? THREE.MathUtils.damp(hinge.current.rotation.y, target, 5, dt) : target;
  });
  const face = (x: number, s: 1 | -1) => (
    <>
      <Box p={[x, door.h / 2, 0]} s={[door.w, door.h, 0.03]} mat={mat} kit={kit} />
      <Box p={[x, door.h * 0.48, s * 0.04]} s={[door.w * 0.75, 0.04, 0.05]} mat={kit.steel} kit={kit} />
    </>
  );
  return (
    <>
      <group ref={hinge} position={[-door.w / 2, 0, t / 2 + 0.042]}>
        {face(door.w / 2, 1)}
      </group>
      <group position={[0, 0, -t / 2 - 0.042]} visible={!open}>
        {face(0, -1)}
      </group>
    </>
  );
}

/** Sesli/ışıklı alarm: deşarjda yanıp söner. */
function Beacon({ p, on, kit }: { p: V3; on: boolean; kit: Kit }) {
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    if (mat.current) mat.current.emissiveIntensity = on && clock.elapsedTime % 1 < 0.5 ? 4 : on ? 0.4 : 0.1;
  });
  return (
    <group position={p}>
      <Box p={[0, 0, 0]} s={[0.16, 0.2, 0.08]} mat={kit.red} kit={kit} />
      <mesh position={[0, 0.02, 0.07]} scale={0.055} geometry={kit.ball}>
        <meshStandardMaterial ref={mat} color="#ff5a4f" emissive="#ff2a1f" />
      </mesh>
    </group>
  );
}

import * as THREE from 'three';
import type { StoreRoom } from '../../lib/scene/layout';
import { useDisposable, type Kit } from './Instances';
import { Box, CutAway, useTransparency } from './parts';
import { epoxyTexture, signTexture } from './textures';

/** Ortak duvar gizlendiğinde iki odanın ayrımını gösteren kesik duvar yüksekliği (m). */
const STUB_H = 0.5;

/** Söndürme tüpü odası: pano odasına bitişik, kendi kapısı ve havalandırması olan kapalı hacim. */
export default function StoreRoomShell({
  room,
  wallT: t,
  slabT,
  closed,
  transparency,
  kit,
}: {
  room: StoreRoom;
  wallT: number;
  slabT: number;
  closed: boolean;
  transparency: number;
  kit: Kit;
}) {
  const { x0, x1, halfZ, floorY, topY, door } = room;
  const lx = x1 - x0;
  const cx = (x0 + x1) / 2;
  const h = topY - floorY;
  const cy = (topY + floorY) / 2;
  const res = useDisposable(() => {
    const tex = epoxyTexture();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(lx / 2, halfZ);
    const name = signTexture(['SÖNDÜRME GAZI', 'TÜP ODASI'], '#b3161b', '#ffffff');
    return {
      floor: new THREE.MeshStandardMaterial({ map: tex, color: '#c3c8c4', roughness: 0.5 }),
      name,
      sign: new THREE.MeshBasicMaterial({ map: name }),
      wall: new THREE.MeshStandardMaterial({ color: '#c9cfcc', roughness: 0.92 }),
      slab: new THREE.MeshStandardMaterial({ color: '#8b8f93', roughness: 0.95 }),
      roof: new THREE.MeshStandardMaterial({ color: '#eef0f0', roughness: 0.95 }),
      door: new THREE.MeshStandardMaterial({ color: '#8c2f2b', roughness: 0.45, metalness: 0.3 }),
      line: new THREE.MeshStandardMaterial({ color: '#e8b400', roughness: 0.6 }),
      light: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#f3f8ff', emissiveIntensity: 1.6 }),
      plane: new THREE.PlaneGeometry(1, 1),
    };
  }, [lx, halfZ]);

  useTransparency([res.wall, res.roof, res.door], transparency);

  const louver = Math.min(0.5, lx * 0.3);
  return (
    <>
      <Box p={[cx - t / 2, floorY - slabT / 2, 0]} s={[lx + t, slabT, 2 * (halfZ + t)]} mat={res.slab} kit={kit} cast />
      <mesh
        rotation-x={-Math.PI / 2}
        position={[cx, floorY + 0.002, 0]}
        scale={[lx, 2 * halfZ, 1]}
        geometry={res.plane}
        material={res.floor}
        receiveShadow
      />
      {/* bakım koridoru sınırı */}
      <Box p={[door.x + 0.38, floorY + 0.004, 0]} s={[0.06, 0.006, 2 * halfZ - 0.2]} mat={res.line} kit={kit} />
      <Box p={[x1 + t / 2, floorY + STUB_H / 2, 0]} s={[t * 0.96, STUB_H, 2 * halfZ]} mat={res.wall} kit={kit} />

      {/* arka duvar (−Z): oda levhası ve havalandırma menfezi */}
      <CutAway point={[0, 0, -halfZ - t]} normal={[0, 0, -1]} closed={closed}>
        <Box p={[cx - t / 2, cy, -halfZ - t / 2]} s={[lx + t, h, t]} mat={res.wall} kit={kit} cast={closed} />
        <mesh
          position={[cx, floorY + h * 0.6, -halfZ + 0.01]}
          scale={[Math.min(1.1, lx * 0.6), Math.min(1.1, lx * 0.6) * 0.375, 1]}
          geometry={res.plane}
          material={res.sign}
        />
        {[0, 1, 2, 3].map((i) => (
          <Box
            key={i}
            p={[x0 + louver / 2 + 0.2, floorY + 0.3 + i * 0.07, -halfZ + 0.01]}
            s={[louver, 0.04, 0.02]}
            mat={kit.dark}
            kit={kit}
          />
        ))}
      </CutAway>

      {/* dış duvar (−X) */}
      <CutAway point={[x0 - t, 0, 0]} normal={[-1, 0, 0]} closed={closed}>
        <Box p={[x0 - t / 2, cy, 0]} s={[t, h, 2 * halfZ]} mat={res.wall} kit={kit} cast={closed} />
      </CutAway>

      {/* ön duvar (+Z): koridora açılan kapı ve girişteki levha */}
      <CutAway point={[0, 0, halfZ + t]} normal={[0, 0, 1]} closed={closed}>
        <Box p={[cx - t / 2, cy, halfZ + t / 2]} s={[lx + t, h, t]} mat={res.wall} kit={kit} cast={closed} />
        <group position={[door.x, floorY, halfZ + t / 2]}>
          <Box p={[0, door.h / 2, 0]} s={[door.w + 0.1, door.h + 0.06, t + 0.04]} mat={kit.dark} kit={kit} />
          <Box p={[0, door.h / 2, 0]} s={[door.w, door.h, t + 0.07]} mat={res.door} kit={kit} />
          {[-1, 1].map((s) => (
            <Box
              key={s}
              p={[door.w / 2 - 0.12, door.h * 0.48, s * (t / 2 + 0.06)]}
              s={[0.14, 0.03, 0.05]}
              mat={kit.steel}
              kit={kit}
            />
          ))}
          <mesh
            position={[0, door.h * 0.74, t / 2 + 0.045]}
            scale={[0.6, 0.225, 1]}
            geometry={res.plane}
            material={res.sign}
          />
        </group>
      </CutAway>

      <Box p={[cx, topY - 0.05, 0]} s={[0.16, 0.05, Math.min(1.25, halfZ)]} mat={res.light} kit={kit} />
      <CutAway point={[0, topY, 0]} normal={[0, 1, 0]} closed={closed}>
        <Box
          p={[cx - t / 2, topY + slabT / 2, 0]}
          s={[lx + t, slabT, 2 * (halfZ + t)]}
          mat={res.roof}
          kit={kit}
          cast={closed}
        />
      </CutAway>
    </>
  );
}

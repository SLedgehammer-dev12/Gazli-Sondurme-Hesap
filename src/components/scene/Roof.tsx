import { useMemo } from 'react';
import * as THREE from 'three';
import type { V3 } from '../../lib/scene/geometry';
import { roofLayout } from '../../lib/scene/layout';
import { between, Instances, useDisposable, type Kit, type Placement } from './Instances';
import { Box, useTransparency } from './parts';

/**
 * Trapez sac beşik çatı. Maket görünümünde yalnız sağ uç çizilir ve kesit kenarında çelik
 * makas görünür; böylece çatı odanın içini kapatmaz. `closed` iken tamamı çizilir.
 */
export default function Roof({
  l,
  w,
  wallT,
  baseY,
  slabT,
  closed,
  transparency,
  kit,
}: {
  l: number;
  w: number;
  wallT: number;
  /** Tavan plağının alt kotu */
  baseY: number;
  slabT: number;
  closed: boolean;
  transparency: number;
  kit: Kit;
}) {
  const r = roofLayout(l, w, wallT, closed);
  const { x0, x1, halfW, eave, rise, angle } = r;
  const y = baseY + slabT;
  const lx = x1 - x0;
  const cx = (x0 + x1) / 2;
  const run = halfW + eave;
  const slope = run / Math.cos(angle);
  const res = useDisposable(() => {
    const tri = new THREE.Shape();
    tri.moveTo(-halfW, 0);
    tri.lineTo(halfW, 0);
    tri.lineTo(0, rise);
    tri.closePath();
    return {
      gable: new THREE.ShapeGeometry(tri),
      sheet: new THREE.MeshStandardMaterial({ color: '#5b6f82', roughness: 0.45, metalness: 0.45 }),
      rib: new THREE.MeshStandardMaterial({ color: '#6a7f93', roughness: 0.45, metalness: 0.45 }),
      wall: new THREE.MeshStandardMaterial({ color: '#d3d8d8', roughness: 0.92, side: THREE.DoubleSide }),
      slab: new THREE.MeshStandardMaterial({ color: '#c3c7c8', roughness: 0.95 }),
    };
  }, [halfW, rise]);

  useTransparency([res.sheet, res.rib, res.wall, res.slab], transparency);

  const parts = useMemo(() => {
    const ribs: Placement[] = [];
    const n = Math.min(240, Math.max(2, Math.round(lx / 0.35)));
    for (const s of [-1, 1]) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), s * angle);
      for (let i = 0; i < n; i++) {
        ribs.push({
          p: [x0 + ((i + 0.5) * lx) / n, y + rise - (run / 2) * Math.tan(angle) + 0.05, (s * run) / 2],
          s: [0.07, 0.045, slope],
          q,
        });
      }
    }
    // makas: alt başlık, üst başlıklar, dikme ve çaprazlar
    const at = (z: number, k: number): V3 => [x0 + 0.04, y + 0.05 + k * (rise - 0.08) * (1 - Math.abs(z) / halfW), z];
    const truss: Placement[] = [];
    const bays = Math.max(2, Math.round(halfW / 1.2));
    for (const s of [-1, 1]) {
      truss.push(between(at(s * halfW, 0), at(0, 0), 0.035), between(at(s * halfW, 1), at(0, 1), 0.035));
      for (let i = 0; i < bays; i++) {
        const z0 = (s * halfW * i) / bays;
        const z1 = (s * halfW * (i + 1)) / bays;
        truss.push(between(at(z0, 0), at(z0, 1), 0.02), between(at(z0, 1), at(z1, 0), 0.02));
      }
    }
    const vents = [0.3, 0.7].map((k): V3 => [x0 + lx * k, y + rise + 0.12, 0]);
    return { ribs, truss, vents };
  }, [x0, lx, y, rise, run, angle, slope, halfW]);

  return (
    <>
      <Box
        p={[(x0 + r.wallX1) / 2, baseY + slabT / 2, 0]}
        s={[r.wallX1 - x0, slabT * 0.98, 2 * halfW]}
        mat={res.slab}
        kit={kit}
        cast={closed}
      />
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh
            geometry={kit.box}
            material={res.sheet}
            position={[cx, y + rise - (run / 2) * Math.tan(angle) + 0.02, (s * run) / 2]}
            rotation-x={s * angle}
            scale={[lx, 0.05, slope]}
            castShadow={closed}
            receiveShadow
          />
          {/* oluk */}
          <Box p={[cx, y - eave * Math.tan(angle) - 0.03, s * run]} s={[lx, 0.1, 0.12]} mat={kit.steel} kit={kit} />
        </group>
      ))}
      <Instances geometry={kit.box} material={res.rib} items={parts.ribs} shadow={false} />
      <Box p={[cx, y + rise + 0.05, 0]} s={[lx, 0.06, 0.36]} mat={res.rib} kit={kit} />
      <mesh geometry={res.gable} material={res.wall} position={[r.wallX1, y, 0]} rotation-y={Math.PI / 2} />
      {closed ? (
        <mesh geometry={res.gable} material={res.wall} position={[-r.wallX1, y, 0]} rotation-y={Math.PI / 2} />
      ) : (
        <Instances geometry={kit.cyl} material={kit.steel} items={parts.truss} shadow={false} />
      )}
      {parts.vents.map((p) => (
        <group key={p[0]} position={p}>
          <mesh geometry={kit.cyl} material={kit.steel} scale={[0.13, 0.22, 0.13]} />
          <mesh geometry={kit.ball} material={kit.steel} position-y={0.17} scale={[0.2, 0.15, 0.2]} />
        </group>
      ))}
    </>
  );
}

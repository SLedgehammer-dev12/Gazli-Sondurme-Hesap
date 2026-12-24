import { useMemo } from 'react';
import * as THREE from 'three';
import type { BankPlan, CylinderShape } from '../../lib/scene/layout';
import { between, Instances, Pipes, useDisposable, type Kit, type Placement } from './Instances';

const SHOULDER: Record<string, string> = { halocarbon: '#b3161b', inert: '#3f9b46', co2: '#7e8b8c' };

/** Tüp bankı: tüpler, vanalar, esnek hortumlar, kolektör ve sabitleme rafı. */
export default function Bank({
  plan,
  shape,
  category,
  groundY,
  kit,
}: {
  plan: BankPlan;
  shape: CylinderShape;
  category: string;
  groundY: number;
  kit: Kit;
}) {
  const { d, h, tank } = shape;
  const { manifoldDx, manifoldY } = plan;
  const geo = useDisposable(() => {
    const r = d / 2;
    if (tank) {
      const body = new THREE.CapsuleGeometry(r, h - d, 10, 32);
      body.rotateZ(Math.PI / 2);
      body.translate(0, r + 0.25, 0);
      return { body, shoulder: null, hose: null };
    }
    // gövde ve omuz: gerçek tüp profili (dönel yüzey)
    const neck = 0.045;
    const sh = r * 0.75;
    const v = (x: number, y: number) => new THREE.Vector2(x, y);
    const body = new THREE.LatheGeometry([v(0, 0), v(r * 0.9, 0), v(r, 0.03), v(r, h - sh)], 28);
    const arc = Array.from({ length: 9 }, (_, i) => {
      const a = (i / 8) * (Math.PI / 2);
      return v(neck + (r - neck) * Math.cos(a), h - sh + sh * Math.sin(a));
    });
    const shoulder = new THREE.LatheGeometry(arc, 28);
    const top = manifoldY - groundY;
    const hose = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.05, h + 0.09, 0),
        new THREE.Vector3(manifoldDx * 0.75, h + 0.12, 0.05),
        new THREE.Vector3(manifoldDx, top - 0.14, 0.03),
        new THREE.Vector3(manifoldDx, top, 0),
      ]),
      14,
      0.016,
      8,
    );
    return { body, shoulder, hose };
  }, [d, h, tank, manifoldDx, manifoldY, groundY]);
  const mats = useDisposable(
    () => ({
      body: new THREE.MeshStandardMaterial({
        color: tank ? '#e7e9ea' : '#c4161c',
        roughness: 0.32,
        metalness: 0.15,
      }),
      shoulder: new THREE.MeshStandardMaterial({
        color: SHOULDER[category] ?? '#b3161b',
        roughness: 0.32,
        metalness: 0.15,
      }),
      brass: new THREE.MeshStandardMaterial({ color: '#b08d3e', roughness: 0.3, metalness: 0.9 }),
      label: new THREE.MeshStandardMaterial({ color: '#e9e9e4', roughness: 0.6 }),
    }),
    [tank, category],
  );

  const items = useMemo(() => {
    const cyl = plan.cylinders;
    const at = cyl.map((p): Placement => ({ p }));
    if (tank) {
      return {
        at,
        valves: [],
        wheels: [],
        labels: [],
        frame: cyl.flatMap(([x, y, z]) =>
          [-1, 1].map((s): Placement => ({ p: [x + s * h * 0.28, y + 0.18, z], s: [0.14, 0.36, d * 0.8] })),
        ),
        links: cyl.map(([x, y, z]) => between([x, y + d + 0.2, z], [x, manifoldY, z], 0.03)),
      };
    }
    const frame = plan.rows.flatMap((r): Placement[] => {
      const z0 = r.z0 - d / 2 - 0.05;
      const z1 = r.z1 + d / 2 + 0.05;
      const bx = r.x + d / 2 + 0.03;
      const top = manifoldY - groundY;
      return [
        // kolektör ayakları ve tüp bağlama kuşakları
        ...[z0, z1].map((z): Placement => ({ p: [bx + 0.03, groundY + top / 2, z], s: [0.05, top, 0.05] })),
        ...[0.25, 0.75].flatMap((k): Placement[] => [
          { p: [bx, groundY + h * k, (z0 + z1) / 2], s: [0.03, 0.05, z1 - z0] },
          { p: [r.x - d / 2 - 0.016, groundY + h * k, (z0 + z1) / 2], s: [0.014, 0.04, z1 - z0] },
        ]),
      ];
    });
    return {
      at,
      valves: cyl.map(([x, y, z]): Placement => ({ p: [x, y + h + 0.05, z], s: [0.032, 0.13, 0.032] })),
      wheels: cyl.map(([x, y, z]): Placement => ({ p: [x, y + h + 0.13, z], s: [0.045, 0.03, 0.045] })),
      labels: cyl.map(([x, y, z]): Placement => ({
        p: [x, y + h * 0.52, z],
        s: [d / 2 + 0.004, h * 0.16, d / 2 + 0.004],
      })),
      frame,
      links: [],
    };
  }, [plan, tank, d, h, manifoldY, groundY]);

  return (
    <>
      <Instances geometry={geo.body} material={mats.body} items={items.at} />
      {geo.shoulder && <Instances geometry={geo.shoulder} material={mats.shoulder} items={items.at} />}
      {geo.hose && <Instances geometry={geo.hose} material={kit.dark} items={items.at} />}
      <Instances geometry={kit.cyl} material={mats.brass} items={items.valves} />
      <Instances geometry={kit.cyl} material={kit.dark} items={items.wheels} />
      <Instances geometry={kit.cyl} material={mats.label} items={items.labels} shadow={false} />
      <Instances geometry={kit.box} material={kit.steel} items={items.frame} />
      <Instances geometry={kit.cyl} material={kit.pipe} items={items.links} />
      <Pipes segs={plan.pipes} kit={kit} />
    </>
  );
}

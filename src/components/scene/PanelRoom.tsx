import { useMemo } from 'react';
import * as THREE from 'three';
import { AISLE, CABINET_D, CABINET_W, type PanelRoom } from '../../lib/scene/layout';
import { between, Instances, useDisposable, type Kit, type Placement } from './Instances';
import { cabinetFront } from './textures';

const TRAY_W = 0.4;
const CABLES = ['#1f2327', '#2b2f33', '#c2551b', '#3a3f45', '#1f2327', '#5b6168', '#20407a'];

/** Elektrik panoları, kablo tavaları ve yalıtkan paspaslar. `y` mahal taban kotudur. */
export default function PanelRoomEquipment({ plan, y, kit }: { plan: PanelRoom; y: number; kit: Kit }) {
  const { cabinets, rows, cabinetH, trayY } = plan;

  const fronts = useDisposable(
    () =>
      [0, 1, 2, 3].map((v) => {
        const { map, emissive } = cabinetFront(v);
        return new THREE.MeshStandardMaterial({
          map,
          emissiveMap: emissive,
          emissive: '#ffffff',
          emissiveIntensity: 1.1,
          roughness: 0.5,
          metalness: 0.15,
        });
      }),
    [],
  );
  const res = useDisposable(
    () => ({
      plane: new THREE.PlaneGeometry(1, 1),
      body: new THREE.MeshStandardMaterial({ color: '#c9cdc9', roughness: 0.5, metalness: 0.2 }),
      line: new THREE.MeshStandardMaterial({ color: '#e8b400', roughness: 0.6 }),
      mat: new THREE.MeshStandardMaterial({ color: '#23282a', roughness: 0.95 }),
    }),
    [],
  );

  const items = useMemo(() => {
    const plinth = 0.1;
    const bodyH = cabinetH - plinth;
    const zf = CABINET_D / 2;
    return {
      bodies: cabinets.map((c): Placement => ({
        p: [c.x, y + plinth + bodyH / 2, c.z],
        s: [CABINET_W - 0.008, bodyH, CABINET_D],
      })),
      plinths: cabinets.map((c): Placement => ({
        p: [c.x, y + plinth / 2, c.z],
        s: [CABINET_W - 0.02, plinth, CABINET_D - 0.05],
      })),
      fronts: [0, 1, 2, 3].map((v) =>
        cabinets
          .filter((c) => c.variant === v)
          .map((c): Placement => ({
            p: [c.x, y + plinth + bodyH / 2, c.z + zf + 0.004],
            s: [CABINET_W - 0.03, bodyH - 0.02, 1],
          })),
      ),
      handles: cabinets
        .filter((c) => c.variant !== 2)
        .map((c): Placement => ({
          p: [c.x + CABINET_W / 2 - 0.09, y + plinth + bodyH * 0.52, c.z + zf + 0.025],
          s: [0.028, 0.17, 0.04],
        })),
      // paspasın önünde sarı yürüyüş çizgisi
      lines: rows.map((r): Placement => ({
        p: [(r.x0 + r.x1) / 2, y + 0.005, r.z + zf + 0.95],
        s: [r.x1 - r.x0, 0.006, 0.06],
      })),
      mats: rows.map((r): Placement => ({
        p: [(r.x0 + r.x1) / 2, y + 0.006, r.z + zf + 0.45],
        s: [r.x1 - r.x0, 0.012, Math.min(0.8, AISLE - 0.4)],
      })),
    };
  }, [cabinets, rows, cabinetH, y]);

  const tray = useMemo(() => {
    const rails: Placement[] = [];
    const rungs: Placement[] = [];
    const cables: Placement[][] = CABLES.map(() => []);
    if (trayY == null) return { rails, rungs, cables, drops: [] as Placement[], hangers: [] as Placement[] };
    const ty = y + trayY;
    const drops: Placement[] = [];
    const hangers: Placement[] = [];
    for (const r of rows) {
      const len = r.x1 - r.x0;
      const cx = (r.x0 + r.x1) / 2;
      for (const s of [-1, 1]) rails.push({ p: [cx, ty, r.z + (s * TRAY_W) / 2], s: [len, 0.07, 0.012] });
      for (let x = r.x0 + 0.1; x < r.x1; x += 0.3) rungs.push({ p: [x, ty - 0.025, r.z], s: [0.03, 0.012, TRAY_W] });
      CABLES.forEach((_, i) => {
        const z = r.z - TRAY_W / 2 + 0.05 + i * 0.05;
        cables[i].push(between([r.x0, ty, z], [r.x1, ty, z], 0.017 + (i % 3) * 0.004));
      });
      for (let x = r.x0 + 0.3; x < r.x1; x += 2.4) {
        for (const s of [-1, 1]) {
          const z = r.z + s * (TRAY_W / 2 + 0.01);
          hangers.push(between([x, ty, z], [x, y + cabinetH, z], 0.01));
        }
      }
    }
    for (const c of cabinets) {
      for (const dx of [-0.05, 0, 0.05]) {
        drops.push(between([c.x + dx, trayY + y, c.z], [c.x + dx, y + cabinetH, c.z], 0.016));
      }
    }
    return { rails, rungs, cables, drops, hangers };
  }, [rows, cabinets, cabinetH, trayY, y]);

  const cableMats = useDisposable(
    () => CABLES.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.75 })),
    [],
  );

  return (
    <>
      <Instances geometry={kit.box} material={res.body} items={items.bodies} />
      <Instances geometry={kit.box} material={kit.dark} items={items.plinths} />
      {items.fronts.map((f, v) => (
        <Instances key={v} geometry={res.plane} material={fronts[v]} items={f} shadow={false} />
      ))}
      <Instances geometry={kit.box} material={kit.dark} items={items.handles} shadow={false} />
      <Instances geometry={kit.box} material={res.mat} items={items.mats} shadow={false} />
      <Instances geometry={kit.box} material={res.line} items={items.lines} shadow={false} />
      <Instances geometry={kit.box} material={kit.steel} items={tray.rails} />
      <Instances geometry={kit.box} material={kit.steel} items={tray.rungs} shadow={false} />
      <Instances geometry={kit.cyl} material={kit.steel} items={tray.hangers} shadow={false} />
      {tray.cables.map((c, i) => (
        <Instances key={i} geometry={kit.cyl} material={cableMats[i]} items={c} />
      ))}
      <Instances geometry={kit.cyl} material={cableMats[0]} items={tray.drops} shadow={false} />
    </>
  );
}

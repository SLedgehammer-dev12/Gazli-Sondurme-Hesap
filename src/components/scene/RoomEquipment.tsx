import { useMemo } from 'react';
import * as THREE from 'three';
import type { RoomPlan } from '../../lib/scene/layout';
import { between, Instances, useDisposable, type Kit, type Placement } from './Instances';
import PanelRoomEquipment from './PanelRoom';
import { binderTexture, cartonTexture, seeded } from './textures';

interface Props {
  plan: RoomPlan;
  /** Mahal taban kotu */
  y: number;
  kit: Kit;
}

/** Seçilen mahal tipinin donanımı; tamamı temsilidir. */
export default function RoomEquipment(p: Props) {
  switch (p.plan.kind) {
    case 'pano':
    case 'veri':
      return <PanelRoomEquipment {...p} />;
    case 'depo':
      return <Warehouse {...p} />;
    case 'arsiv':
      return <Archive {...p} />;
    case 'sivi':
      return <LiquidStore {...p} />;
    case 'toz':
      return <DustCollectors {...p} />;
  }
}

const std = (color: string, roughness: number, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

/** Ahşap palet: üst tahtalar ve üç takoz. `y` paletin alt kotudur. */
function pallet(x: number, y: number, z: number, w: number, d: number): Placement[] {
  const boards = [-2, -1, 0, 1, 2].map((i): Placement => ({
    p: [x, y + 0.125, z + (i * d) / 5],
    s: [w, 0.022, d / 7],
  }));
  const blocks = [-1, 0, 1].map((i): Placement => ({
    p: [x + i * (w / 2 - 0.06), y + 0.057, z],
    s: [0.1, 0.114, d * 0.96],
  }));
  return [...boards, ...blocks];
}

/** A sınıfı yüzey yangını: paletli raflarda koli, ahşap sandık ve plastik kasa. */
function Warehouse({ plan, y, kit }: Props) {
  const { units, rows, unitW, unitD, unitH } = plan;
  const res = useDisposable(() => {
    const map = cartonTexture();
    return {
      upright: std('#1f4e8c', 0.5, 0.3),
      beam: std('#e8731a', 0.5, 0.2),
      wood: std('#b08a58', 0.9),
      carton: new THREE.MeshStandardMaterial({ map, roughness: 0.9 }),
      crate: std('#c9a26b', 0.85),
      plastic: std('#2f7d5b', 0.55),
    };
  }, []);
  const it = useMemo(() => {
    const levels = Math.max(1, Math.round(unitH / 1.3));
    const pitch = unitH / levels;
    const upright: Placement[] = [];
    const brace: Placement[] = [];
    const beam: Placement[] = [];
    const wood: Placement[] = [];
    const goods: Placement[][] = [[], [], []];
    const rnd = seeded(5);
    for (const r of rows) {
      const n = Math.round((r.x1 - r.x0) / unitW);
      for (let i = 0; i <= n; i++) {
        const x = r.x0 + Math.min(Math.max(i * unitW, 0.045), n * unitW - 0.045);
        for (const s of [-1, 1]) {
          upright.push({ p: [x, y + unitH / 2, r.z + s * (unitD / 2 - 0.045)], s: [0.09, unitH, 0.08] });
        }
        for (let k = 0; k < levels * 2; k++) {
          const s = k % 2 ? 1 : -1;
          const e = unitD / 2 - 0.06;
          const h = unitH / (levels * 2);
          brace.push(between([x, y + k * h + 0.05, r.z - s * e], [x, y + (k + 1) * h, r.z + s * e], 0.016));
        }
      }
    }
    for (const u of units) {
      for (let k = 0; k < levels; k++) {
        const base = y + k * pitch;
        if (k > 0) {
          for (const s of [-1, 1]) {
            beam.push({ p: [u.x, base - 0.06, u.z + s * (unitD / 2 - 0.03)], s: [unitW - 0.09, 0.12, 0.05] });
          }
        }
        const slots = Math.max(1, Math.floor((unitW - 0.1) / 1.15));
        const sw = (unitW - 0.1) / slots;
        for (let i = 0; i < slots; i++) {
          if (rnd() < 0.08) continue;
          const x = u.x - unitW / 2 + 0.05 + (i + 0.5) * sw;
          const pw = Math.min(1.12, sw - 0.08);
          const pd = unitD - 0.08;
          wood.push(...pallet(x, base, u.z, pw, pd));
          const room = pitch - 0.14 - 0.22;
          const kind = (u.variant + i + k) % 3;
          if (kind === 0) {
            // 2 × 2 koli, iki kat
            const ch = Math.min(0.42, room / 2);
            const rowsUp = rnd() < 0.3 ? 1 : 2;
            for (let a = 0; a < rowsUp; a++)
              for (const dx of [-1, 1])
                for (const dz of [-1, 1])
                  goods[0].push({
                    p: [x + (dx * pw) / 4, base + 0.14 + ch * (a + 0.5), u.z + (dz * pd) / 4],
                    s: [pw / 2 - 0.015, ch - 0.01, pd / 2 - 0.015],
                  });
          } else {
            const gh = Math.min(0.85, room) * (0.75 + rnd() * 0.25);
            goods[kind].push({ p: [x, base + 0.14 + gh / 2, u.z], s: [pw - 0.06, gh, pd - 0.06] });
          }
        }
      }
    }
    // sandık ve kasalarda yatay kuşaklar
    const straps = [...goods[1], ...goods[2]].flatMap(({ p, s }) =>
      [-0.3, 0.3].map((k): Placement => ({
        p: [p[0], p[1] + k * s![1], p[2]],
        s: [s![0] + 0.03, 0.07, s![2] + 0.03],
      })),
    );
    return { upright, brace, beam, wood, goods, straps };
  }, [units, rows, unitW, unitD, unitH, y]);
  return (
    <>
      <Instances geometry={kit.box} material={res.upright} items={it.upright} />
      <Instances geometry={kit.cyl} material={res.upright} items={it.brace} shadow={false} />
      <Instances geometry={kit.box} material={res.beam} items={it.beam} />
      <Instances geometry={kit.box} material={res.wood} items={it.wood} shadow={false} />
      <Instances geometry={kit.box} material={res.carton} items={it.goods[0]} />
      <Instances geometry={kit.box} material={res.crate} items={it.goods[1]} />
      <Instances geometry={kit.box} material={res.plastic} items={it.goods[2]} />
      <Instances geometry={kit.box} material={res.wood} items={it.straps} shadow={false} />
    </>
  );
}

/** Derin/köz yangını: klasör ve arşiv kutusu dolu çelik raflar. */
function Archive({ plan, y, kit }: Props) {
  const { units, rows, unitW, unitD, unitH } = plan;
  const res = useDisposable(() => ({ frame: std('#aeb5ba', 0.45, 0.5) }), []);
  const fills = useDisposable(
    () => [0, 1, 2, 3].map((v) => new THREE.MeshStandardMaterial({ map: binderTexture(v), roughness: 0.85 })),
    [],
  );
  const it = useMemo(() => {
    const levels = Math.max(3, Math.round(unitH / 0.42));
    const pitch = (unitH - 0.1) / levels;
    const rnd = seeded(17);
    const frame: Placement[] = [];
    const fill: Placement[][] = [[], [], [], []];
    for (const r of rows) {
      const len = r.x1 - r.x0;
      const cx = (r.x0 + r.x1) / 2;
      const n = Math.round(len / unitW);
      for (let i = 0; i <= n; i++) {
        const x = r.x0 + Math.min(Math.max(i * unitW, 0.015), len - 0.015);
        frame.push({ p: [x, y + unitH / 2, r.z], s: [0.03, unitH, unitD] });
      }
      for (let k = 0; k <= levels; k++) {
        frame.push({ p: [cx, y + 0.09 + k * pitch, r.z], s: [len, 0.022, unitD - 0.01] });
      }
    }
    for (const u of units) {
      for (let k = 0; k < levels; k++) {
        if (rnd() < 0.06) continue;
        const h = Math.min(0.31, pitch - 0.05);
        // bazı gözler yarı dolu
        const len = (unitW - 0.05) * (rnd() < 0.25 ? 0.6 : 1);
        fill[(u.variant + k) % 4].push({
          p: [u.x - (unitW - 0.05 - len) / 2, y + 0.101 + k * pitch + h / 2, u.z + 0.02],
          s: [len, h, unitD - 0.1],
        });
      }
    }
    return { frame, fill };
  }, [units, rows, unitW, unitD, unitH, y]);
  return (
    <>
      <Instances geometry={kit.box} material={res.frame} items={it.frame} />
      {it.fill.map((f, v) => (
        <Instances key={v} geometry={kit.box} material={fills[v]} items={f} />
      ))}
    </>
  );
}

const DRUM_R = 0.29;
const DRUM_H = 0.88;

/** B sınıfı: taşma havuzu üstünde paletli variller ve IBC tanklar. */
function LiquidStore({ plan, y, kit }: Props) {
  const { units, rows, unitD, unitH } = plan;
  const res = useDisposable(
    () => ({
      wood: std('#b08a58', 0.9),
      ring: std('#1b1f23', 0.6, 0.3),
      ibc: new THREE.MeshStandardMaterial({ color: '#eef3f2', roughness: 0.35, transparent: true, opacity: 0.82 }),
      liquid: std('#d6a23a', 0.3),
      bund: std('#e2b100', 0.7),
      grate: std('#4b5258', 0.7, 0.4),
    }),
    [],
  );
  const drumMats = useDisposable(() => ['#1d5fa8', '#b3271e', '#2c6e49'].map((c) => std(c, 0.4, 0.35)), []);
  const it = useMemo(() => {
    const wood: Placement[] = [];
    const drums: Placement[][] = [[], [], []];
    const rings: Placement[] = [];
    const caps: Placement[] = [];
    const ibc: Placement[] = [];
    const liquid: Placement[] = [];
    const cage: Placement[] = [];
    const bund: Placement[] = [];
    const grate: Placement[] = [];
    const base = y + 0.06;
    units.forEach((u, n) => {
      const pw = 1.2;
      const stack = (y0: number) => {
        wood.push(...pallet(u.x, y0, u.z, pw, pw));
        for (const dx of [-1, 1])
          for (const dz of [-1, 1]) {
            const [x, z] = [u.x + dx * 0.3, u.z + dz * 0.3];
            const b = y0 + 0.14;
            drums[n % 3].push({ p: [x, b + DRUM_H / 2, z], s: [DRUM_R, DRUM_H, DRUM_R] });
            for (const k of [0.01, 0.34, 0.66, 0.99])
              rings.push({ p: [x, b + DRUM_H * k, z], s: [DRUM_R + 0.008, 0.022, DRUM_R + 0.008] });
            caps.push({ p: [x + 0.17, b + DRUM_H + 0.015, z], s: [0.035, 0.03, 0.035] });
          }
      };
      if (u.variant !== 1) {
        stack(base);
        if (u.variant === 2 && unitH >= 2.1) stack(base + 1.03);
        return;
      }
      wood.push(...pallet(u.x, base, u.z, pw, 1));
      const h = 1;
      const b = base + 0.15;
      liquid.push({ p: [u.x, b + h * 0.36, u.z], s: [1.06, h * 0.68, 0.86] });
      ibc.push({ p: [u.x, b + h / 2, u.z], s: [1.12, h, 0.92] });
      caps.push({ p: [u.x, b + h + 0.03, u.z], s: [0.1, 0.06, 0.1] });
      const [hx, hz] = [0.59, 0.49];
      for (let k = 0; k <= 5; k++) {
        const cy = b + (k * h) / 5;
        for (const s of [-1, 1]) {
          cage.push(between([u.x - hx, cy, u.z + s * hz], [u.x + hx, cy, u.z + s * hz], 0.009));
          cage.push(between([u.x + s * hx, cy, u.z - hz], [u.x + s * hx, cy, u.z + hz], 0.009));
        }
      }
      for (let k = 0; k <= 6; k++) {
        const x = u.x - hx + (k * 2 * hx) / 6;
        const z = u.z - hz + (k * 2 * hz) / 6;
        for (const s of [-1, 1]) {
          cage.push(between([x, b, u.z + s * hz], [x, b + h, u.z + s * hz], 0.009));
          cage.push(between([u.x + s * hx, b, z], [u.x + s * hx, b + h, z], 0.009));
        }
      }
      // boşaltma vanası
      rings.push({ p: [u.x, b + 0.08, u.z + hz + 0.05], s: [0.05, 0.1, 0.05] });
    });
    // taşma havuzu: ızgara ve sarı bordür
    for (const r of rows) {
      const len = r.x1 - r.x0;
      const cx = (r.x0 + r.x1) / 2;
      grate.push({ p: [cx, y + 0.03, r.z], s: [len, 0.06, unitD] });
      for (const s of [-1, 1]) {
        bund.push({ p: [cx, y + 0.06, r.z + s * (unitD / 2 + 0.03)], s: [len + 0.12, 0.12, 0.06] });
        bund.push({ p: [cx + s * (len / 2 + 0.03), y + 0.06, r.z], s: [0.06, 0.12, unitD] });
      }
    }
    return { wood, drums, rings, caps, ibc, liquid, cage, bund, grate };
  }, [units, rows, unitD, unitH, y]);
  return (
    <>
      <Instances geometry={kit.box} material={res.grate} items={it.grate} />
      <Instances geometry={kit.box} material={res.bund} items={it.bund} />
      <Instances geometry={kit.box} material={res.wood} items={it.wood} shadow={false} />
      {it.drums.map((d, i) => (
        <Instances key={i} geometry={kit.cyl} material={drumMats[i]} items={d} />
      ))}
      <Instances geometry={kit.cyl} material={res.ring} items={it.rings} shadow={false} />
      <Instances geometry={kit.cyl} material={kit.steel} items={it.caps} shadow={false} />
      <Instances geometry={kit.box} material={res.liquid} items={it.liquid} />
      <Instances geometry={kit.box} material={res.ibc} items={it.ibc} />
      <Instances geometry={kit.cyl} material={kit.steel} items={it.cage} shadow={false} />
    </>
  );
}

/** Torbalı toz toplayıcı: filtre gövdesi, bunker, toplama varili ve emiş kanalı. */
function DustCollectors({ plan, y, kit }: Props) {
  const { units, rows, unitW, unitD, unitH } = plan;
  const res = useDisposable(
    () => ({
      // dört kenarlı koni = kare bunker
      hopper: new THREE.CylinderGeometry(Math.SQRT1_2, 0.14, 1, 4, 1).rotateY(Math.PI / 4),
      body: std('#5f8296', 0.5, 0.35),
      rib: std('#4f7083', 0.5, 0.35),
      duct: std('#aab2b8', 0.35, 0.7),
      drum: std('#2f3a42', 0.6, 0.3),
    }),
    [],
  );
  const it = useMemo(() => {
    const [bw, bd] = [unitW - 0.6, unitD - 0.2];
    const ductR = 0.17;
    const top = unitH - 2 * ductR - 0.1;
    const legH = top * 0.42;
    const hopH = legH - Math.min(0.62, legH * 0.6);
    const bodyH = top - legH;
    const out = {
      body: [] as Placement[],
      rib: [] as Placement[],
      hopper: [] as Placement[],
      legs: [] as Placement[],
      duct: [] as Placement[],
      drum: [] as Placement[],
      valve: [] as Placement[],
    };
    const ductY = y + top + ductR + 0.08;
    for (const u of units) {
      out.body.push({ p: [u.x, y + legH + bodyH / 2, u.z], s: [bw, bodyH, bd] });
      for (let k = 0; k <= 4; k++)
        out.rib.push({ p: [u.x - bw / 2 + (k * bw) / 4, y + legH + bodyH / 2, u.z], s: [0.05, bodyH, bd + 0.07] });
      out.rib.push({ p: [u.x, y + legH + bodyH, u.z], s: [bw + 0.1, 0.05, bd + 0.1] });
      out.hopper.push({ p: [u.x, y + legH - hopH / 2, u.z], s: [bw, hopH, bd] });
      const drumH = legH - hopH - 0.08;
      out.drum.push({ p: [u.x, y + drumH / 2, u.z], s: [0.24, drumH, 0.24] });
      out.valve.push({ p: [u.x, y + drumH + 0.05, u.z], s: [0.13, 0.12, 0.13] });
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          out.legs.push({
            p: [u.x + sx * (bw / 2 - 0.05), y + legH / 2, u.z + sz * (bd / 2 - 0.05)],
            s: [0.08, legH, 0.08],
          });
      // darbeli temizleme valfleri ve kanala çıkış
      for (let k = 0; k < 4; k++)
        out.valve.push({
          p: [u.x - bw / 2 + ((k + 0.5) * bw) / 4, y + legH + bodyH + 0.07, u.z + bd / 3],
          s: [0.05, 0.1, 0.05],
        });
      out.duct.push(between([u.x, y + legH + bodyH, u.z], [u.x, ductY, u.z], ductR * 0.8));
    }
    for (const r of rows) {
      out.duct.push(between([r.x0 + 0.1, ductY, r.z], [r.x1 - 0.1, ductY, r.z], ductR));
      for (let x = r.x0 + 0.1; x <= r.x1 - 0.05; x += 0.9)
        out.duct.push(between([x - 0.02, ductY, r.z], [x + 0.02, ductY, r.z], ductR + 0.03));
    }
    return out;
  }, [units, rows, unitW, unitD, unitH, y]);
  return (
    <>
      <Instances geometry={kit.box} material={res.body} items={it.body} />
      <Instances geometry={kit.box} material={res.rib} items={it.rib} />
      <Instances geometry={res.hopper} material={res.body} items={it.hopper} />
      <Instances geometry={kit.box} material={kit.steel} items={it.legs} />
      <Instances geometry={kit.cyl} material={res.duct} items={it.duct} />
      <Instances geometry={kit.cyl} material={res.drum} items={it.drum} />
      <Instances geometry={kit.cyl} material={kit.dark} items={it.valve} shadow={false} />
    </>
  );
}

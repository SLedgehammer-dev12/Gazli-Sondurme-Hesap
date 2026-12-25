/**
 * Mahal donanımı, tüp odası, çatı ve personel yerleşimi (SAF hesap, yalnızca görsel).
 * Buradaki hiçbir ölçü gaz hesabına girmez.
 */
import { cornerEdges, inCorner, type Corner, type PipeSeg, type V3 } from './geometry';

// ---------------------------------------------------------------- mahal donanımı

/** 3D'de çizilen mahal tipi (temsili; hesaba girmez). */
export type RoomKind = 'pano' | 'veri' | 'depo' | 'arsiv' | 'sivi' | 'toz';

export const ROOM_LABEL: Record<RoomKind, string> = {
  pano: 'Elektrik pano odası',
  veri: 'Veri merkezi',
  depo: 'Malzeme deposu',
  arsiv: 'Kâğıt arşivi',
  sivi: 'Yanıcı sıvı deposu',
  toz: 'Toz toplama odası',
};

const KIND_OF_HAZARD: Record<string, RoomKind> = {
  'A-yuzey': 'depo',
  'A-derin': 'arsiv',
  'A-yuksek': 'veri',
  B: 'sivi',
  'B-inert': 'sivi',
  'C-elektrik': 'pano',
  Surface: 'sivi',
  Deep: 'pano',
  'Deep-arsiv': 'arsiv',
  'Deep-toz': 'toz',
};

/** Tehlike sınıfını temsil eden mahal tipi; tanımsız sınıfta null. */
export const roomKindForHazard = (hazard: string): RoomKind | null => KIND_OF_HAZARD[hazard] ?? null;

interface UnitSpec {
  /** Birim genişliği (L boyunca), dar odada `minW` değerine kadar küçülür (m) */
  w: number;
  minW: number;
  /** Derinlik (m) */
  d: number;
  /** En çok ve en az yükseklik (m) */
  h: number;
  minH: number;
  /** Tavanla birim arasında bırakılan boşluk (m) */
  headroom: number;
  /** Birim önündeki koridor (m) */
  aisle: number;
  /** Uzun sıralar bu kadar birimde bir geçişle bölünür */
  group: number;
  /** Görünüş tiplerinin sıra boyunca dizilişi */
  variants: number[];
}

export const UNIT: Record<RoomKind, UnitSpec> = {
  // 0 ana giriş, 1 PLC/HMI, 2 çekmeceli MCC, 3 düz kapı
  pano: {
    w: 0.8,
    minW: 0.8,
    d: 0.6,
    h: 2.1,
    minH: 1.2,
    headroom: 0.4,
    aisle: 1.4,
    group: 12,
    variants: [0, 3, 1, 2, 2, 3],
  },
  // 0 sunucu, 1 ağ, 2 depolama
  veri: {
    w: 0.6,
    minW: 0.6,
    d: 1.1,
    h: 2.1,
    minH: 1.2,
    headroom: 0.4,
    aisle: 1.4,
    group: 14,
    variants: [0, 0, 2, 0, 1, 2],
  },
  depo: { w: 2.7, minW: 1.2, d: 1, h: 4.6, minH: 1.4, headroom: 0.6, aisle: 1.8, group: 4, variants: [0, 1, 2] },
  arsiv: { w: 1, minW: 0.8, d: 0.45, h: 2.25, minH: 1.2, headroom: 0.5, aisle: 1.2, group: 8, variants: [0, 1, 2, 3] },
  // 0 dört varil, 1 IBC tank, 2 iki kat varil
  sivi: {
    w: 1.45,
    minW: 1.35,
    d: 1.3,
    h: 2.15,
    minH: 1.3,
    headroom: 0.6,
    aisle: 1.6,
    group: 5,
    variants: [0, 1, 2, 0, 1],
  },
  toz: { w: 2.4, minW: 1.6, d: 1.5, h: 4.2, minH: 2, headroom: 0.5, aisle: 1.6, group: 3, variants: [0] },
};

/** Mahal içi kenar boşluğu: sıra yan duvarlara bu kadar yaklaşır (m). */
const SIDE_GAP = 0.7;
const BACK_GAP = 0.08;
const MAX_UNITS = 900;

export interface RoomUnit {
  x: number;
  z: number;
  variant: number;
}

export interface UnitRow {
  z: number;
  x0: number;
  x1: number;
}

export interface RoomPlan {
  kind: RoomKind;
  units: RoomUnit[];
  /** Kesintisiz birim grupları (kablo tavası, zemin çizgisi vb. için). */
  rows: UnitRow[];
  unitW: number;
  unitD: number;
  unitH: number;
  /** Kablo tavası kotu (mahal tabanından); tava yoksa veya tavanla arası yetmezse null. */
  trayY: number | null;
}

/** Birimler L boyunca sıralanır, önleri kapıya (+Z) bakar; ilk sıra arka duvara dayanır. */
export function roomLayout(kind: RoomKind, l: number, w: number, h: number): RoomPlan {
  const u = UNIT[kind];
  const unitH = Math.min(u.h, h - u.headroom);
  const usable = l - 2 * SIDE_GAP;
  const unitW = Math.min(u.w, Math.max(u.minW, usable));
  const plan: RoomPlan = { kind, units: [], rows: [], unitW, unitD: u.d, unitH, trayY: null };
  if (unitH < u.minH || usable < unitW || w < u.d + BACK_GAP + 0.9) return plan;

  const zs: number[] = [];
  for (let z = -w / 2 + BACK_GAP + u.d / 2; ; z += u.d + u.aisle) {
    // ilk sıra küçük odada da çizilir; sonrakiler kapı önünde koridor bırakmalı
    if (zs.length > 0 && w / 2 - (z + u.d / 2) < u.aisle) break;
    zs.push(z);
  }

  // sıra boyunca yuva düzeni: `group` birim + 1.2 m geçiş
  const slots: number[][] = [[]];
  const crossAisle = 1.2;
  let cursor = 0;
  while (cursor + unitW <= usable + 1e-9) {
    const g = slots[slots.length - 1];
    if (g.length === u.group) {
      if (cursor + crossAisle + unitW * Math.min(3, u.group) > usable) break;
      cursor += crossAisle;
      slots.push([]);
      continue;
    }
    g.push(cursor);
    cursor += unitW;
  }
  const last = slots[slots.length - 1];
  const x0 = -(last[last.length - 1] + unitW) / 2;

  for (const [ri, z] of zs.entries()) {
    if (plan.units.length >= MAX_UNITS) break;
    let i = ri;
    for (const g of slots) {
      plan.rows.push({ z, x0: x0 + g[0], x1: x0 + g[g.length - 1] + unitW });
      for (const s of g) plan.units.push({ x: x0 + s + unitW / 2, z, variant: u.variants[i++ % u.variants.length] });
    }
  }
  if ((kind === 'pano' || kind === 'veri') && h - unitH >= 0.8) plan.trayY = unitH + 0.35;
  return plan;
}

/** Eksik köşeye denk gelen birimleri çıkarır; grup kalan birimlere kadar kısalır. */
export function withoutCorner(plan: RoomPlan, l: number, w: number, corner: Corner | undefined): RoomPlan {
  if (!corner) return plan;
  const blocked = (u: { x: number; z: number }) =>
    inCorner(u.x + plan.unitW / 2, u.z - plan.unitD / 2, l, w, corner, 0.1);
  const units = plan.units.filter((u) => !blocked(u));
  const rows = plan.rows.flatMap((r) => {
    const left = units.filter((u) => u.z === r.z && u.x > r.x0 && u.x < r.x1);
    return left.length > 0 ? [{ z: r.z, x0: r.x0, x1: Math.max(...left.map((u) => u.x)) + plan.unitW / 2 }] : [];
  });
  return { ...plan, units, rows };
}

/** Eşit aralıklı merkez konumları: [-len/2, len/2] aralığını en çok `pitch` adımla böler. */
export function spread(len: number, pitch: number, max = 40): number[] {
  const n = Math.min(max, Math.max(1, Math.round(len / pitch)));
  return Array.from({ length: n }, (_, i) => -len / 2 + ((i + 0.5) * len) / n);
}

// ---------------------------------------------------------------- tüp bankı

export interface CylinderShape {
  /** Çap (m) */
  d: number;
  /** Omuz dâhil gövde yüksekliği; tankta gövde boyu (m) */
  h: number;
  tank?: boolean;
}

/** Temsili dış ölçüler; kesin değer üretici kataloğundan alınır. */
const SHAPES: Record<string, CylinderShape> = {
  '40L': { d: 0.32, h: 0.72 },
  '80L': { d: 0.4, h: 0.86 },
  '120L': { d: 0.4, h: 1.18 },
  '140L': { d: 0.4, h: 1.35 },
  '80L-200bar': { d: 0.28, h: 1.62 },
  '80L-300bar': { d: 0.28, h: 1.68 },
  '140L-300bar': { d: 0.36, h: 1.74 },
  'CO2-40L': { d: 0.23, h: 1.28 },
  'CO2-68L': { d: 0.27, h: 1.5 },
  'CO2-LP': { d: 1.1, h: 2.4, tank: true },
};
const DEFAULT_SHAPE: CylinderShape = { d: 0.32, h: 1.4 };

export const cylinderShape = (id: string): CylinderShape => SHAPES[id] ?? DEFAULT_SHAPE;

/** Çizilen en çok tüp sayısı (hesaplanan adet etkilenmez). */
export const MAX_DRAWN_CYLINDERS = 1000;

export interface BankPlan {
  /** Tüp taban merkezleri (y = zemin). */
  cylinders: V3[];
  /** Kolektörler ve onları yükselticiye bağlayan başlık. */
  pipes: PipeSeg[];
  rows: { x: number; z0: number; z1: number }[];
  manifoldY: number;
  /** Kolektörün tüp sırası ekseninden uzaklığı (odaya doğru). */
  manifoldDx: number;
  /** Bankın odaya en uzak kenarı. */
  minX: number;
  halfZ: number;
}

/**
 * Tüpler oda duvarına paralel (Z boyunca) sıralanır; sıra, oda genişliğini aşınca
 * arkaya yeni sıra açılır. Her sıranın kendi kolektörü vardır ve hepsi z=0'daki
 * başlıkla yükselticiye bağlanır.
 */
export function bankLayout(count: number, shape: CylinderShape, w: number, riserX: number, groundY: number): BankPlan {
  const n = Math.min(MAX_DRAWN_CYLINDERS, Math.max(0, Math.floor(count)));
  const pitch = shape.d + 0.1;
  const depth = shape.tank ? shape.h : shape.d;
  const top = shape.tank ? shape.d + 0.25 : shape.h;
  const manifoldY = groundY + top + 0.42;
  const manifoldDx = shape.tank ? 0 : shape.d / 2 + 0.06;
  const perRow = Math.max(4, Math.floor(Math.max(w, 3) / pitch), Math.ceil(Math.sqrt(n)));
  const rowCount = Math.ceil(n / perRow);
  const cylinders: V3[] = [];
  const rows: BankPlan['rows'] = [];
  const pipes: PipeSeg[] = [];
  let left = n;
  let maxHalf = 0.5;
  for (let r = 0; r < rowCount; r++) {
    // tüpleri sıralara dengeli dağıt
    const inRow = Math.ceil(left / (rowCount - r));
    left -= inRow;
    const x = riserX - 0.25 - depth / 2 - r * (depth + 0.45);
    const half = ((inRow - 1) * pitch) / 2;
    for (let i = 0; i < inRow; i++) cylinders.push([x, groundY, -half + i * pitch]);
    rows.push({ x, z0: -half, z1: half });
    maxHalf = Math.max(maxHalf, half + pitch / 2);
    const mx = x + manifoldDx;
    pipes.push({ a: [mx, manifoldY, -half - 0.12], b: [mx, manifoldY, half + 0.12], kind: 'main' });
  }
  if (rows.length > 0) {
    pipes.push({
      a: [rows[rows.length - 1].x + manifoldDx, manifoldY, 0],
      b: [riserX, manifoldY, 0],
      kind: 'main',
    });
  }
  const minX = rows.length > 0 ? rows[rows.length - 1].x - depth / 2 : riserX;
  return { cylinders, pipes, rows, manifoldY, manifoldDx, minX, halfZ: maxHalf };
}

/** Tüp odası: pano odasının sol duvarına bitişik, iç ölçüler. */
export interface StoreRoom {
  /** Dış duvarın iç yüzü ve ortak duvarın dış yüzü */
  x0: number;
  x1: number;
  halfZ: number;
  floorY: number;
  topY: number;
  door: { x: number; w: number; h: number };
}

/** Tüplerin önünde bırakılan bakım koridoru (m). */
export const STORE_AISLE = 1.1;

/**
 * Tüp bankını çevreleyen oda. Bakım koridoru dış duvar tarafındadır ve kapı bu koridora açılır.
 * Tavan, pano odasının tavanı ile kolektörün yüksek olanına uyar.
 */
export function storeRoomLayout(
  bank: BankPlan,
  s: { w: number; wallX: number; floorY: number; topY: number },
): StoreRoom | null {
  if (bank.cylinders.length === 0) return null;
  const x0 = bank.minX - STORE_AISLE;
  const need = Math.max(bank.halfZ + 0.5, 1.4);
  // pano odasından az dar kalıyorsa cepheleri hizala
  const halfZ = need > (s.w / 2) * 0.6 ? Math.max(need, s.w / 2) : need;
  const topY = Math.max(s.topY, s.floorY + 2.4, bank.manifoldY + 0.4);
  return { x0, x1: s.wallX, halfZ, floorY: s.floorY, topY, door: { x: x0 + STORE_AISLE / 2 + 0.05, w: 0.9, h: 2.1 } };
}

// ---------------------------------------------------------------- çatı

export const ROOF_PITCH = (8 * Math.PI) / 180;
/** Maket görünümünde çatının örttüğü uzunluk oranı. */
export const ROOF_CUT = 0.26;

export interface RoofPlan {
  x0: number;
  x1: number;
  /** Sağ kalkan duvarının dış yüzü */
  wallX1: number;
  /** Duvar dış yüzüne kadar yarı genişlik */
  halfW: number;
  eave: number;
  rise: number;
  angle: number;
}

/** Mahyası L boyunca ortada olan beşik çatı. */
export function roofLayout(l: number, w: number, wallT: number, full: boolean): RoofPlan {
  const eave = 0.3;
  const wallX1 = l / 2 + wallT;
  const halfW = w / 2 + wallT;
  return {
    x0: full ? -wallX1 - eave : wallX1 - ROOF_CUT * 2 * wallX1,
    x1: wallX1 + eave,
    wallX1,
    halfW,
    eave,
    rise: halfW * Math.tan(ROOF_PITCH),
    angle: ROOF_PITCH,
  };
}

// ---------------------------------------------------------------- personel

export interface Person {
  /** path[0] çalışma noktası; tek noktalıysa tahliye edilmez (gaz almayan tüp odası). */
  path: V3[];
  /** Çalışırken baktığı yön (y ekseni etrafında; 0 = +Z) */
  yaw: number;
  tablet: boolean;
}

/** Yol üzerinde t ∈ [0,1] konumu ve gidiş yönü (sabit hız). */
export function alongPath(path: V3[], t: number): { position: V3; yaw: number } {
  const len = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1], p[2] - path[i][2]));
  let left = Math.min(1, Math.max(0, t)) * len.reduce((a, b) => a + b, 0);
  for (let i = 0; i < len.length; i++) {
    if (left <= len[i] || i === len.length - 1) {
      const k = len[i] > 0 ? Math.min(1, left / len[i]) : 1;
      const [a, b] = [path[i], path[i + 1]];
      return {
        position: [0, 1, 2].map((j) => a[j] + (b[j] - a[j]) * k) as V3,
        yaw: Math.atan2(b[0] - a[0], b[2] - a[2]),
      };
    }
    left -= len[i];
  }
  return { position: path[0], yaw: 0 };
}

/**
 * Personel: insanlı mahalde kapıya yakın koridorda en çok iki kişi, tüp odasında bir kişi.
 * Koridor kapı duvarı boyunca engelsizdir; tahliye yolu donanımın içinden geçmez.
 */
export function personnelLayout(s: {
  l: number;
  w: number;
  h: number;
  wallT: number;
  occupied: boolean;
  roomBottom: number;
  groundY: number;
  doorX: number | null;
  rows: UnitRow[];
  /** Sıradaki birimlerin derinliği */
  unitD: number;
  store: StoreRoom | null;
  corner?: Corner;
}): Person[] {
  const people: Person[] = [];
  const rowFront = s.rows.length > 0 ? Math.max(...s.rows.map((r) => r.z)) + s.unitD / 2 : -s.w / 2;
  if (s.occupied && s.doorX !== null && s.h >= 1.9 && s.w / 2 - rowFront >= 1.2) {
    const { doorX } = s;
    const z0 = rowFront + 0.6;
    const edge = s.corner && cornerEdges(s.l, s.w, s.corner);
    const maxX = s.l / 2 - 0.5;
    [1.6, 3.1].forEach((dx, i) => {
      const x = doorX + dx;
      if (x > maxX) return;
      // eksik köşenin duvarı önünde dur
      const z = edge && x > edge.x - 0.4 ? Math.max(z0, edge.z + 0.4) : z0;
      if (z > s.w / 2 - 0.4) return;
      const outX = doorX + (i === 0 ? 0.9 : -0.6);
      people.push({
        path: [
          [x, s.roomBottom, z],
          [doorX, s.roomBottom, s.w / 2 - 0.45],
          [doorX, s.roomBottom, s.w / 2 + s.wallT + 0.3],
          [outX, s.groundY, s.w / 2 + s.wallT + 2 + i * 0.3],
        ],
        yaw: i === 0 ? Math.PI : -Math.PI / 2,
        tablet: i === 1,
      });
    });
  }
  if (s.store && s.store.topY - s.store.floorY >= 1.9) {
    people.push({ path: [[s.store.x0 + 0.45, s.store.floorY, 0.5]], yaw: Math.PI / 2, tablet: true });
  }
  return people;
}

// ---------------------------------------------------------------- kamera

export type SceneView = 'genel' | 'ic' | 'ust' | 'tup';

export interface CameraPose {
  position: V3;
  target: V3;
  fov: number;
}

export interface SceneDims {
  l: number;
  w: number;
  total: number;
  roomBottom: number;
  roomH: number;
  storeMinX: number;
  storeHalfZ: number;
  /** Tavan üstündeki çatı yüksekliği (çizilmiyorsa 0) */
  roofH: number;
  /** L biçimli mahalde eksik köşenin eni (yoksa 0) */
  cornerW?: number;
}

/** Kutunun sekiz köşesini de kadraja alan en yakın kamera uzaklığı (`dir`: hedeften kameraya). */
export function fitDistance(min: V3, max: V3, dir: V3, fovDeg: number, aspect: number): number {
  const norm = (v: V3): V3 => {
    const n = Math.hypot(...v);
    return [v[0] / n, v[1] / n, v[2] / n];
  };
  const f = norm(dir);
  const right = norm([f[2], 0, -f[0]]);
  const up: V3 = [
    f[1] * right[2] - f[2] * right[1],
    f[2] * right[0] - f[0] * right[2],
    f[0] * right[1] - f[1] * right[0],
  ];
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const tanH = tanV * Math.max(0.1, aspect);
  let d = 0;
  for (let i = 0; i < 8; i++) {
    const c = [0, 1, 2].map((k) => ((i >> k) & 1 ? 0.5 : -0.5) * (max[k] - min[k])) as V3;
    const dot = (v: V3) => c[0] * v[0] + c[1] * v[1] + c[2] * v[2];
    d = Math.max(d, dot(f) + Math.max(Math.abs(dot(right)) / tanH, Math.abs(dot(up)) / tanV));
  }
  return d;
}

export function cameraPose(view: SceneView, s: SceneDims, aspect: number): CameraPose {
  if (view === 'ic') {
    const eye = s.roomBottom + Math.min(1.7, s.roomH * 0.6);
    return {
      position: [s.l / 2 - Math.min(0.4, s.l * 0.1), eye, s.w / 2 - Math.min(0.35, (s.w - (s.cornerW ?? 0)) * 0.1)],
      target: [-s.l * 0.2, eye - 0.3, -s.w * 0.4],
      fov: 68,
    };
  }
  const fit = (min: V3, max: V3, dir: V3): CameraPose => {
    const fov = 38;
    const d = fitDistance(min, max, dir, fov, aspect) * 1.06;
    const n = Math.hypot(...dir);
    const target = [0, 1, 2].map((k) => (min[k] + max[k]) / 2) as V3;
    return { target, fov, position: [0, 1, 2].map((k) => target[k] + (dir[k] / n) * d) as V3 };
  };
  const y0 = -s.total / 2 - 0.2;
  if (view === 'tup') {
    return fit([s.storeMinX, y0, -s.storeHalfZ], [-s.l / 2, y0 + 2.4, s.storeHalfZ], [-0.8, 0.6, 1]);
  }
  const z = Math.max(s.w / 2 + 0.2, s.storeHalfZ);
  return fit(
    [s.storeMinX, y0, -z],
    [s.l / 2 + 0.2, s.total / 2 + s.roofH, z],
    view === 'ust' ? [0, 1, 0.02] : [-0.62, 0.6, 1],
  );
}

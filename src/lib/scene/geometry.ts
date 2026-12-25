/**
 * 3D sahne için SAF geometri/matematik yardımcıları.
 * React/three bağımlılığı yoktur → bağımsız birim test edilebilir.
 */

export type V3 = [number, number, number];

export type SectionAxis = 'off' | 'x' | 'z';

export interface DoorOpening {
  x: number;
  w: number;
  h: number;
}
export interface PipeSeg {
  a: V3;
  b: V3;
  kind: 'main' | 'branch' | 'drop';
}

/** Boru planına giren katman tanımı. */
export interface LayerPlan {
  on: boolean;
  ceilingY: number;
  nozzles: [number, number][];
  levels: number[];
}

/**
 * Kesit düzlemi (saf matematik): t ∈ [-1,1] kaydırıcısı, eksen boyunca
 * -uçtan +uca keser. t=1 kesitsiz, t=0 ortadan keser.
 */
export function sectionPlane(
  axis: 'x' | 'z',
  t: number,
  l: number,
  w: number,
): {
  normal: V3;
  constant: number;
} {
  const c = Math.max(-1, Math.min(1, t));
  return axis === 'x' ? { normal: [-1, 0, 0], constant: c * (l / 2) } : { normal: [0, 0, -1], constant: c * (w / 2) };
}

/** Kapı (ön cephe, +Z). Mahal çok küçükse kapı çizilmez; boyutlar duvara sığacak şekilde kısılır. */
export function doorLayout(l: number, h: number): DoorOpening | null {
  if (h < 1.0 || l < 1.2) return null;
  return { x: -l / 4, w: Math.min(1.0, l * 0.28), h: Math.min(2.1, h * 0.75) };
}

/**
 * Nozul ızgarası (saf): alana ortalanmış [x,z] konumları.
 * Hem nozul başına kapsama alanına hem de maks. nozul aralığına göre sıklık seçilir.
 * Güvenlik: toplam nozul sayısı MAX_NOZZLES ile sınırlanır (aşırı girdi donmasını önler).
 */
export const MAX_NOZZLES = 400;
export function nozzleLayout(l: number, w: number, maxAreaM2: number, maxSpacingM: number): [number, number][] {
  const side = Math.sqrt(Math.max(0.1, maxAreaM2));
  const spacing = Math.max(0.5, maxSpacingM);
  let nx = Math.max(1, Math.ceil(l / side), Math.ceil(l / spacing));
  let nz = Math.max(1, Math.ceil(w / side), Math.ceil(w / spacing));
  // üst sınır: dengeli küçültme (aşırı büyük mahallerde donmayı engeller)
  while (nx * nz > MAX_NOZZLES && (nx > 1 || nz > 1)) {
    if (nx >= nz) nx--;
    else nz--;
  }
  const out: [number, number][] = [];
  for (let i = 0; i < nx; i++) {
    const x = -l / 2 + ((i + 0.5) * l) / nx;
    for (let j = 0; j < nz; j++) {
      out.push([x, -w / 2 + ((j + 0.5) * w) / nz]);
    }
  }
  return out;
}

/** L biçimli mahalin eksik köşesi; çizimde arka sağ (+X, −Z) köşededir. */
export interface Corner {
  l: number;
  w: number;
}

/** Eksik köşenin mahal içindeki kenarları: bölge x > `x` ve z < `z`. */
export const cornerEdges = (l: number, w: number, c: Corner) => ({ x: l / 2 - c.l, z: -w / 2 + c.w });

/** Nokta eksik köşenin içinde mi (`margin` kadar yakını dahil)? */
export function inCorner(x: number, z: number, l: number, w: number, c: Corner | undefined, margin = 0): boolean {
  if (!c) return false;
  const e = cornerEdges(l, w, c);
  return x > e.x - margin && z < e.z + margin;
}

/** L biçimli mahal iki dikdörtgene ayrılır; ana boru hattı ikisinin de içinde kalan `mainZ` boyunca gider. */
export function roomNozzles(
  l: number,
  w: number,
  corner: Corner | undefined,
  maxAreaM2: number,
  maxSpacingM: number,
): { nozzles: [number, number][]; mainZ: number } {
  if (!corner) return { nozzles: nozzleLayout(l, w, maxAreaM2, maxSpacingM), mainZ: 0 };
  const front = nozzleLayout(l, w - corner.w, maxAreaM2, maxSpacingM).map(([x, z]): [number, number] => [
    x,
    z + corner.w / 2,
  ]);
  const back = nozzleLayout(l - corner.l, corner.w, maxAreaM2, maxSpacingM).map(([x, z]): [number, number] => [
    x - corner.l / 2,
    z - (w - corner.w) / 2,
  ]);
  return { nozzles: [...front, ...back], mainZ: cornerEdges(l, w, corner).z > -0.1 ? corner.w / 2 : 0 };
}

/** Yükseklik, nozul maks. yüksekliğini aşarsa kaç sıra (tier) nozul gerekir? */
export function nozzleTiers(height: number, maxHeightM: number): number {
  return Math.max(1, Math.ceil(height / Math.max(0.1, maxHeightM)));
}

/** Nozul kotları (saf): tek sırada tavana yakın, çok sırada yüksekliğe dağıtılır. */
export function nozzleLevels(yBottom: number, h: number, tiers: number, drop = 0.35): number[] {
  const t = Math.max(1, Math.floor(tiers));
  if (t <= 1) return [yBottom + h - Math.min(drop, h * 0.4)];
  const out: number[] = [];
  for (let i = 0; i < t; i++) out.push(yBottom + ((i + 0.5) * h) / t);
  return out;
}

/**
 * Bağlantılı boru planı (saf fonksiyon): kolektör kotu → yükseltici →
 * korunan her katmanın tavan hattı → her nozula dal + iniş. Kopukluk olmaz.
 * Korunmayan boşluk gaz almadığı için hattı da çizilmez.
 */
export function buildPipePlan(args: {
  riserX: number;
  manifoldY: number;
  layers: LayerPlan[];
  /** Tavan ana hattının z konumu */
  mainZ?: number;
}): PipeSeg[] {
  const { riserX, manifoldY, mainZ = 0 } = args;
  const layers = args.layers.filter((x) => x.on && x.nozzles.length > 0);
  if (layers.length === 0) return [];
  const kots = [manifoldY, ...layers.map((x) => x.ceilingY)];
  const segs: PipeSeg[] = [{ a: [riserX, Math.min(...kots), 0], b: [riserX, Math.max(...kots), 0], kind: 'main' }];
  for (const { ceilingY: y, nozzles, levels } of layers) {
    const xs = [...new Set(nozzles.map(([x]) => x))];
    if (mainZ !== 0) segs.push({ a: [riserX, y, 0], b: [riserX, y, mainZ], kind: 'main' });
    segs.push({ a: [riserX, y, mainZ], b: [Math.max(...xs), y, mainZ], kind: 'main' });
    for (const x of xs) {
      const zs = nozzles.filter((n) => n[0] === x).map((n) => n[1]);
      const z0 = Math.min(mainZ, ...zs);
      const z1 = Math.max(mainZ, ...zs);
      if (z1 - z0 > 1e-6) segs.push({ a: [x, y, z0], b: [x, y, z1], kind: 'branch' });
      const bottom = Math.min(...levels);
      for (const z of zs) segs.push({ a: [x, y, z], b: [x, bottom, z], kind: 'drop' });
    }
  }
  return segs;
}

/**
 * 3D sahne için SAF geometri/matematik yardımcıları.
 * React/three bağımlılığı yoktur → bağımsız birim test edilebilir.
 */

export type V3 = [number, number, number];

export type SectionAxis = 'off' | 'x' | 'z';

export interface DoorOpening {
  x: number;
  yOff: number;
  w: number;
  h: number;
}
export interface WindowOpening {
  z: number;
  yOff: number;
  w: number;
  h: number;
}

export interface PipeSeg {
  a: V3;
  b: V3;
  active: boolean;
}

/** Boru planına giren katman tanımı. */
export interface LayerPlan {
  on: boolean;
  ceilingY: number;
  nozzles: [number, number][];
  levels: number[];
}

/** Kalınlıklı dış ölçüler (duvarlar iç ölçülere dıştan eklenir – yalnızca görsel). */
export function outerDims(l: number, w: number, t: number): { l: number; w: number } {
  const tt = Math.max(0, t);
  return { l: l + 2 * tt, w: w + 2 * tt };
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

/**
 * Her katmanın taban plağı (üst yüz katman tabanına flush).
 * En alt katmanın plağı zemin plağıdır. Yalnızca görsel.
 */
export function slabsForLayers(bottoms: number[], slabT: number): { yTop: number; th: number }[] {
  const th = Math.max(0, slabT);
  return bottoms.map((yTop) => ({ yTop, th }));
}

/**
 * Kapı (ön cephe) + pencere (+X cephesi) yerleşimi.
 * Oda çok küçükse açıklık üretilmez; boyutlar duvarlara sığacak şekilde kısılır.
 */
export function openingsLayout(
  l: number,
  h: number,
  w: number,
): {
  door: DoorOpening | null;
  windows: WindowOpening[];
} {
  const door =
    h >= 1.0 && l >= 1.2 ? { x: -l / 4, yOff: 0, w: Math.min(1.0, l * 0.28), h: Math.min(2.1, h * 0.75) } : null;
  const windows: WindowOpening[] = [];
  const winW = Math.min(1.4, w * 0.28);
  const winH = Math.min(1.2, h * 0.45);
  if (h >= 1.6 && w >= 2.2) {
    const sill = Math.min(1.0, h * 0.3);
    windows.push({ z: -w / 4, yOff: sill, w: winW, h: winH });
    windows.push({ z: w / 4, yOff: sill, w: winW, h: winH });
  } else if (h >= 1.2 && w >= 1.4) {
    windows.push({ z: 0, yOff: Math.min(0.9, h * 0.3), w: winW, h: winH });
  }
  return { door, windows };
}

export const ROOF_PITCH_DEG = 30;
export const ROOF_OVERHANG = 0.5;

/**
 * Beşik çatı geometrisi (saf matematik): mahya L ekseni boyunca ortadadır.
 * rise = mahya yüksekliği (duvar üst kotundan), slopeLen = eğim panel boyu.
 */
export function roofGeometry(
  l: number,
  w: number,
  pitchDeg = ROOF_PITCH_DEG,
  overhang = ROOF_OVERHANG,
): {
  rise: number;
  slopeLen: number;
  panelLen: number;
} {
  const p = (Math.max(0, pitchDeg) * Math.PI) / 180;
  const run = w / 2 + Math.max(0, overhang);
  const rise = Math.tan(p) * (w / 2);
  const slopeLen = run / Math.cos(p);
  return { rise, slopeLen, panelLen: l + 2 * Math.max(0, overhang) };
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
 * Bağlantılı boru planı (saf fonksiyon): tüp bankı → sürekli yükseltici →
 * her katmanın tavan hattı → her nozula dal + iniş. Kopukluk olmaz.
 */
export function buildPipePlan(args: { l: number; bankX: number; bankTopY: number; layers: LayerPlan[] }): PipeSeg[] {
  const { bankX, bankTopY, layers } = args;
  const segs: PipeSeg[] = [];
  if (layers.length === 0) return segs;
  const ceilings = layers.map((x) => x.ceilingY);
  const lowY = Math.min(bankTopY, ...ceilings) - 0.4;
  const highY = Math.max(bankTopY, ...ceilings);
  // sürekli yükseltici: tüm katman kotlarını kapsar
  segs.push({ a: [bankX, lowY, 0], b: [bankX, highY, 0], active: true });
  for (const layer of layers) {
    const yC = layer.ceilingY;
    const xs = layer.nozzles.map(([x]) => x);
    const maxX = xs.length ? Math.max(...xs) : bankX;
    // katman tavan hattı (yükselticiden en dış nozulun ötesine)
    segs.push({ a: [bankX, yC, 0], b: [maxX, yC, 0], active: layer.on });
    for (const [x, z] of layer.nozzles) {
      if (Math.abs(z) > 1e-6) segs.push({ a: [x, yC, 0], b: [x, yC, z], active: layer.on });
      for (const y of layer.levels) segs.push({ a: [x, yC, z], b: [x, y, z], active: layer.on });
    }
  }
  return segs;
}

/**
 * Tüp bankı yerleşimi: [dx, dz] ofsetleri. 4'e kadar tek sıra, üstü iki sıra.
 * Hesaplanan tüp adedi birebir dizilir (temsili boyutlardadır).
 */
export function cylinderBankLayout(n: number, spacing = 0.75): [number, number][] {
  const count = Math.max(0, Math.floor(n));
  const perRow = count <= 4 ? count : Math.ceil(count / 2);
  const pos: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const inRow = Math.min(perRow, count - row * perRow);
    pos.push([(col - (inRow - 1) / 2) * spacing, row * spacing]);
  }
  return pos;
}

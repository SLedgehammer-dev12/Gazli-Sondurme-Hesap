import { describe, expect, it } from 'vitest';
import {
  buildPipePlan,
  cylinderBankLayout,
  MAX_NOZZLES,
  nozzleLayout,
  nozzleLevels,
  nozzleTiers,
  openingsLayout,
  outerDims,
  ROOF_OVERHANG,
  ROOF_PITCH_DEG,
  roofGeometry,
  sectionPlane,
  slabsForLayers,
} from '../src/lib/scene/geometry';

describe('openingsLayout', () => {
  it('normal oda: kapı + 2 pencere', () => {
    const r = openingsLayout(10, 3, 6);
    expect(r.door).toMatchObject({ w: 1.0, h: 2.1 });
    expect(r.windows).toHaveLength(2);
    expect(r.windows[0].w).toBeCloseTo(1.4, 5);
    expect(r.windows[0].h).toBeCloseTo(1.2, 5);
    expect(r.windows[0].yOff).toBeCloseTo(0.9, 5);
  });

  it('küçük odada açıklık üretilmez', () => {
    const r = openingsLayout(1, 1, 1);
    expect(r.door).toBeNull();
    expect(r.windows).toHaveLength(0);
  });

  it('orta odada tek pencere + kısık kapı', () => {
    const r = openingsLayout(4, 1.4, 2);
    expect(r.door!.w).toBeCloseTo(1.0, 5);
    expect(r.door!.h).toBeCloseTo(1.05, 5);
    expect(r.windows).toHaveLength(1);
    expect(r.windows[0].w).toBeCloseTo(0.56, 5);
  });

  it('kapı duvar dışına taşmaz', () => {
    for (const l of [1.2, 2, 5, 20]) {
      const r = openingsLayout(l, 3, 6);
      if (r.door) expect(Math.abs(r.door.x) + r.door.w / 2).toBeLessThanOrEqual(l / 2 + 1e-9);
    }
  });
});

describe('cylinderBankLayout', () => {
  it('tek tüp merkezdedir', () => {
    expect(cylinderBankLayout(1)).toEqual([[0, 0]]);
  });

  it('4 ve altı tek sıra dizilir', () => {
    const r = cylinderBankLayout(3);
    expect(r).toHaveLength(3);
    expect(r.every(([, dz]) => dz === 0)).toBe(true);
    expect(r[0][0]).toBeCloseTo(-0.75, 5);
    expect(r[2][0]).toBeCloseTo(0.75, 5);
  });

  it('5 ve üstü iki sıraya geçer (3+2)', () => {
    const r = cylinderBankLayout(5);
    expect(r).toHaveLength(5);
    expect(r.filter(([, dz]) => dz === 0)).toHaveLength(3);
    expect(r.filter(([, dz]) => dz > 0)).toHaveLength(2);
  });

  it('6 tüp 3+3 dizilir', () => {
    const r = cylinderBankLayout(6);
    expect(r).toHaveLength(6);
    expect(r.filter(([, dz]) => dz === 0)).toHaveLength(3);
    expect(r.filter(([, dz]) => dz > 0)).toHaveLength(3);
  });

  it('sıfır ve negatif güvenli döner', () => {
    expect(cylinderBankLayout(0)).toEqual([]);
    expect(cylinderBankLayout(-2)).toEqual([]);
  });
});

describe('buildPipePlan (bağlantılı topoloji)', () => {
  const mk = (on: boolean, ceilingY: number, nozzles: [number, number][], levels: number[]) => ({
    on,
    ceilingY,
    nozzles,
    levels,
  });

  it('yükseltici tüm katman kotlarını kapsar (kopukluk yok)', () => {
    const segs = buildPipePlan({
      l: 10,
      bankX: -8,
      bankTopY: 1,
      layers: [
        mk(true, -1.0, [[-2, 0]], [-1.4]),
        mk(
          true,
          2.0,
          [
            [-2, 0],
            [2, 0],
          ],
          [1.6],
        ),
      ],
    });
    const riser = segs[0];
    expect(riser.a[0]).toBe(-8);
    expect(riser.a[1]).toBeLessThanOrEqual(-1.4);
    expect(riser.b[1]).toBeGreaterThanOrEqual(2.0);
    expect(riser.active).toBe(true);
  });

  it('her nozul için iniş borusu üretilir', () => {
    const nozzles: [number, number][] = [
      [-2, 0],
      [2, 0],
    ];
    const segs = buildPipePlan({
      l: 10,
      bankX: -8,
      bankTopY: 1,
      layers: [mk(true, 2.0, nozzles, [1.6])],
    });
    const drops = segs.filter((s) => Math.abs(s.a[1] - 1.6) < 1e-9 || Math.abs(s.b[1] - 1.6) < 1e-9);
    expect(drops.length).toBeGreaterThanOrEqual(2);
  });

  it('çok tier nozul için her kot ayrı iniş alır', () => {
    const segs = buildPipePlan({
      l: 10,
      bankX: -8,
      bankTopY: 1,
      layers: [mk(true, 2.0, [[0, 0]], [0.5, 1.5])],
    });
    expect(segs.some((s) => s.b[1] === 0.5)).toBe(true);
    expect(segs.some((s) => s.b[1] === 1.5)).toBe(true);
  });

  it('boş katman listesinde plan boş döner', () => {
    expect(buildPipePlan({ l: 10, bankX: -8, bankTopY: 1, layers: [] })).toEqual([]);
  });

  it('korumasız katmanın hatları pasif (gri) işaretlenir', () => {
    const segs = buildPipePlan({
      l: 10,
      bankX: -8,
      bankTopY: 1,
      layers: [mk(false, -0.5, [[-2, 0]], [-0.9])],
    });
    expect(segs.slice(1).every((s) => !s.active)).toBe(true);
  });
});

describe('nozzleLayout / nozzleTiers / nozzleLevels', () => {
  it('küçük oda tek nozul', () => {
    expect(nozzleLayout(2, 2, 9, 3)).toHaveLength(1);
  });

  it('büyük odada ızgara büyür', () => {
    const r = nozzleLayout(12, 8, 9, 3);
    expect(r.length).toBeGreaterThan(1);
  });

  it('nozullar ortalanır (simetri)', () => {
    const r = nozzleLayout(12, 8, 9, 3);
    const sx = r.reduce((a, [x]) => a + x, 0);
    const sz = r.reduce((a, [, z]) => a + z, 0);
    expect(Math.abs(sx)).toBeLessThan(1e-9);
    expect(Math.abs(sz)).toBeLessThan(1e-9);
  });

  it('maks. aralık kısıtı daha çok nozul zorlar', () => {
    const genis = nozzleLayout(10, 10, 100, 3);
    expect(genis.length).toBeGreaterThan(1);
  });

  it('aşırı büyük mahalde nozul sayısı üst sınırı aşmaz', () => {
    const r = nozzleLayout(10000, 10000, 9, 3);
    expect(r.length).toBeLessThanOrEqual(MAX_NOZZLES);
    expect(r.length).toBeGreaterThan(0);
  });

  it('tier: 4.9 m altı 1, üstü 2', () => {
    expect(nozzleTiers(4, 4.9)).toBe(1);
    expect(nozzleTiers(4.9, 4.9)).toBe(1);
    expect(nozzleTiers(9.8, 4.9)).toBe(2);
  });

  it('tek tier tavana yakın, çok tier dağıtılır', () => {
    expect(nozzleLevels(0, 3, 1)[0]).toBeCloseTo(2.65, 5);
    const two = nozzleLevels(0, 3, 2);
    expect(two).toHaveLength(2);
    expect(two[0]).toBeCloseTo(0.75, 5);
    expect(two[1]).toBeCloseTo(2.25, 5);
  });
});

describe('outerDims', () => {
  it('duvarlar iç ölçülere dıştan eklenir', () => {
    expect(outerDims(10, 6, 0.2)).toEqual({ l: 10.4, w: 6.4 });
  });

  it('negatif kalınlık sıfır sayılır', () => {
    expect(outerDims(10, 6, -1)).toEqual({ l: 10, w: 6 });
  });
});

describe('sectionPlane', () => {
  it('t=1 kesitsizdir (düzlem yapı dışında)', () => {
    expect(sectionPlane('x', 1, 10, 6)).toEqual({ normal: [-1, 0, 0], constant: 5 });
    expect(sectionPlane('z', 1, 10, 6)).toEqual({ normal: [0, 0, -1], constant: 3 });
  });

  it('t=0 ortadan keser', () => {
    expect(sectionPlane('x', 0, 10, 6)).toEqual({ normal: [-1, 0, 0], constant: 0 });
  });

  it('t aralığı [-1,1] dışında kısılır', () => {
    expect(sectionPlane('x', 5, 10, 6).constant).toBe(5);
    expect(sectionPlane('x', -5, 10, 6).constant).toBe(-5);
  });
});

describe('slabsForLayers', () => {
  it('her katmanın tabanına plak verir (en alt: zemin plağı)', () => {
    const r = slabsForLayers([-2, -1.5, 1.5], 0.2);
    expect(r).toEqual([
      { yTop: -2, th: 0.2 },
      { yTop: -1.5, th: 0.2 },
      { yTop: 1.5, th: 0.2 },
    ]);
  });

  it('katmansız yığında plak yoktur', () => {
    expect(slabsForLayers([], 0.2)).toEqual([]);
  });
});

describe('roofGeometry', () => {
  it('30° eğimde mahya ve panel boyu doğru hesaplanır', () => {
    const g = roofGeometry(10, 6, 30, 0.5);
    expect(g.rise).toBeCloseTo(Math.tan(Math.PI / 6) * 3, 5);
    expect(g.slopeLen).toBeCloseTo(3.5 / Math.cos(Math.PI / 6), 5);
    expect(g.panelLen).toBe(11);
  });

  it('varsayılan sabitleri kullanır', () => {
    const g = roofGeometry(10, 6);
    expect(g.rise).toBeCloseTo(Math.tan((ROOF_PITCH_DEG * Math.PI) / 180) * 3, 5);
    expect(g.panelLen).toBe(10 + 2 * ROOF_OVERHANG);
  });

  it('sıfır eğimde mahya oluşmaz', () => {
    const g = roofGeometry(10, 6, 0, 0.5);
    expect(g.rise).toBe(0);
    expect(g.slopeLen).toBeCloseTo(3.5, 5);
  });
});

import { hazardList } from '../src/data/validate';
import { describe, expect, it } from 'vitest';
import {
  buildPipePlan,
  doorLayout,
  MAX_NOZZLES,
  nozzleLayout,
  nozzleLevels,
  nozzleTiers,
  sectionPlane,
  type PipeSeg,
  type V3,
} from '../src/lib/scene/geometry';
import {
  alongPath,
  bankLayout,
  cameraPose,
  cylinderShape,
  MAX_DRAWN_CYLINDERS,
  personnelLayout,
  ROOM_LABEL,
  roofLayout,
  roomKindForHazard,
  roomLayout,
  type RoomKind,
  UNIT,
  STORE_AISLE,
  storeRoomLayout,
} from '../src/lib/scene/layout';
import { cylinderData } from '../src/data/validate';

/** p noktası a-b doğru parçası üzerinde mi? */
const onSeg = (p: V3, s: PipeSeg) => {
  const d = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  return Math.abs(d(s.a, p) + d(p, s.b) - d(s.a, s.b)) < 1e-9;
};
/** Dallar ana hattı z=0'da ortadan kesebilir; uçlarla birlikte bu nokta da denenir. */
const joints = (s: PipeSeg): V3[] => [s.a, s.b, [s.a[0], s.a[1], 0], [s.b[0], s.b[1], 0]];
/** Tüm segmentler tek parça hâlinde bağlı mı? */
const connected = (segs: PipeSeg[]) => {
  const touch = (p: PipeSeg, q: PipeSeg) => [...joints(p), ...joints(q)].some((c) => onSeg(c, p) && onSeg(c, q));
  const seen = new Set([0]);
  for (let size = 0; size < seen.size;) {
    size = seen.size;
    segs.forEach((s, i) => {
      if ([...seen].some((j) => touch(s, segs[j]))) seen.add(i);
    });
  }
  return seen.size === segs.length;
};

describe('doorLayout', () => {
  it('normal odada 1.0 × 2.1 m kapı, küçük odada kapı yok', () => {
    expect(doorLayout(10, 3)).toEqual({ x: -2.5, w: 1.0, h: 2.1 });
    expect(doorLayout(1, 1)).toBeNull();
  });

  it('kapı duvar dışına taşmaz', () => {
    for (const l of [1.2, 2, 5, 20]) {
      const r = doorLayout(l, 3)!;
      expect(Math.abs(r.x) + r.w / 2).toBeLessThanOrEqual(l / 2 + 1e-9);
    }
  });
});

describe('roomLayout', () => {
  it('10×6×3 m odada iki sıra pano ve kablo tavası', () => {
    const r = roomLayout('pano', 10, 6, 3);
    expect(r.rows).toHaveLength(2);
    expect(r.units).toHaveLength(20);
    expect(r.unitH).toBeCloseTo(2.1, 5);
    expect(r.trayY!).toBeLessThan(3);
  });

  it.each([
    [2.2, 2, 2.4],
    [10, 6, 3],
    [20, 10, 4],
    [40, 25, 6],
    [200, 200, 10],
  ])('%s×%s×%s: panolar odada kalır, üst üste binmez, önünde koridor var', (l, w, h) => {
    const r = roomLayout('pano', l, w, h);
    expect(r.units.length).toBeGreaterThan(0);
    for (const c of r.units) {
      expect(Math.abs(c.x) + UNIT.pano.w / 2).toBeLessThanOrEqual(l / 2);
      expect(Math.abs(c.z) + UNIT.pano.d / 2).toBeLessThanOrEqual(w / 2);
    }
    const zs = [...new Set(r.units.map((c) => c.z))].sort((a, b) => a - b);
    zs.slice(1).forEach((z, i) => expect(z - zs[i] - UNIT.pano.d).toBeCloseTo(UNIT.pano.aisle, 9));
    for (const z of zs) {
      const xs = r.units
        .filter((c) => c.z === z)
        .map((c) => c.x)
        .sort((a, b) => a - b);
      xs.slice(1).forEach((x, i) => expect(x - xs[i]).toBeGreaterThanOrEqual(UNIT.pano.w - 1e-9));
    }
    expect(r.unitH).toBeLessThan(h);
  });

  it('alçak veya dar hacme pano konmaz', () => {
    expect(roomLayout('pano', 10, 6, 1.2).units).toEqual([]);
    expect(roomLayout('pano', 10, 1, 3).units).toEqual([]);
  });

  it('tavana yakın panoda kablo tavası çizilmez', () => {
    expect(roomLayout('pano', 10, 6, 2.5).trayY).toBeNull();
  });
});

describe('bankLayout', () => {
  const shape = cylinderShape('80L-300bar');

  it.each([1, 3, 5, 8, 37, 160])('%s tüp: adet doğru, çakışma yok, oda duvarının dışında', (n) => {
    const b = bankLayout(n, shape, 6, -5.3, 0);
    expect(b.cylinders).toHaveLength(n);
    for (const [x] of b.cylinders) expect(x + shape.d / 2).toBeLessThan(-5.3);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < i; j++) {
        const [a, c] = [b.cylinders[i], b.cylinders[j]];
        expect(Math.hypot(a[0] - c[0], a[2] - c[2])).toBeGreaterThan(shape.d);
      }
  });

  it('kolektörler tek parça ve yükselticiye bağlı; her sıra kendi kolektörünün altında', () => {
    const b = bankLayout(60, shape, 6, -5.3, 0);
    expect(b.rows.length).toBeGreaterThan(1);
    expect(connected(b.pipes)).toBe(true);
    expect(b.pipes.some((s) => onSeg([-5.3, b.manifoldY, 0], s))).toBe(true);
    for (const [x, , z] of b.cylinders)
      expect(b.pipes.some((s) => onSeg([x + b.manifoldDx, b.manifoldY, z], s))).toBe(true);
  });

  it('sıfır ve negatif güvenli, aşırı adet sınırlı', () => {
    expect(bankLayout(0, shape, 6, -5, 0).pipes).toEqual([]);
    expect(bankLayout(-2, shape, 6, -5, 0).cylinders).toEqual([]);
    expect(bankLayout(1e6, shape, 6, -5, 0).cylinders).toHaveLength(MAX_DRAWN_CYLINDERS);
  });

  it('katalogdaki her tüpün kendi ölçüsü var', () => {
    const fallback = cylinderShape('bilinmeyen');
    const ids = [...cylinderData.halocarbon, ...cylinderData.inert, ...cylinderData.co2].map((c) => c.id);
    for (const id of ids) expect(cylinderShape(id)).not.toBe(fallback);
  });
});

describe('storeRoomLayout', () => {
  const at = { w: 6, wallX: -5.2, floorY: 0, topY: 3 };

  it.each([
    ['40L', 3],
    ['80L-300bar', 60],
    ['CO2-LP', 3],
    ['CO2-68L', 400],
  ])('%s × %s: tüpler ve kolektör odanın içinde, önünde koridor var', (id, n) => {
    const shape = cylinderShape(id);
    const bank = bankLayout(n, shape, 6, -5.36, 0);
    const r = storeRoomLayout(bank, at)!;
    const halfX = (shape.tank ? shape.h : shape.d) / 2;
    for (const [x, , z] of bank.cylinders) {
      expect(x - halfX - r.x0).toBeGreaterThanOrEqual(STORE_AISLE - 1e-9);
      expect(x + halfX).toBeLessThan(r.x1);
      expect(Math.abs(z) + shape.d / 2).toBeLessThan(r.halfZ);
    }
    expect(bank.manifoldY).toBeLessThan(r.topY);
    // kapı koridora açılır, tüplere çarpmaz
    expect(r.door.x - r.door.w / 2).toBeGreaterThanOrEqual(r.x0);
    expect(r.door.x + r.door.w / 2).toBeLessThanOrEqual(bank.minX + 1e-9);
  });

  it('dar farkta pano odasıyla hizalanır, geniş mahalde yalnız gereken kadar olur', () => {
    const bank = bankLayout(12, cylinderShape('80L-300bar'), 6, -5.36, 0);
    expect(storeRoomLayout(bank, at)!.halfZ).toBe(3);
    expect(storeRoomLayout(bank, { ...at, w: 25 })!.halfZ).toBeLessThan(4);
  });

  it('tüp yoksa oda da yok', () => {
    expect(storeRoomLayout(bankLayout(0, cylinderShape('40L'), 6, -5.36, 0), at)).toBeNull();
  });
});

const base = (l: number, w: number, h: number, kind: RoomKind = 'pano') => ({
  l,
  w,
  h,
  wallT: 0.2,
  occupied: true,
  roomBottom: 0,
  groundY: -0.2,
  doorX: doorLayout(l, h)?.x ?? null,
  rows: roomLayout(kind, l, w, h).rows,
  unitD: UNIT[kind].d,
  store: null,
});

describe('mahal tipleri', () => {
  const kinds = Object.keys(ROOM_LABEL) as RoomKind[];

  it('veri dosyasındaki her tehlike sınıfının bir mahal tipi vardır', () => {
    for (const h of hazardList) expect(roomKindForHazard(h.id), h.id).not.toBeNull();
    expect(roomKindForHazard('C-elektrik')).toBe('pano');
    expect(roomKindForHazard('B')).toBe('sivi');
    expect(roomKindForHazard('yok')).toBeNull();
  });

  it.each(kinds)('%s: donanım odaya sığar, koridor kalır ve personel donanıma çarpmaz', (kind) => {
    const u = UNIT[kind];
    for (const [l, w, h] of [
      [4, 3, 3],
      [10, 6, 3],
      [25, 15, 5],
      [40, 25, 6],
    ]) {
      const r = roomLayout(kind, l, w, h);
      expect(r.units.length).toBeGreaterThan(0);
      expect(r.unitH).toBeLessThanOrEqual(h - u.headroom);
      for (const c of r.units) {
        expect(Math.abs(c.x) + r.unitW / 2).toBeLessThanOrEqual(l / 2);
        expect(Math.abs(c.z) + r.unitD / 2).toBeLessThanOrEqual(w / 2);
      }
      const zs = [...new Set(r.units.map((c) => c.z))];
      zs.slice(1).forEach((z, i) => expect(z - zs[i] - r.unitD).toBeCloseTo(u.aisle, 9));
      const front = Math.max(...zs) + r.unitD / 2;
      for (const p of personnelLayout(base(l, w, h, kind))) {
        for (let t = 0; t <= 1; t += 0.05) expect(alongPath(p.path, t).position[2]).toBeGreaterThan(front + 0.3);
      }
    }
  });
});

describe('roofLayout', () => {
  it('mahya 8° eğimle yükselir; maket görünümünde yalnız sağ uç örtülür', () => {
    const full = roofLayout(10, 6, 0.2, true);
    expect(full.rise).toBeCloseTo(3.2 * Math.tan((8 * Math.PI) / 180), 6);
    expect([full.x0, full.x1]).toEqual([-5.5, 5.5]);
    const cut = roofLayout(10, 6, 0.2, false);
    expect(cut.x1).toBe(full.x1);
    expect(cut.x0).toBeGreaterThan(1);
  });
});

describe('personnelLayout', () => {
  it.each([
    [10, 6, 3],
    [20, 10, 4],
    [40, 25, 6],
    [4, 3, 2.6],
  ])('%s×%s×%s: personel odada başlar, pano içinden geçmeden kapıdan çıkar', (l, w, h) => {
    const s = base(l, w, h);
    const people = personnelLayout(s);
    expect(people.length).toBeGreaterThan(0);
    const front = Math.max(...s.rows.map((r) => r.z)) + UNIT.pano.d / 2;
    for (const p of people) {
      for (let t = 0; t <= 1; t += 0.02) {
        const [x, , z] = alongPath(p.path, t).position;
        expect(z).toBeGreaterThan(front + 0.3);
        // duvar düzlemini yalnız kapı açıklığında geçer
        if (z > w / 2 - 0.3 && z < w / 2 + 0.3) expect(Math.abs(x - s.doorX!)).toBeLessThan(0.3);
      }
      const end = alongPath(p.path, 1).position;
      expect(end[2]).toBeGreaterThan(w / 2 + 1);
      expect(end[1]).toBeCloseTo(-0.2, 9);
    }
  });

  it('insansız veya çok küçük mahalde içeride kimse yoktur', () => {
    expect(personnelLayout({ ...base(10, 6, 3), occupied: false })).toEqual([]);
    expect(personnelLayout(base(10, 6, 1.5))).toEqual([]);
  });

  it('tüp odasındaki kişi koridorda durur ve tahliye yolu yoktur', () => {
    const bank = bankLayout(3, cylinderShape('40L'), 6, -5.36, 0);
    const store = storeRoomLayout(bank, { w: 6, wallX: -5.2, floorY: 0, topY: 3 })!;
    const [p] = personnelLayout({ ...base(10, 6, 3), occupied: false, store });
    expect(p.path).toHaveLength(1);
    expect(p.path[0][0]).toBeGreaterThan(store.x0);
    expect(p.path[0][0] + 0.3).toBeLessThan(bank.minX);
  });
});

describe('buildPipePlan (bağlantılı topoloji)', () => {
  const nozzles = nozzleLayout(10, 6, 9, 3);
  const room = { on: true, ceilingY: 1.4, nozzles, levels: [1.2] };

  it('bütün nozullar kolektöre kesintisiz bağlıdır', () => {
    const under = { on: true, ceilingY: -1.6, nozzles, levels: [-1.8] };
    const segs = buildPipePlan({ riserX: -5.3, manifoldY: 0, layers: [under, room] });
    expect(connected(segs)).toBe(true);
    expect(onSeg([-5.3, 0, 0], segs[0])).toBe(true);
    for (const [x, z] of nozzles) for (const y of [1.2, -1.8]) expect(segs.some((s) => onSeg([x, y, z], s))).toBe(true);
  });

  it('çok sıralı nozulda iniş bütün kotlardan geçer', () => {
    const segs = buildPipePlan({
      riserX: -8,
      manifoldY: 0,
      layers: [{ ...room, nozzles: [[0, 0]], levels: [0.5, 1.2] }],
    });
    for (const y of [0.5, 1.2]) expect(segs.some((s) => s.kind === 'drop' && onSeg([0, y, 0], s))).toBe(true);
  });

  it('korunmayan boşluğa hat çizilmez', () => {
    expect(buildPipePlan({ riserX: -8, manifoldY: 0, layers: [{ ...room, on: false }] })).toEqual([]);
    expect(buildPipePlan({ riserX: -8, manifoldY: 0, layers: [] })).toEqual([]);
  });
});

describe('cameraPose', () => {
  const dims = { l: 10, w: 6, total: 3, roomBottom: -1.5, roomH: 3, storeMinX: -6, storeHalfZ: 2, roofH: 0.6 };

  it('büyük mahalde ve dar ekranda kamera uzaklaşır', () => {
    const dist = (d: typeof dims, aspect: number) => {
      const p = cameraPose('genel', d, aspect);
      return Math.hypot(...p.position.map((v, i) => v - p.target[i]));
    };
    expect(dist({ ...dims, l: 40, w: 25, storeMinX: -22 }, 2)).toBeGreaterThan(2.5 * dist(dims, 2));
    expect(dist(dims, 0.8)).toBeGreaterThan(dist(dims, 2));
  });

  it('iç görünümde kamera odanın içindedir', () => {
    for (const s of [0.2, 1, 5]) {
      const [x, y, z] = cameraPose('ic', { ...dims, l: 10 * s, w: 6 * s }, 2).position;
      expect(Math.abs(x)).toBeLessThan(5 * s);
      expect(Math.abs(z)).toBeLessThan(3 * s);
      expect(y).toBeGreaterThan(-1.5);
      expect(y).toBeLessThan(1.5);
    }
  });

  it('bütün görünümler sonlu değer verir', () => {
    for (const v of ['genel', 'ic', 'ust', 'tup'] as const)
      expect(cameraPose(v, dims, 2).position.every(Number.isFinite)).toBe(true);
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

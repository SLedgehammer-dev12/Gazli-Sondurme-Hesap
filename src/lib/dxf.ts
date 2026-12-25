import { formatDecimal } from './parse';
import { dimensionM, type PlanGeometry } from './plan';

/** Katman adı ve AutoCAD renk numarası. */
const LAYERS = { DUVAR: 7, KAPI: 8, BORU: 1, TUP: 1, NOZUL: 5, OLCU: 3, NOT: 2 } as const;
type Layer = keyof typeof LAYERS;

/** DXF R12 yalnız ASCII taşır; Türkçe harfler karşılıklarına çevrilir. */
const ascii = (s: string) =>
  s
    .replace(/ı/g, 'i')
    .replace(/×/g, 'x')
    .replace(/²/g, '2')
    .normalize('NFD')
    .replace(/[^\x20-\x7e]/g, '');

const n = (v: number) => (Math.abs(v) < 1e-9 ? '0' : String(Number(v.toFixed(5))));

/**
 * Planın DXF R12 (AC1009) dosyası; birim metredir. Ekranda aşağı bakan z ekseni, çizimde y yukarı
 * bakacak şekilde çevrilir.
 */
export function planDxf(plan: PlanGeometry, title: string): string {
  const out: string[] = [];
  const put = (...pairs: (string | number)[]) => out.push(...pairs.map(String));
  const line = (layer: Layer, x1: number, z1: number, x2: number, z2: number) =>
    put(0, 'LINE', 8, layer, 10, n(x1), 20, n(-z1), 30, 0, 11, n(x2), 21, n(-z2), 31, 0);
  const circle = (layer: Layer, x: number, z: number, r: number) =>
    put(0, 'CIRCLE', 8, layer, 10, n(x), 20, n(-z), 30, 0, 40, n(r));
  /** Yatayda ortalı yazı */
  const text = (layer: Layer, x: number, z: number, h: number, value: string, angle = 0) =>
    put(
      ...[0, 'TEXT', 8, layer, 10, n(x), 20, n(-z), 30, 0, 40, n(h), 1, ascii(value), 50, angle],
      ...[72, 1, 11, n(x), 21, n(-z), 31, 0],
    );
  const loop = (layer: Layer, points: [number, number][]) =>
    points.forEach(([x, z], i) => {
      const [x2, z2] = points[(i + 1) % points.length];
      line(layer, x, z, x2, z2);
    });

  const { bounds: b, text: u, wall, door, shape } = plan;
  put(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 6);
  put(9, '$EXTMIN', 10, n(b.x0), 20, n(-b.z1), 30, 0, 9, '$EXTMAX', 10, n(b.x1), 20, n(-b.z0), 30, 0, 0, 'ENDSEC');
  put(0, 'SECTION', 2, 'TABLES');
  put(0, 'TABLE', 2, 'LTYPE', 70, 1, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, 0);
  put(0, 'ENDTAB', 0, 'TABLE', 2, 'LAYER', 70, Object.keys(LAYERS).length);
  for (const [name, color] of Object.entries(LAYERS)) {
    put(0, 'LAYER', 2, name, 70, 0, 62, color, 6, 'CONTINUOUS');
  }
  put(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');

  loop('DUVAR', plan.inner);
  loop('DUVAR', plan.outer);
  if (door) {
    const [x0, x1, z] = [door.x - door.w / 2, door.x + door.w / 2, plan.inner[plan.inner.length - 1][1]];
    line('KAPI', x0, z, x0, z + wall + door.w);
    line('KAPI', x1, z, x1, z + wall);
    put(0, 'ARC', 8, 'KAPI', 10, n(x0), 20, n(-z - wall), 30, 0, 40, n(door.w), 50, 270, 51, 0);
  }
  for (const { a, b: e } of plan.pipes) line('BORU', a[0], a[2], e[0], e[2]);
  for (const [x, , z] of plan.cylinders) {
    if (shape.tank) {
      const [h, d] = [shape.h / 2, shape.d / 2];
      loop('TUP', [
        [x - h, z - d],
        [x + h, z - d],
        [x + h, z + d],
        [x - h, z + d],
      ]);
    } else circle('TUP', x, z, shape.d / 2);
  }
  for (const [x, z] of plan.nozzles) circle('NOZUL', x, z, 0.1);
  for (const d of plan.dimensions) {
    const seg = (p: number, q: number, r: number, s: number) =>
      d.vertical ? line('OLCU', r, p, s, q) : line('OLCU', p, r, q, s);
    const [mid, tick] = [(d.a + d.b) / 2, u * 0.4];
    seg(d.a, d.b, d.at, d.at);
    seg(d.a, d.a, d.at - tick, d.at + tick);
    seg(d.b, d.b, d.at - tick, d.at + tick);
    const value = `${formatDecimal(dimensionM(d))} m`;
    if (d.vertical) text('OLCU', d.at - tick, mid, u, value, 90);
    else text('OLCU', mid, d.at - tick, u, value);
  }
  const x = (b.x0 + b.x1) / 2;
  text('NOT', x, b.z1 + u, u, title);
  text('NOT', x, b.z1 + 2.8 * u, u * 0.8, 'Nozul, boru, tup ve kapi yerleri SEMATIKTIR. Imalat icin kullanilmaz.');
  put(0, 'ENDSEC', 0, 'EOF');
  return `${out.join('\r\n')}\r\n`;
}

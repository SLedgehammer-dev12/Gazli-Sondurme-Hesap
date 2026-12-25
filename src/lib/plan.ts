import { nozzleData } from '../data/validate';
import type { CalcInput } from './calc';
import {
  buildPipePlan,
  cornerEdges,
  doorLayout,
  roomNozzles,
  type DoorOpening,
  type PipeSeg,
  type V3,
} from './scene/geometry';
import { bankLayout, cylinderShape, type CylinderShape } from './scene/layout';

const NOZZLE = nozzleData.models.find((m) => m.id === nozzleData.defaultModel) ?? nozzleData.models[0];

type Point = [number, number];

export interface PlanDimension {
  a: number;
  b: number;
  /** Ölçü çizgisinin diğer eksendeki yeri */
  at: number;
  vertical: boolean;
}

/** Üstten plan (m): x sağa, z aşağı (kapı cephesine) doğru. Ekrandaki çizim ve DXF aynı veriyi kullanır. */
export interface PlanGeometry {
  wall: number;
  inner: Point[];
  outer: Point[];
  door: DoorOpening | null;
  pipes: PipeSeg[];
  cylinders: V3[];
  shape: CylinderShape;
  nozzles: Point[];
  dimensions: PlanDimension[];
  /** Yazı yüksekliği; çizimin büyüklüğüne uyar */
  text: number;
  bounds: { x0: number; z0: number; x1: number; z1: number };
}

/** Mahalin dış hattı; `t` kadar dışarı kaydırılır. */
function outline(L: number, W: number, edge: { x: number; z: number } | null, t: number): Point[] {
  const [x0, x1, z0, z1] = [-L / 2 - t, L / 2 + t, -W / 2 - t, W / 2 + t];
  if (!edge) {
    return [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ];
  }
  return [
    [x0, z0],
    [edge.x + t, z0],
    [edge.x + t, edge.z - t],
    [x1, edge.z - t],
    [x1, z1],
    [x0, z1],
  ];
}

/** Ölçüler geçersizse null. */
export function planGeometry(input: CalcInput, cylId: string, bankCount: number): PlanGeometry | null {
  const { L, W, H, notch } = input;
  const valid =
    [L, W, H].every((v) => Number.isFinite(v) && v > 0) &&
    (!notch || (notch.l > 0 && notch.l < L && notch.w > 0 && notch.w < W));
  if (!valid) return null;

  const wall = Math.max(0.05, input.wallT ?? 0.2);
  const [x0, x1, z0, z1] = [-L / 2, L / 2, -W / 2, W / 2];
  const edge = notch ? cornerEdges(L, W, notch) : null;
  const riserX = x0 - wall - 0.16;
  const shape = cylinderShape(cylId);
  const bank = bankLayout(bankCount, shape, W, riserX, 0);
  const { nozzles, mainZ } = roomNozzles(L, W, notch, NOZZLE.maxAreaM2, NOZZLE.maxSpacingM);
  const pipes = [
    ...bank.pipes,
    ...buildPipePlan({ riserX, manifoldY: 0, mainZ, layers: [{ on: true, ceilingY: 0, nozzles, levels: [0] }] }),
  ].filter(({ a, b }) => a[0] !== b[0] || a[2] !== b[2]);

  const left = Math.min(bank.minX, riserX) - 0.2;
  const u = Math.max(x1 - left, W, 2 * bank.halfZ) * 0.025;
  const dimensions: PlanDimension[] = [
    { a: x0, b: x1, at: z1 + wall + 3 * u, vertical: false },
    { a: z0, b: z1, at: x1 + wall + 3 * u, vertical: true },
  ];
  if (edge) {
    dimensions.push(
      { a: edge.x, b: x1, at: z0 - wall - u, vertical: false },
      { a: z0, b: edge.z, at: x1 + wall + u, vertical: true },
    );
  }
  return {
    wall,
    inner: outline(L, W, edge, 0),
    outer: outline(L, W, edge, wall),
    door: doorLayout(L, H),
    pipes,
    cylinders: bank.cylinders,
    shape,
    nozzles,
    dimensions,
    text: u,
    bounds: {
      x0: left - u,
      z0: Math.min(z0, -bank.halfZ) - wall - 4 * u,
      x1: x1 + wall + 4 * u,
      z1: Math.max(z1, bank.halfZ) + wall + 4 * u,
    },
  };
}

/** Ölçü yazısındaki uzunluk (m), santimetreye yuvarlanır. */
export const dimensionM = (d: PlanDimension) => Math.round((d.b - d.a) * 100) / 100;

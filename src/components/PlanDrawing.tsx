import { nozzleData } from '../data/validate';
import type { CalcInput } from '../lib/calc';
import { formatDecimal } from '../lib/parse';
import { buildPipePlan, cornerEdges, doorLayout, roomNozzles } from '../lib/scene/geometry';
import { bankLayout, cylinderShape } from '../lib/scene/layout';

const NOZZLE = nozzleData.models.find((m) => m.id === nozzleData.defaultModel) ?? nozzleData.models[0];

interface Props {
  input: CalcInput;
  cylId: string;
  /** Çizilen tüp sayısı; ortak grupta grubun tamamı. */
  bankCount: number;
}

/** İki uçlu ölçü çizgisi; `vertical` ise yazı çizgi boyunca döner. */
function Dimension({ a, b, at, vertical, u }: { a: number; b: number; at: number; vertical?: boolean; u: number }) {
  const mid = (a + b) / 2;
  const tick = u * 0.4;
  const line = (p: number, q: number, r: number, s: number) =>
    vertical ? { x1: r, y1: p, x2: s, y2: q } : { x1: p, y1: r, x2: q, y2: s };
  const [x, y] = vertical ? [at - u * 0.4, mid] : [mid, at - u * 0.4];
  return (
    <g>
      <line {...line(a, b, at, at)} />
      <line {...line(a, a, at - tick, at + tick)} />
      <line {...line(b, b, at - tick, at + tick)} />
      <text x={x} y={y} transform={vertical ? `rotate(-90 ${x} ${y})` : undefined} textAnchor="middle">
        {formatDecimal(Math.round((b - a) * 100) / 100)} m
      </text>
    </g>
  );
}

/**
 * Üstten ölçülü plan. Nozul, boru ve tüp yerleri 3D ile aynı şematik yerleşimden gelir;
 * yalnız mahal ölçüleri girdidir.
 */
export default function PlanDrawing({ input, cylId, bankCount }: Props) {
  const { L, W, H, notch } = input;
  const valid =
    [L, W, H].every((v) => Number.isFinite(v) && v > 0) &&
    (!notch || (notch.l > 0 && notch.l < L && notch.w > 0 && notch.w < W));
  if (!valid) return null;

  const wall = Math.max(0.05, input.wallT ?? 0.2);
  const [x0, x1, z0, z1] = [-L / 2, L / 2, -W / 2, W / 2];
  const edge = notch ? cornerEdges(L, W, notch) : null;
  const outline = edge ? `M${x0} ${z0}H${edge.x}V${edge.z}H${x1}V${z1}H${x0}Z` : `M${x0} ${z0}H${x1}V${z1}H${x0}Z`;
  const riserX = x0 - wall - 0.16;
  const shape = cylinderShape(cylId);
  const bank = bankLayout(bankCount, shape, W, riserX, 0);
  const { nozzles, mainZ } = roomNozzles(L, W, notch, NOZZLE.maxAreaM2, NOZZLE.maxSpacingM);
  const pipes = [
    ...bank.pipes,
    ...buildPipePlan({ riserX, manifoldY: 0, mainZ, layers: [{ on: true, ceilingY: 0, nozzles, levels: [0] }] }),
  ].filter(({ a, b }) => a[0] !== b[0] || a[2] !== b[2]);
  const door = doorLayout(L, H);

  // yazı ve işaret boyu çizimin büyüklüğüne uyar
  const left = Math.min(bank.minX, riserX) - 0.2;
  const u = Math.max(x1 - left, W, 2 * bank.halfZ) * 0.025;
  const box = {
    x: left - u,
    y: Math.min(z0, -bank.halfZ) - wall - 4 * u,
    x2: x1 + wall + 4 * u,
    y2: Math.max(z1, bank.halfZ) + wall + 4 * u,
  };
  const label = `${formatDecimal(L)} × ${formatDecimal(W)} m${notch ? ' L biçimli' : ''} mahalin ölçülü planı`;
  return (
    <figure className="plan">
      <svg viewBox={`${box.x} ${box.y} ${box.x2 - box.x} ${box.y2 - box.y}`} role="img" aria-label={label}>
        <path d={outline} fill="#fff" stroke="#59636e" strokeWidth={2 * wall} strokeLinejoin="miter" />
        <path d={outline} fill="#f4f6f8" />
        {door && (
          <g>
            <rect x={door.x - door.w / 2} y={z1} width={door.w} height={wall} fill="#fff" />
            <path
              d={`M${door.x - door.w / 2} ${z1 + wall}v${door.w}A${door.w} ${door.w} 0 0 0 ${door.x + door.w / 2} ${z1 + wall}`}
              fill="none"
              stroke="#59636e"
              strokeWidth={u * 0.1}
            />
          </g>
        )}
        <g stroke="#c4161c" strokeWidth={u * 0.22} strokeLinecap="round">
          {pipes.map(({ a, b }, i) => (
            <line key={i} x1={a[0]} y1={a[2]} x2={b[0]} y2={b[2]} />
          ))}
        </g>
        <g fill="#fff" stroke="#c4161c" strokeWidth={u * 0.12}>
          {bank.cylinders.map(([x, , z], i) =>
            shape.tank ? (
              <rect key={i} x={x - shape.h / 2} y={z - shape.d / 2} width={shape.h} height={shape.d} rx={shape.d / 3} />
            ) : (
              <circle key={i} cx={x} cy={z} r={shape.d / 2} />
            ),
          )}
        </g>
        <g fill="#0b5cad">
          {nozzles.map(([x, z]) => (
            <circle key={`${x}|${z}`} cx={x} cy={z} r={u * 0.35} />
          ))}
        </g>
        <g className="plandims" stroke="#222" strokeWidth={u * 0.07} fontSize={u}>
          <Dimension a={x0} b={x1} at={z1 + wall + 3 * u} u={u} />
          <Dimension a={z0} b={z1} at={x1 + wall + 3 * u} vertical u={u} />
          {edge && <Dimension a={edge.x} b={x1} at={z0 - wall - u} u={u} />}
          {edge && <Dimension a={z0} b={edge.z} at={x1 + wall + u} vertical u={u} />}
        </g>
      </svg>
      <figcaption>
        Mavi nokta nozul, kırmızı çizgi boru, daireler tüptür. Mahal ölçüleri girdidir. Nozul, boru, tüp ve kapı yerleri
        şematiktir; imalatta üretici yerleşimi kullanılır.{notch && ' Eksik köşenin yönü gerçekte farklı olabilir.'}
      </figcaption>
    </figure>
  );
}

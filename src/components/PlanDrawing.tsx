import type { CalcInput } from '../lib/calc';
import { download, fileBase } from '../lib/download';
import { planDxf } from '../lib/dxf';
import { formatDecimal } from '../lib/parse';
import { dimensionM, planGeometry, type PlanDimension } from '../lib/plan';

interface Props {
  input: CalcInput;
  cylId: string;
  /** Çizilen tüp sayısı; ortak grupta grubun tamamı. */
  bankCount: number;
  /** Verilirse DXF indirme düğmesi çıkar (raporda verilmez). */
  fileName?: string;
}

/** İki uçlu ölçü çizgisi; düşeyde yazı çizgi boyunca döner. */
function Dimension({ d, u }: { d: PlanDimension; u: number }) {
  const { a, b, at, vertical } = d;
  const mid = (a + b) / 2;
  const tick = u * 0.4;
  const line = (p: number, q: number, r: number, s: number) =>
    vertical ? { x1: r, y1: p, x2: s, y2: q } : { x1: p, y1: r, x2: q, y2: s };
  const [x, y] = vertical ? [at - tick, mid] : [mid, at - tick];
  return (
    <g>
      <line {...line(a, b, at, at)} />
      <line {...line(a, a, at - tick, at + tick)} />
      <line {...line(b, b, at - tick, at + tick)} />
      <text x={x} y={y} transform={vertical ? `rotate(-90 ${x} ${y})` : undefined} textAnchor="middle">
        {formatDecimal(dimensionM(d))} m
      </text>
    </g>
  );
}

const path = (points: [number, number][]) => `M${points.map((p) => p.join(' ')).join('L')}Z`;

/**
 * Üstten ölçülü plan. Nozul, boru ve tüp yerleri 3D ile aynı şematik yerleşimden gelir;
 * yalnız mahal ölçüleri girdidir.
 */
export default function PlanDrawing({ input, cylId, bankCount, fileName }: Props) {
  const plan = planGeometry(input, cylId, bankCount);
  if (!plan) return null;
  const { bounds: b, text: u, wall, door, shape } = plan;
  const size = `${formatDecimal(input.L)} × ${formatDecimal(input.W)} m${input.notch ? ' L biçimli' : ''}`;
  const z1 = input.W / 2;
  return (
    <figure className="plan">
      {fileName !== undefined && (
        <div className="btnrow">
          <button
            type="button"
            className="ghost small"
            onClick={() =>
              download(
                planDxf(plan, `${fileName || 'Mahal'}: ${size}`),
                'application/dxf',
                `${fileBase(fileName) || 'mahal'}-plan.dxf`,
              )
            }
          >
            AutoCAD dosyası indir (DXF)
          </button>
        </div>
      )}
      <svg
        viewBox={`${b.x0} ${b.z0} ${b.x1 - b.x0} ${b.z1 - b.z0}`}
        role="img"
        aria-label={`${size} mahalin ölçülü planı`}
      >
        <path d={path(plan.outer)} fill="#59636e" />
        <path d={path(plan.inner)} fill="#f4f6f8" />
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
          {plan.pipes.map(({ a, b: e }, i) => (
            <line key={i} x1={a[0]} y1={a[2]} x2={e[0]} y2={e[2]} />
          ))}
        </g>
        <g fill="#fff" stroke="#c4161c" strokeWidth={u * 0.12}>
          {plan.cylinders.map(([x, , z], i) =>
            shape.tank ? (
              <rect key={i} x={x - shape.h / 2} y={z - shape.d / 2} width={shape.h} height={shape.d} rx={shape.d / 3} />
            ) : (
              <circle key={i} cx={x} cy={z} r={shape.d / 2} />
            ),
          )}
        </g>
        <g fill="#0b5cad">
          {plan.nozzles.map(([x, z]) => (
            <circle key={`${x}|${z}`} cx={x} cy={z} r={u * 0.35} />
          ))}
        </g>
        <g className="plandims" stroke="#222" strokeWidth={u * 0.07} fontSize={u}>
          {plan.dimensions.map((d, i) => (
            <Dimension key={i} d={d} u={u} />
          ))}
        </g>
      </svg>
      <figcaption>
        Mavi nokta nozul, kırmızı çizgi boru, daireler tüptür. Mahal ölçüleri girdidir. Nozul, boru, tüp ve kapı yerleri
        şematiktir; imalatta üretici yerleşimi kullanılır.
        {input.notch && ' Eksik köşenin yönü gerçekte farklı olabilir.'}
      </figcaption>
    </figure>
  );
}

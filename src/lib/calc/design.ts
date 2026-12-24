import { co2MaterialList } from '../../data/validate';
import type { CalcInput, GasDef } from './types';

type DesignInput = Pick<CalcInput, 'standard' | 'hazard' | 'actuation' | 'co2Material'>;

/** Seçili standart + tehlike için otomatik tasarım konsantrasyonu. */
export interface DesignValue {
  /** Otomatik değer (%); null → standart değer vermez, manuel C zorunludur. */
  c: number | null;
  /** Manuel C'nin karşılaştırılacağı alt sınır (%). */
  floorC: number;
  /** Değer standart tablosundan/kuralından doğrulandı mı? */
  verified: boolean;
}

/** Derin A sınıfı: hiçbir standart otomatik konsantrasyon vermez (NFPA 2001 §7.2.2.1.3). */
export const DEEP_CLASS_A = 'A-derin';

export function designValue(input: DesignInput, gas: GasDef): DesignValue | null {
  if (!gas.standards.includes(input.standard)) return null;
  const table = gas.designC[input.standard];
  if (!table) return null;

  if (gas.category === 'co2') {
    const base = table[input.hazard];
    if (base === undefined) return null;
    if (input.hazard !== 'Surface' || input.co2Material === undefined) return { c: base, floorC: base, verified: true };
    const material = co2MaterialList.find((m) => m.id === input.co2Material);
    return material ? { c: material.designC, floorC: material.designC, verified: true } : null;
  }

  const verified = !gas.unverifiedDesign?.[input.standard]?.includes(input.hazard);
  if (input.hazard === DEEP_CLASS_A) {
    const surface = table['A-yuzey'];
    return surface === undefined ? null : { c: null, floorC: surface, verified: false };
  }
  const manual =
    input.standard === 'NFPA2001' && input.actuation === 'manual'
      ? gas.designCManualActuation?.[input.hazard]
      : undefined;
  const c = manual ?? table[input.hazard];
  return c === undefined ? null : { c, floorC: c, verified };
}

const pct = (x: number) => String(Math.round(x * 100) / 100);

/** Tasarım değerinin nereden geldiğini gösteren tek satır (izlenebilirlik); veri yoksa null. */
export function designTrace(input: DesignInput, gas: GasDef): string | null {
  if (gas.category === 'co2' || input.hazard === DEEP_CLASS_A) return null;
  if (input.standard === 'NFPA2001') {
    const a = gas.mecNfpa?.['A-yuzey'];
    const b = gas.mecNfpa?.['B'];
    if (input.hazard === 'B') return b === undefined ? null : `heptan MEC %${b} × 1.3 = %${pct(b * 1.3)}`;
    if (a === undefined) return null;
    if (input.hazard === 'C-elektrik') return `A sınıfı MEC %${a} × 1.35 = %${pct(a * 1.35)}`;
    const factor = input.actuation === 'manual' ? 1.3 : 1.2;
    return `MEC %${a} × ${factor} = %${pct(a * factor)}${b === undefined ? '' : `; en az heptan MEC %${b}`}`;
  }
  if (input.hazard === 'A-yuksek') return 'yüzey A ile 0.95 × B tasarım değerinin büyüğü';
  const mec = gas.mec[input.hazard];
  return mec === undefined ? null : `MEC %${mec} × 1.3 = %${pct(mec * 1.3)}`;
}

import { co2MaterialList } from '../../data/validate';
import { fuelLabel, fuelOptions, INERTING, OTHER_FUEL } from './fuels';
import type { CalcInput, GasDef } from './types';

type DesignInput = Pick<CalcInput, 'standard' | 'hazard' | 'actuation' | 'co2Material' | 'fuel' | 'energizedAbove480V'>;

/** Seçili standart + tehlike için otomatik tasarım konsantrasyonu. */
export interface DesignValue {
  /** Otomatik değer (%); null → standart değer vermez, manuel C zorunludur. */
  c: number | null;
  /** `c` null ise nedeni ve yapılacak iş. */
  missing?: string;
  /** Yakıta özel değerin kaynağı */
  source?: string;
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
    if (surface === undefined) return null;
    return {
      c: null,
      floorC: surface,
      verified: false,
      missing:
        'A sınıfı derin/köz yangını için standart konsantrasyon vermez; uygulamaya özel test veya üretici verisindeki C değerini girin',
    };
  }
  if (input.hazard === INERTING || (input.hazard === 'B' && input.fuel !== undefined)) return fuelDesign(input, gas);
  if (input.standard === 'NFPA2001' && input.hazard === 'C-elektrik' && input.energizedAbove480V) {
    return {
      c: null,
      floorC: table['C-elektrik'],
      verified: false,
      missing:
        '480 V üstünde enerjili kalan ekipman için tasarım değeri tehlike analizi ve testle belirlenir (NFPA 2001 §7.2.2.4.2); bulunan C değerini girin',
    };
  }
  const manual =
    input.standard === 'NFPA2001' && input.actuation === 'manual'
      ? gas.designCManualActuation?.[input.hazard]
      : undefined;
  const c = manual ?? table[input.hazard];
  if (c === undefined) return null;
  // EN bölümü elimizde olmayan gazlarda değer ISO karşılığından gelir.
  const source = !verified && input.standard === 'EN15004' ? gas.designEdition : undefined;
  return { c, floorC: c, verified, ...(source && { source }) };
}

/** Yakıta bağlı sınıflar: inertleme ve heptan dışındaki B sınıfı. */
function fuelDesign(input: DesignInput, gas: GasDef): DesignValue | null {
  const heptaneC = gas.designC[input.standard]?.['B'];
  if (heptaneC === undefined) return null;
  const none = (missing: string): DesignValue => ({ c: null, floorC: heptaneC, verified: false, missing });
  if (input.fuel === undefined) return none('Yanıcı maddeyi seçin; tasarım konsantrasyonu yakıta göre değişir');
  if (input.fuel === OTHER_FUEL)
    return none('Listede olmayan yakıt için test veya üretici verisindeki C değerini girin');
  const found = fuelOptions(gas, input.standard, input.hazard).find((f) => f.id === input.fuel);
  if (!found) {
    return none(
      `${gas.name} için ${fuelLabel(input.fuel)} tablo değeri yok; başka gaz seçin veya test ya da üretici verisindeki C değerini girin`,
    );
  }
  return { c: found.designC, floorC: found.designC, verified: found.verified, source: found.source };
}

const pct = (x: number) => String(Math.round(x * 100) / 100);

/** Tasarım değerinin nereden geldiğini gösteren tek satır (izlenebilirlik); veri yoksa null. */
export function designTrace(input: DesignInput, gas: GasDef): string | null {
  if (gas.category === 'co2' || input.hazard === DEEP_CLASS_A) return null;
  if (input.hazard === INERTING || (input.hazard === 'B' && input.fuel !== undefined)) {
    const f = fuelOptions(gas, input.standard, input.hazard).find((x) => x.id === input.fuel);
    if (!f) return null;
    const [name, factor] = input.hazard === INERTING ? ['inertleme', 1.1] : ['söndürme', 1.3];
    return `${f.label}: ${name} %${f.tested} × ${factor}, en az heptan tasarım değeri → %${f.designC} (${f.source})`;
  }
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
  const mec = ((input.standard === 'EN15004' ? gas.mecEn : undefined) ?? gas.mec)[input.hazard];
  return mec === undefined ? null : `MEC %${mec} × 1.3 = %${pct(mec * 1.3)}`;
}

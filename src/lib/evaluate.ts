import {
  calculate,
  cylinderCount,
  cylinderOptions,
  selectedCylinder,
  type CalcInput,
  type CalcResult,
  type CylinderOption,
  type GasDef,
  type SafetyLevel,
} from './calc';
import { gasList } from '../data/validate';
import { trText } from './format';
import { formatDecimal } from './parse';

interface EvaluationBase {
  gas: GasDef;
  options: CylinderOption[];
  cylinder: CylinderOption;
  /** Tüp başına gerçek dolum (gazın biriminde). */
  fill: number;
}

export interface OkEvaluation extends EvaluationBase {
  ok: true;
  result: CalcResult;
  /** Gerekli gaz: inert m³, diğerleri kg. */
  needed: number;
  count: number;
  /** Örn. "98,78 kg" */
  amount: string;
}

export type Evaluation = OkEvaluation | (EvaluationBase & { ok: false; error: string });

export function findGas(id: string): GasDef {
  const gas = gasList.find((g) => g.id === id);
  if (!gas) throw new Error(`Bilinmeyen gaz: ${id}`);
  return gas;
}

/** Bir girdinin sonucunu, seçili tüp ve adetle birlikte verir. Form, senaryo ve mahal listesi aynı işlevi kullanır. */
export function evaluate(input: CalcInput): Evaluation {
  const gas = findGas(input.gasId);
  const { option: cylinder, fill } = selectedCylinder(input, gas);
  const base = { gas, options: cylinderOptions(gas), cylinder, fill };
  try {
    if (fill > cylinder.capacity) {
      throw new Error(
        `Tüp başına dolum, ${cylinder.label} kapasitesini (${formatDecimal(cylinder.capacity)} kg) aşamaz`,
      );
    }
    const raw = calculate(input, gas, fill);
    const result: CalcResult = {
      ...raw,
      formula: trText(raw.formula),
      safety: { ...raw.safety, messages: raw.safety.messages.map(trText) },
    };
    const needed = (gas.category === 'inert' ? raw.agentM3 : raw.agentKg) ?? 0;
    const unit = gas.category === 'inert' ? 'm³' : 'kg';
    return {
      ...base,
      ok: true,
      result,
      needed,
      count: cylinderCount(needed, fill),
      amount: `${formatDecimal(needed)} ${unit}`,
    };
  } catch (e) {
    return { ...base, ok: false, error: trText((e as Error).message) };
  }
}

/** Yalnız insan güvenliği sonucudur; sistemin uygun olduğu anlamına gelmez. */
export const VERDICT: Record<SafetyLevel, { icon: string; short: string; text: string }> = {
  ok: { icon: '✓', short: 'Sınırların içinde', text: 'İnsan güvenliği: gaz sınırların içinde' },
  uyari: { icon: '!', short: 'Önlem gerekli', text: 'İnsan güvenliği: önlem gerekli' },
  risk: { icon: '✕', short: 'Kullanılamaz', text: 'İnsan güvenliği: mahalde insan varken kullanılamaz' },
};

export function verdict(result: CalcResult) {
  const v = VERDICT[result.safety.level];
  if (!result.belowMinimumC) return v;
  return { icon: '!', short: 'C tablo altında', text: 'Tasarım konsantrasyonu tablo değerinin altında' };
}

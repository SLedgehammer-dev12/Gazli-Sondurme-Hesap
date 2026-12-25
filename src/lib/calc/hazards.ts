import { hazardList } from '../../data/validate';
import { fuelLabel, INERTING } from './fuels';
import type { CalcInput, HazardDef, StandardId } from './types';

/** Bir standardın tehlike sınıflarını listeler (standart → tehlike filtrelemesi). */
export function hazardsForStandard(std: StandardId): HazardDef[] {
  return hazardList.filter((h) => h.standard === std);
}

/** Tehlike kimliğini o standarttaki görünen etikete çevirir. */
export function hazardLabel(std: StandardId, id: string): string {
  return hazardList.find((h) => h.standard === std && h.id === id)?.label ?? id;
}

/** Tehlike sınıfı; yakıta bağlı sınıflarda yakıtla birlikte. */
export function hazardText(input: Pick<CalcInput, 'standard' | 'hazard' | 'fuel'>): string {
  const label = hazardLabel(input.standard, input.hazard);
  return input.fuel !== undefined && (input.hazard === 'B' || input.hazard === INERTING)
    ? `${label} (${fuelLabel(input.fuel)})`
    : label;
}

/** İlgili standardın tehlike tanımını verir. */
export function hazardDef(std: StandardId, id: string): HazardDef | undefined {
  return hazardList.find((h) => h.standard === std && h.id === id);
}

/** Tehlike sınıfının MEC güvenlik faktörü (A:1.2, B:1.3 …). */
export function safetyFactorFor(std: StandardId, hazard: string): number | null {
  return hazardDef(std, hazard)?.safetyFactor ?? null;
}

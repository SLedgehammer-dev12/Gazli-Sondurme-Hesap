import { cylinderData as raw } from '../../data/validate';
import { round2 } from './corrections';
import type { CalcInput, GasDef } from './types';

export interface CylinderOption {
  id: string;
  label: string;
  /** Gaz başına gerçek kapasite: halokarbon kg, inert m³ */
  capacity: number;
  unit: 'kg' | 'm³';
}

/** Yoğunluk verisi yoksa kullanılan temsili değer (kg/L). */
export const DEFAULT_FILL_DENSITY = 1.0;

/**
 * Gaz kategorisine göre tüp seçeneklerini üretir.
 * Halokarbon: kapasite = dolum yoğunluğu (gaza bağlı) × tüp hacmi.
 * İnert: kapasite katalogdaki m³ değeri (basınca bağlı).
 */
export function cylinderOptions(gas: GasDef): CylinderOption[] {
  if (gas.category === 'halocarbon') {
    const fill = gas.fillDensityKgPerL ?? DEFAULT_FILL_DENSITY;
    return raw.halocarbon.map((c) => ({
      id: c.id,
      label: c.label,
      capacity: round2((c.volumeL ?? 0) * fill),
      unit: 'kg' as const,
    }));
  }
  if (gas.category === 'co2') {
    return raw.co2.map((c) => ({
      id: c.id,
      label: c.label,
      capacity: c.capacityKg ?? 0,
      unit: 'kg' as const,
    }));
  }
  return raw.inert.map((c) => ({
    id: c.id,
    label: c.label,
    capacity: c.capacityM3 ?? 0,
    unit: 'm³' as const,
  }));
}

/** Girdideki tüp tipi ve gerçek dolumu. Tüp başka kategoriye aitse kategorinin ilk tipi kullanılır. */
export function selectedCylinder(input: CalcInput, gas: GasDef): { option: CylinderOption; fill: number } {
  const options = cylinderOptions(gas);
  const option = options.find((c) => c.id === input.cylinderId) ?? options[0];
  return { option, fill: gas.category === 'halocarbon' ? (input.fillKg ?? option.capacity) : option.capacity };
}

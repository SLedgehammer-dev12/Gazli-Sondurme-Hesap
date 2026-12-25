import { fuelData } from '../../data/validate';
import type { GasDef, StandardId } from './types';

/** Yanıcı gaz ve patlama riski sınıfı (NFPA 2001 §7.2.3, ISO 14520-1 §7.6.2, EN 15004-1 §7.5.2). */
export const INERTING = 'B-inert';
/** "Yakıt listede yok" seçimi: C elle girilir. */
export const OTHER_FUEL = 'diger';
/** İnertleme konsantrasyonuna uygulanan güvenlik faktörü (üç standartta da aynı). */
export const INERTING_FACTOR = 1.1;

export interface FuelValue {
  id: string;
  label: string;
  /** Söndürme veya inertleme konsantrasyonu (%) */
  tested: number;
  /** Asgari tasarım konsantrasyonu (%); heptan tasarım değerinin altına inmez */
  designC: number;
  source: string;
  /** Değer, seçili standardın kendi tablosundan mı? */
  verified: boolean;
}

/**
 * EN 15004-7 ve -9 (2017), ISO'nun bu tablolarını "doğrulayacak veri yok" gerekçesiyle çıkardı;
 * EN seçiliyken ISO değeri de önerilmez.
 */
const REMOVED_IN_EN: Record<string, string> = { 'IG-01': INERTING, 'IG-55': 'B' };

/** Ondalık bir basamağa yukarı yuvarlar (tasarım değeri aşağı yuvarlanmaz). */
const ceil1 = (x: number) => Math.ceil(x * 10 - 1e-9) / 10;

/** B veya inertleme sınıfında, tablo değeri bulunan yakıtlar. */
export function fuelOptions(gas: GasDef, standard: StandardId, hazard: string): FuelValue[] {
  const heptaneC = gas.designC[standard]?.['B'];
  if (heptaneC === undefined) return [];
  const make = (id: string, tested: number, design: number, source: string, verified: boolean): FuelValue => ({
    id,
    label: fuelData.labels[id] ?? id,
    tested,
    designC: Math.max(design, heptaneC),
    source,
    verified,
  });
  let list: FuelValue[] = [];
  if (hazard === INERTING && standard === 'NFPA2001') {
    list = Object.entries(fuelData.inertingNfpa[gas.id] ?? {}).map(([id, c]) =>
      make(id, c, ceil1(c * INERTING_FACTOR), 'NFPA 2001:2025 Tablo A.7.2.3.1', true),
    );
  } else if (standard === 'EN15004' && REMOVED_IN_EN[gas.id] === hazard) {
    list = [];
  } else if (hazard === INERTING || hazard === 'B') {
    const table = (hazard === 'B' ? fuelData.flame : fuelData.inertingIso)[gas.id];
    // NFPA ve EN metinlerinde bu yakıt tabloları yok; ISO değeri doğrulanmadı işaretiyle kullanılır.
    list = Object.entries(table?.values ?? {}).map(([id, [c, design]]) =>
      make(id, c, design, table.source, standard === 'ISO14520'),
    );
  }
  return list.sort((a, b) => a.label.localeCompare(b.label, 'tr'));
}

export function fuelLabel(id: string): string {
  return id === OTHER_FUEL ? 'listede olmayan yakıt' : (fuelData.labels[id] ?? id);
}

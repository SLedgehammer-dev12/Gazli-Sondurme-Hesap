/**
 * Veri şeması doğrulaması (bağımlılıksız).
 * JSON verileri tiplere körlemesine cast edilmek yerine burada çalışma zamanında
 * doğrulanır; bozuk veri sessizce yanlış hesap üretmek yerine açık hata verir.
 */
import type { GasDef, HazardDef, NozzleDef, StandardId } from '../lib/calc/types';
import gasesJson from './gases.json';
import hazardsJson from './hazards.json';
import cylindersJson from './cylinders.json';
import co2MaterialsJson from './co2Materials.json';
import fuelsJson from './fuels.json';
import nozzlesJson from './nozzles.json';

function fail(where: string, msg: string): never {
  throw new Error(`Veri doğrulama hatası (${where}): ${msg}`);
}

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const str = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
const CATEGORIES = ['halocarbon', 'inert', 'co2'];
const STANDARDS: StandardId[] = ['NFPA2001', 'EN15004', 'ISO14520', 'NFPA12', 'ISO6183'];

export function validateGas(raw: unknown, i: number): GasDef {
  const where = `gases[${i}]`;
  if (typeof raw !== 'object' || raw === null) fail(where, 'nesne değil');
  const g = raw as Record<string, unknown>;
  if (!str(g['id'])) fail(where, 'id eksik');
  if (!str(g['name'])) fail(`${where}.name`, 'eksik');
  if (!str(g['formula'])) fail(`${where}.formula`, 'eksik');
  if (!num(g['molarMass']) || g['molarMass'] <= 0) fail(`${where}.molarMass`, 'pozitif sayı olmalı');
  if (typeof g['category'] !== 'string' || !CATEGORIES.includes(g['category'])) {
    fail(`${where}.category`, `geçersiz kategori: ${String(g['category'])}`);
  }
  if (!Array.isArray(g['standards']) || g['standards'].some((s) => !STANDARDS.includes(s as StandardId))) {
    fail(`${where}.standards`, 'geçersiz standart listesi');
  }
  const designC = g['designC'];
  if (typeof designC !== 'object' || designC === null) fail(`${where}.designC`, 'nesne değil');
  for (const [std, hazards] of Object.entries(designC as Record<string, unknown>)) {
    if (!STANDARDS.includes(std as StandardId)) fail(`${where}.designC`, `bilinmeyen standart ${std}`);
    if (typeof hazards !== 'object' || hazards === null) fail(`${where}.designC.${std}`, 'nesne değil');
    for (const [h, c] of Object.entries(hazards as Record<string, unknown>)) {
      if (!num(c) || c <= 0 || c >= 100) fail(`${where}.designC.${std}.${h}`, `geçersiz konsantrasyon ${String(c)}`);
    }
  }
  const mec = g['mec'];
  if (typeof mec !== 'object' || mec === null) fail(`${where}.mec`, 'nesne değil');
  for (const [h, c] of Object.entries(mec as Record<string, unknown>)) {
    if (!num(c) || c <= 0 || c >= 100) fail(`${where}.mec.${h}`, `geçersiz konsantrasyon ${String(c)}`);
  }
  if (!num(g['gwp']) || g['gwp'] < 0) fail(`${where}.gwp`, 'sıfır veya pozitif sayı olmalı');
  if (g['category'] === 'halocarbon') {
    const hc = g['halocarbon'] as Record<string, unknown> | undefined;
    if (!hc || !num(hc['k1']) || !num(hc['k2']) || !num(hc['noael']) || !num(hc['loael'])) {
      fail(`${where}.halocarbon`, 'k1/k2/noael/loael eksik');
    }
  }
  if (g['category'] === 'inert') {
    const iv = g['inertVolume'] as Record<string, unknown> | undefined;
    if (!iv || !num(iv['k1']) || !num(iv['k2'])) fail(`${where}.inertVolume`, 'k1/k2 eksik');
  }
  return raw as GasDef;
}

export function validateHazard(raw: unknown, i: number): HazardDef {
  const where = `hazards[${i}]`;
  if (typeof raw !== 'object' || raw === null) fail(where, 'nesne değil');
  const h = raw as Record<string, unknown>;
  if (!str(h['id'])) fail(where, 'id eksik');
  if (!STANDARDS.includes(h['standard'] as StandardId)) fail(`${where}.standard`, 'geçersiz');
  if (!num(h['safetyFactor']) || h['safetyFactor'] <= 0) fail(`${where}.safetyFactor`, 'pozitif olmalı');
  return raw as HazardDef;
}

export const gasList: GasDef[] = (gasesJson as unknown[]).map(validateGas);
export const hazardList: HazardDef[] = (hazardsJson as unknown[]).map(validateHazard);

export const co2MaterialList: { id: string; label: string; designC: number }[] = co2MaterialsJson.materials;
for (const m of co2MaterialList) {
  if (!str(m.id) || !num(m.designC) || m.designC < 34 || m.designC >= 100) {
    fail(`co2Materials.${m.id}`, 'tasarım konsantrasyonu %34–100 aralığında olmalı');
  }
}

export const cylinderData = cylindersJson as {
  halocarbon: { id: string; label: string; volumeL?: number; capacityM3?: number; capacityKg?: number }[];
  inert: { id: string; label: string; volumeL?: number; capacityM3?: number; capacityKg?: number }[];
  co2: { id: string; label: string; volumeL?: number; capacityM3?: number; capacityKg?: number }[];
};

export const nozzleData = nozzlesJson as { defaultModel: string; models: NozzleDef[] };

/** [söndürme veya inertleme %, asgari tasarım %] */
type FuelValues = Record<string, [number, number]>;
interface FuelTable {
  source: string;
  values: FuelValues;
}
export const fuelData = fuelsJson as unknown as {
  labels: Record<string, string>;
  flame: Record<string, FuelTable>;
  inertingIso: Record<string, FuelTable>;
  inertingNfpa: Record<string, Record<string, number>>;
};
for (const [gasId, t] of [...Object.entries(fuelData.flame), ...Object.entries(fuelData.inertingIso)]) {
  for (const [fuel, [c, design]] of Object.entries(t.values)) {
    if (!fuelData.labels[fuel]) fail(`fuels.${gasId}`, `yakıt adı eksik: ${fuel}`);
    if (!(c > 0 && design > c && design < 100))
      fail(`fuels.${gasId}.${fuel}`, 'tasarım değeri söndürme değerinden büyük olmalı');
  }
}

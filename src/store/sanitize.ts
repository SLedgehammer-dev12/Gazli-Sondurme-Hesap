import {
  gasesForStandard,
  hazardsForStandard,
  OTHER_FUEL,
  type CalcInput,
  type Notch,
  type StandardId,
  type VoidSpace,
} from '../lib/calc';
import { co2MaterialList, fuelData, gasList } from '../data/validate';

/** Hesabı yapılabilen standartlar. ISO 6183 kendi yöntemi eklenene kadar listede değildir. */
export const ACTIVE_STANDARDS: readonly StandardId[] = ['NFPA2001', 'EN15004', 'ISO14520', 'NFPA12'];

/** Standart değişince kapsam dışı kalan gaz/tehlikeyi o standardın ilk geçerli değerine çeker. */
export function selectionForStandard(standard: StandardId, gasId: string) {
  const covered = gasesForStandard(gasList, standard);
  return {
    standard,
    gasId: covered.some((g) => g.id === gasId) ? gasId : covered[0].id,
    hazard: hazardsForStandard(standard)[0].id,
  };
}

const NUMERIC_KEYS = [
  'L',
  'W',
  'H',
  'deductM3',
  'altitudeM',
  'tempC',
  'wallT',
  'holdTimeMin',
  'openingAreaM2',
  'openingHeightM',
  'ventAirflowM3Min',
] as const;

/**
 * Kayıtlı (eski sürümden kalmış olabilecek) girdiyi güncel veriyle uyumlu hale getirir.
 * Yapılan her değişiklik `warnings` ile bildirilir; sessiz ikame yapılmaz.
 */
export function sanitizeInput(raw: Partial<CalcInput>, defaults: CalcInput): { input: CalcInput; warnings: string[] } {
  const input: CalcInput = { ...defaults, ...raw };
  const warnings: string[] = [];

  // Dosyadan gelen kayıtta tür hataları olabilir.
  if (typeof input.occupied !== 'boolean') {
    input.occupied = true;
    warnings.push('Kayıtta mahalde insan bulunup bulunmadığı okunamadı; insan bulunduğu varsayıldı.');
  }
  for (const [key, name] of [
    ['floorVoid', 'yükseltilmiş döşeme'],
    ['ceilingVoid', 'asma tavan'],
  ] as const) {
    const v = input[key] as Partial<VoidSpace> | null | undefined;
    if (v === undefined) continue;
    if (v === null || !Number.isFinite(v.heightM) || typeof v.protected !== 'boolean') {
      delete input[key];
      warnings.push(`Kayıtlı ${name} bilgisi okunamadı; boşluk kaldırıldı.`);
    }
  }
  const notch = input.notch as Partial<Notch> | null | undefined;
  if (notch !== undefined && (notch === null || !Number.isFinite(notch.l) || !Number.isFinite(notch.w))) {
    delete input.notch;
    warnings.push('Kayıtlı eksik köşe ölçüsü okunamadı; mahal dikdörtgen sayıldı.');
  }
  for (const [key, name] of [
    ['customC', 'tasarım konsantrasyonu'],
    ['fillKg', 'tüp dolumu'],
    ['leakAreaCm2', 'kaçak alanı'],
    ['leakExponent', 'kaçak akış üssü'],
    ['protectedHeightM', 'korunan yükseklik'],
    ['enclosurePa', 'mahal basınç dayanımı'],
    ['peakFlowPct', 'en yüksek debi'],
  ] as const) {
    if (input[key] != null && !Number.isFinite(input[key])) {
      input[key] = undefined;
      warnings.push(`Kayıtlı ${name} okunamadı; varsayılan değer kullanıldı.`);
    }
  }
  for (const key of [
    'fillKg',
    'leakAreaCm2',
    'leakExponent',
    'protectedHeightM',
    'enclosurePa',
    'peakFlowPct',
  ] as const) {
    if (input[key] === null) input[key] = undefined;
  }
  if (input.fuel !== undefined && typeof input.fuel !== 'string') input.fuel = undefined;
  if (typeof input.energizedAbove480V !== 'boolean') input.energizedAbove480V = undefined;
  if (!['evet', 'hayir'].includes(input.airMixing as string)) input.airMixing = undefined;
  if (!['iyi', 'orta', 'zayif'].includes(input.sealing as string)) input.sealing = defaults.sealing;

  for (const key of NUMERIC_KEYS) {
    if (!Number.isFinite(input[key])) {
      input[key] = defaults[key] as number;
      warnings.push(`Kayıtlı "${key}" değeri geçersizdi; varsayılan ${String(defaults[key])} kullanıldı.`);
    }
  }

  // Eski kayıtlarda en yüksek sıcaklık alanı yoktur; güvenlik kontrolü bu değere bağlıdır.
  if (raw.tempC !== undefined && !Number.isFinite(raw.maxTempC)) {
    input.maxTempC = Math.max(input.tempC, defaults.maxTempC ?? input.tempC);
    warnings.push(
      `Kayıtta mahalin en yüksek sıcaklığı yoktu; ${input.maxTempC} °C varsayıldı. İnsan güvenliği kontrolü için doğrulayın.`,
    );
  }

  const before = { standard: input.standard, gasId: input.gasId, hazard: input.hazard };
  if ((input.standard as string) === 'ISO6183') {
    input.standard = 'NFPA12';
    warnings.push('ISO 6183 seçeneği kaldırıldı (NFPA 12 hesabını kullanıyordu); kayıt NFPA 12 olarak açıldı.');
  } else if (!ACTIVE_STANDARDS.includes(input.standard)) {
    input.standard = defaults.standard;
    warnings.push(`Kayıtlı standart "${String(before.standard)}" tanınmadı; ${input.standard} seçildi.`);
  }
  const fallback = selectionForStandard(input.standard, input.gasId);
  if (fallback.gasId !== input.gasId) {
    input.gasId = fallback.gasId;
    warnings.push(`Kayıtlı gaz "${before.gasId}" ${input.standard} kapsamında yok; ${input.gasId} seçildi.`);
  }
  if (!hazardsForStandard(input.standard).some((h) => h.id === input.hazard)) {
    input.hazard = fallback.hazard;
    warnings.push(
      `Kayıtlı tehlike sınıfı "${before.hazard}" ${input.standard} kapsamında yok; ${input.hazard} seçildi.`,
    );
  }
  if (input.fuel !== undefined && input.fuel !== OTHER_FUEL && !(input.fuel in fuelData.labels)) {
    warnings.push(`Kayıtlı yakıt "${input.fuel}" tanınmadı; listeden yeniden seçin.`);
    input.fuel = OTHER_FUEL;
  }
  if (input.customC != null && before.gasId !== input.gasId) input.customC = undefined;
  if (input.customC === null) input.customC = undefined;
  if (input.co2Material !== undefined && !co2MaterialList.some((m) => m.id === input.co2Material)) {
    warnings.push(`Kayıtlı CO₂ malzemesi "${input.co2Material}" tanınmadı; genel %34 değeri seçildi.`);
    input.co2Material = undefined;
  }
  return { input, warnings };
}

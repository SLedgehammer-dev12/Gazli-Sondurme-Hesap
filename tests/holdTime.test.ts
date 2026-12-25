/** Tutma süresi (ISO 14520-1:2023 Ek E), CO₂ tahliyesi, sızıntı kontrolü ve Excel tablosu. */
import { describe, expect, it } from 'vitest';
import { calculate, climateImpact, interfaceHoldTimeS, mixedHoldTimeS, type CalcInput } from '../src/lib/calc';
import { gasList } from '../src/data/validate';
import { projectCsv } from '../src/lib/csv';

const gas = (id: string) => gasList.find((g) => g.id === id)!;
const input = (o: Partial<CalcInput> = {}): CalcInput => ({
  L: 10,
  W: 6,
  H: 3,
  deductM3: 0,
  altitudeM: 0,
  tempC: 20,
  occupied: true,
  gasId: 'FK-5-1-12',
  standard: 'ISO14520',
  hazard: 'A-yuksek',
  protectedHeightM: 2,
  holdTimeMin: 10,
  ...o,
});
const run = (o: Partial<CalcInput> = {}) => calculate(input(o), gas(o.gasId ?? 'FK-5-1-12')).holdTime;

/**
 * Bağımsız kontrol: alt ve üst kaçaktan geçen debi, sütun basıncından doğrudan bulunur
 * (iki eşit açıklık, dış basınç farkı yok) ve zamanda adım adım ilerletilir.
 */
function simulate(mode: 'arayuz' | 'karisim', p: Parameters<typeof mixedHoldTimeS>[0], rhoE: number, endM = 0) {
  const g = 9.81;
  const air = 1.205;
  const half = (0.61 * p.leakAreaM2) / 2;
  const density = (c: number) => (rhoE * c + air * (100 - c)) / 100;
  let c = p.startC;
  let height = p.heightM;
  let t = 0;
  const dt = 0.5;
  while (mode === 'arayuz' ? height > endM : c > p.minC) {
    const rho = density(c);
    const column = g * height * (rho - air);
    const q = half * Math.sqrt((2 * column) / (rho + air)); // n = 0.5
    if (mode === 'arayuz') height -= (q * dt * p.heightM) / p.volumeM3;
    else c -= (c * q * dt) / p.volumeM3;
    t += dt;
  }
  return t;
}

describe('Ek E denklemleri', () => {
  const base = { volumeM3: 180, heightM: 3, protectedM: 2, leakAreaM2: 0.02, exponent: 0.5 };

  it.each([
    [13.9, 5.6, 4.76],
    [1.418, 45.7, 38.85],
  ])('karışan mahal, sayısal benzetimle aynı (ρ = %d)', (rhoE, startC, minC) => {
    const p = { ...base, startC, minC };
    expect(mixedHoldTimeS(p, rhoE) / simulate('karisim', p, rhoE)).toBeCloseTo(1, 1);
  });

  it('inen arayüz, sayısal benzetimle aynı', () => {
    // c_min < 0.5·c_i: eşdeğer arayüz doğrudan korunan yüksekliktedir
    const p = { ...base, startC: 5.6, minC: 2 };
    expect(interfaceHoldTimeS(p, 13.9, 0.52, 0.45) / simulate('arayuz', p, 13.9, 2)).toBeCloseTo(1, 1);
  });

  it('(E.7) ile (E.8) birleşim noktasında süreklidir', () => {
    const at = (protectedM: number) =>
      interfaceHoldTimeS({ ...base, protectedM, startC: 5.6, minC: 4.76 }, 13.9, 0.52, 0.45);
    const joint = 3 - 0.45 * 0.85;
    expect(at(joint - 1e-6) / at(joint + 1e-6)).toBeCloseTo(1, 4);
  });

  it('n = 1 sınırı süreklidir', () => {
    const at = (exponent: number) =>
      interfaceHoldTimeS({ ...base, exponent, startC: 5.6, minC: 4.76 }, 13.9, 0.52, 0.45);
    expect(at(0.9999) / at(1)).toBeCloseTo(1, 2);
  });
});

describe('tutma süresi sonucu', () => {
  it('korunan yükseklik girilmeden ve CO₂ için hesaplanmaz', () => {
    expect(run({ protectedHeightM: undefined })).toBeUndefined();
    expect(run({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface' })).toBeUndefined();
  });

  it('izin verilen kaçakta hedef süre sağlanır', () => {
    const limit = run()!;
    expect(limit.minutes).toBeNull();
    expect(run({ leakAreaCm2: limit.maxLeakAreaCm2 })!.minutes).toBeGreaterThanOrEqual(10);
    expect(run({ leakAreaCm2: limit.maxLeakAreaCm2 * 1.05 })!.minutes).toBeLessThan(10);
  });

  it('yüksek ekipman ve büyük kaçak süreyi kısaltır', () => {
    const t = (o: Partial<CalcInput>) => run({ leakAreaCm2: 200, airMixing: 'hayir', ...o })!.minutes!;
    expect(t({ protectedHeightM: 2.7 })).toBeLessThan(t({ protectedHeightM: 2 }));
    expect(t({ leakAreaCm2: 400 })).toBeCloseTo(t({}) / 2, 0);
    expect(t({ protectedHeightM: 3 })).toBe(0);
  });

  it('karışma bilinmiyorsa kısa süre alınır; IG-100 yalnız karışan modeldedir', () => {
    const t = (airMixing: CalcInput['airMixing']) => run({ leakAreaCm2: 200, airMixing })!.minutes!;
    expect(t(undefined)).toBe(Math.min(t('evet'), t('hayir')));
    expect(run({ gasId: 'IG-100', airMixing: 'hayir' })!.model).toBe('karisim');
  });

  it('söndürmede %85, inertlemede inertleme konsantrasyonu korunur', () => {
    expect(run()!.minC).toBeCloseTo(5.6 * 0.85, 2);
    expect(run({ hazard: 'B-inert', fuel: 'metan' })!.minC).toBeCloseTo(9.7 / 1.1, 2);
  });

  it('geçersiz girişte açık hata verir', () => {
    expect(() => run({ protectedHeightM: 4 })).toThrow(/Korunan yükseklik/);
    expect(() => run({ leakAreaCm2: 0 })).toThrow(/kaçak alanı/);
    expect(() => run({ leakExponent: 2 })).toThrow(/akış üssü/);
  });
});

describe('CO₂ tahliye alanı (NFPA 12 §5.6.2.2)', () => {
  const co2 = (o: Partial<CalcInput>) =>
    calculate(input({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface', ...o }), gas('CO2'));

  it('X = 239·Q/√P', () => {
    const r = co2({ enclosurePa: 1000 });
    expect(r.ventByStandard).toBe(true);
    expect(r.ventAreaM2).toBeCloseTo((239 * r.agentKg!) / 1e6, 2); // 1 dk boşalma, 1 kPa
  });

  it('basınç girilmezse şematik kalır', () => {
    expect(co2({}).ventByStandard).toBeUndefined();
    expect(() => co2({ enclosurePa: 0 })).toThrow(/basınç/);
  });
});

describe('sızıntı kontrol aralığı', () => {
  it.each([
    ['HFC-227ea', 1, null],
    ['HFC-227ea', 10, 12],
    ['HFC-227ea', 100, 6],
    ['HFC-227ea', 200, 3],
    ['HFC-23', 45, 3],
    ['FK-5-1-12', 1000, null],
    ['HCFC-Blend-A', 1000, null],
  ])('%s %d kg → %s ay', (id, kg, months) => {
    expect(climateImpact(gas(id), kg).leakCheck?.months ?? null).toBe(months);
  });
});

describe('Excel tablosu', () => {
  const lines = (name: string, o: Partial<CalcInput> = {}) =>
    projectCsv([{ id: 1, name, input: input(o) }])
      .trim()
      .split('\r\n');

  it('Türkçe Excel biçimi: UTF-8 imi, noktalı virgül, ondalık virgül', () => {
    const [head, row] = lines('Pano odası');
    expect(projectCsv([]).charCodeAt(0)).toBe(0xfeff);
    expect(row.split(';')).toHaveLength(head.split(';').length);
    expect(row).toMatch(/^Pano odası;ISO14520;A – Yüksek risk;.*;5,6;/);
  });

  it('formül gibi başlayan ve ayırıcı içeren ad güvenli yazılır', () => {
    expect(lines('=1+1')[1]).toMatch(/^'=1\+1;/);
    expect(lines('A;"B"')[1]).toMatch(/^"A;""B""";/);
  });

  it('hesaplanamayan mahal hatasıyla listelenir', () => {
    expect(lines('X', { hazard: 'B-inert' })[1]).toMatch(/Hesap hatası: Yanıcı maddeyi seçin/);
  });
});

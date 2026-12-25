/**
 * Bağımsız referans testleri. Değerler standart PDF'lerinden ELLE girilmiştir; gases.json'dan
 * OKUNMAZ. Veri veya motor yanlışlıkla değişirse bu dosya kırılmalıdır.
 * Bir değeri değiştirmeden önce ilgili standart sayfasını kontrol edin.
 */
import { describe, expect, it } from 'vitest';
import { calculate, inertLimitsAtAltitude, permittedExposure, type CalcInput, type StandardId } from '../src/lib/calc';
import { co2MaterialList, gasList } from '../src/data/validate';

const gas = (id: string) => gasList.find((g) => g.id === id)!;
/** 100 m³ mahal. */
const run = (o: Partial<CalcInput> & Pick<CalcInput, 'gasId' | 'standard' | 'hazard'>) =>
  calculate({ L: 10, W: 5, H: 2, deductM3: 0, altitudeM: 0, tempC: 20, occupied: false, ...o }, gas(o.gasId));

describe('NFPA 2001:2025 tasarım konsantrasyonları', () => {
  // [gaz, A otomatik, A yalnız elle, B, C]
  // A/C: Tablo A.7.2.2.3(b). B: 1.3 × heptan MEC (Tablo A.7.2.2.2.1), 0.1'e yukarı yuvarlı.
  // IG-541 A: tabloda 34.2, fakat §7.2.2.1.2(2) heptan MEC alt sınırı 34.4 belirler.
  it.each([
    ['FK-5-1-12', 4.5, 4.5, 5.9, 4.5],
    ['HFC-125', 8.7, 8.8, 11.4, 9.0],
    ['HFC-227ea', 6.7, 6.8, 8.7, 7.0],
    ['HFC-23', 18.0, 19.5, 16.8, 20.3],
    ['IG-541', 34.4, 37.1, 44.8, 38.5],
    ['IG-55', 37.9, 41.1, 47.1, 42.7],
    ['IG-100', 37.2, 40.3, 42.4, 41.9],
  ])('%s', (gasId, auto, manual, b, c) => {
    const nfpa = { gasId, standard: 'NFPA2001' as const };
    expect(run({ ...nfpa, hazard: 'A-yuzey' }).designC).toBe(auto);
    expect(run({ ...nfpa, hazard: 'A-yuzey', actuation: 'manual' }).designC).toBe(manual);
    expect(run({ ...nfpa, hazard: 'B' }).designC).toBe(b);
    expect(run({ ...nfpa, hazard: 'C-elektrik' }).designC).toBe(c);
    expect(run({ ...nfpa, hazard: 'C-elektrik' }).designVerified).toBe(true);
  });

  it('IG-01 B sınıfı 1.3 × 43.2; tabloda olmayan A/C değerleri doğrulanmamış işaretlenir', () => {
    expect(run({ gasId: 'IG-01', standard: 'NFPA2001', hazard: 'B' }).designC).toBe(56.2);
    const a = run({ gasId: 'IG-01', standard: 'NFPA2001', hazard: 'A-yuzey' });
    expect(a.designC).toBeGreaterThanOrEqual(43.2);
    expect(a.designVerified).toBe(false);
  });
});

describe('NFPA 2001 ek tablolarında değeri olmayan gazlar', () => {
  // ISO 14520-6 Tablo 5 (yüksek risk A 12.4, B 13.0); NFPA için üretici/listeleme verisi gerekir.
  it('HCFC Blend A ISO değerini kullanır ve doğrulanmamış işaretlenir', () => {
    const blend = { gasId: 'HCFC-Blend-A', standard: 'NFPA2001' as const };
    const results = ['A-yuzey', 'B', 'C-elektrik'].map((hazard) => run({ ...blend, hazard }));
    expect(results.map((r) => r.designC)).toEqual([12.4, 13.0, 12.4]);
    expect(results.some((r) => r.designVerified)).toBe(false);
  });
});

describe('EN 15004 / ISO 14520 tasarım konsantrasyonları (Tablo 4)', () => {
  // [gaz, yüzey A, B, yüksek risk A]
  const rows: [string, number, number, number][] = [
    ['FK-5-1-12', 5.3, 5.9, 5.6],
    ['HFC-227ea', 7.9, 9.0, 8.5],
    ['HFC-125', 11.2, 12.1, 11.5],
    ['HFC-23', 16.3, 16.4, 16.3],
    ['Halocarbon-Blend-55', 7.8, 7.8, 7.8],
    ['IG-01', 41.9, 50.8, 48.3],
    ['IG-100', 40.3, 43.7, 41.5],
    ['IG-55', 40.3, 47.5, 45.1],
    ['IG-541', 39.9, 48.1, 45.7],
  ];
  // EN 15004-7, -8, -9:2017 Tablo 4 heptan ve yüksek risk satırlarında ISO'dan ayrılır.
  const enRows: typeof rows = [
    ...rows.filter(([id]) => !['IG-01', 'IG-100', 'IG-55'].includes(id)),
    ['IG-01', 41.9, 51.7, 49.2],
    ['IG-100', 40.3, 47.6, 45.2],
    ['IG-55', 40.3, 47.6, 45.2],
  ];
  for (const [standard, table] of [
    ['EN15004', enRows],
    ['ISO14520', rows],
  ] as [StandardId, typeof rows][]) {
    it.each(table)(`${standard} · %s`, (gasId, a, b, high) => {
      expect(run({ gasId, standard, hazard: 'A-yuzey' }).designC).toBe(a);
      expect(run({ gasId, standard, hazard: 'B' }).designC).toBe(b);
      expect(run({ gasId, standard, hazard: 'A-yuksek' }).designC).toBe(high);
    });
  }
});

describe('ajan fiziksel ve güvenlik sabitleri', () => {
  it.each([
    ['FK-5-1-12', 0.0664, 0.000274, 10, 10],
    ['HFC-227ea', 0.1269, 0.000513, 9, 10.5],
    ['HFC-125', 0.1825, 0.0007, 7.5, 10],
    ['HFC-23', 0.3164, 0.0012, 30, 30],
    ['HCFC-Blend-A', 0.2413, 0.00088, 10, 10],
    ['Halocarbon-Blend-55', 0.1167, 0.000445, 8.7, 8.7],
  ])('%s k1/k2/NOAEL/LOAEL', (id, k1, k2, noael, loael) => {
    expect(gas(id).halocarbon).toEqual({ k1, k2, noael, loael });
  });
  it.each([
    ['IG-01', 0.56119, 0.0020545],
    ['IG-100', 0.79968, 0.00293],
    ['IG-55', 0.6598, 0.002416],
    ['IG-541', 0.65799, 0.00239],
  ])('%s k1/k2', (id, k1, k2) => {
    expect(gas(id).inertVolume).toEqual({ k1, k2 });
  });
});

describe('temiz gaz miktarı ve irtifa', () => {
  it('HFC-227ea, 100 m³, %7.9: 20 °C → 62.54 kg; −20 °C → 73.53 kg', () => {
    const o = { gasId: 'HFC-227ea', standard: 'ISO14520' as const, hazard: 'A-yuzey' };
    // 100/0.13716 × 7.9/92.1 ; 100/0.11664 × 7.9/92.1
    expect(run(o).agentKg).toBeCloseTo(62.54, 1);
    expect(run({ ...o, tempC: -20 }).agentKg).toBeCloseTo(73.54, 1);
  });
  it('inert miktarı 2000 m’de Tablo 6 katsayısı (0.785) kadar azalır', () => {
    const o = { gasId: 'IG-55', standard: 'ISO14520' as const, hazard: 'A-yuzey' };
    expect(run({ ...o, altitudeM: 2000 }).agentKg! / run(o).agentKg!).toBeCloseTo(0.785, 2);
  });
  it('inert NOAEL/LOAEL – ISO 14520-1 Tablo 3', () => {
    expect(inertLimitsAtAltitude(1000)).toEqual({ noael: 35.9, loael: 46.0 });
    const r = run({ gasId: 'IG-55', standard: 'ISO14520', hazard: 'A-yuzey', altitudeM: 1000 });
    expect(r.safety.level).toBe('uyari'); // %40.3 > %35.9
  });
});

describe('CO₂ yüzey yangını – NFPA 12 Tablo 5.3.3(b)', () => {
  const surface = (V: number, o: Partial<CalcInput> = {}) =>
    run({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface', L: V, W: 1, H: 1, ...o }).agentKg!;

  it.each([
    [3, 3.45],
    [4, 4.5], // asgari
    [14, 14.98],
    [14.5, 15.1], // asgari
    [45, 45.45],
    [100, 90],
    [130, 113.5], // asgari
    [1000, 800],
    [1415, 1132],
    [1420, 1135], // asgari
    [2000, 1480],
  ])('%s m³ → %s kg', (v, kg) => expect(surface(v)).toBeCloseTo(kg, 1));

  it('hacim büyüyünce miktar azalmaz (%34 ve %50)', () => {
    for (const customC of [undefined, 50]) {
      // Tablonun kendi yuvarlaması bant sınırında en çok ~%1 oynatır.
      for (const edge of [3.96, 14.15, 45.28, 127.35, 1415]) {
        const [below, above] = [surface(edge, { customC }), surface(edge + 0.01, { customC })];
        expect(above).toBeGreaterThan(below * 0.98);
      }
    }
  });

  it('soğuk ortam: °F başına %1 (§5.3.5.4)', () => {
    expect(surface(1000, { tempC: -18 })).toBeCloseTo(800, 1);
    expect(surface(1000, { tempC: -28 })).toBeCloseTo(944, 1); // 18 °F → +%18
    expect(surface(1000, { tempC: -40 })).toBeCloseTo(1116.8, 1);
  });

  it('bağlantılı hacimler ayrı faktörle toplanır (§5.3.3.2.1)', () => {
    const r = run({
      gasId: 'CO2',
      standard: 'NFPA12',
      hazard: 'Surface',
      L: 10,
      W: 5,
      H: 2.5,
      floorVoid: { heightM: 0.4, protected: true },
      ceilingVoid: { heightM: 0.3, protected: true },
    });
    // 125×0.90 + 20×1.01 + 15×1.01
    expect(r.agentKg).toBeCloseTo(112.5 + 20.2 + 15.15, 1);
  });

  it('malzeme konsantrasyonları – Tablo 5.3.2.2', () => {
    const c = (id: string) => co2MaterialList.find((m) => m.id === id)?.designC;
    expect(co2MaterialList).toHaveLength(39);
    expect([c('etanol'), c('asetilen'), c('hidrojen'), c('propan'), c('dogal-gaz')]).toEqual([43, 66, 75, 36, 37]);
    expect([c('karbon-disulfur'), c('karbon-monoksit'), c('etilen'), c('etilen-oksit')]).toEqual([72, 64, 49, 53]);
    expect([c('benzin'), c('metan'), c('metanol'), c('mek')]).toEqual([34, 34, 40, 40]);
    expect(run({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface', co2Material: 'hidrojen' }).designC).toBe(75);
  });

  it('%34 altı kabul edilmez (§5.3.2.1.2)', () => {
    expect(() => surface(100, { customC: 30 })).toThrow(/34/);
  });
});

describe('CO₂ derin yangın – NFPA 12 Tablo 5.4.2.1', () => {
  const deep = (hazard: string, V: number, o: Partial<CalcInput> = {}) =>
    run({ gasId: 'CO2', standard: 'NFPA12', hazard, L: V, W: 1, H: 1, ...o });

  it.each([
    ['Deep', 30, 48],
    ['Deep', 50, 80],
    ['Deep', 60, 91], // asgari
    ['Deep', 1000, 1330],
    ['Deep', 3000, 3990],
    ['Deep-arsiv', 1000, 2000],
    ['Deep-toz', 1000, 2660],
  ])('%s %s m³ → %s kg', (hazard, v, kg) => expect(deep(hazard, v).agentKg).toBeCloseTo(kg, 1));

  it('konsantrasyonlar %50 / %65 / %75', () => {
    expect(['Deep', 'Deep-arsiv', 'Deep-toz'].map((h) => deep(h, 100).designC)).toEqual([50, 65, 75]);
  });

  it('açıklık kaybı en az 20 dk için eklenir (§5.4.4.1, §5.4.1.1)', () => {
    const o = { L: 10, W: 10, H: 3, openingAreaM2: 0.1 };
    const r = deep('Deep', 0, { ...o, holdTimeMin: 10 });
    expect(r.openingCompKg).toBeCloseTo(19.12 * 20, 0);
    expect(deep('Deep', 0, { ...o, holdTimeMin: 30 }).openingCompKg).toBeCloseTo(19.12 * 30, 0);
    expect(r.safety.messages.some((m) => m.includes('§5.2.1.3'))).toBe(true);
  });
});

describe('A sınıfı derin/köz yangını', () => {
  const o = { gasId: 'HFC-227ea', standard: 'NFPA2001' as const, hazard: 'A-derin' };
  it('otomatik konsantrasyon verilmez', () => expect(() => run(o)).toThrow(/test veya üretici/));
  it('test/üretici C değeriyle hesaplanır; yüzey değerinin altı uyarılır', () => {
    expect(run({ ...o, customC: 9 }).belowMinimumC).toBe(false);
    expect(run({ ...o, customC: 6 }).belowMinimumC).toBe(true);
  });
});

describe('kurulu gazla ulaşılan konsantrasyon (ISO 14520-1 §3.6.2, NFPA 2001 §7.3.1.2)', () => {
  // Elle: 180 m³, %7, 20 °C → 98.78 kg. S(20)=0.13716, S(40)=0.1269+0.000513·40=0.14742
  const room = {
    L: 10,
    W: 6,
    H: 3,
    occupied: true,
    gasId: 'HFC-227ea',
    standard: 'NFPA2001',
    hazard: 'C-elektrik',
  } as const;
  const withFill = (fill: number, o: Partial<CalcInput> = {}) =>
    calculate({ deductM3: 0, altitudeM: 0, tempC: 20, maxTempC: 40, ...room, ...o }, gas('HFC-227ea'), fill);

  it('3 × 45 kg: x = 135·S/180 → 20 °C %9.33, 40 °C %9.96; NOAEL %9 aşılır', () => {
    const r = withFill(45);
    expect(r.achieved).toMatchObject({ cylinders: 3, installed: 135 });
    expect(r.achieved!.atMinTemp).toBeCloseTo(9.33, 2);
    expect(r.achieved!.atMaxTemp).toBeCloseTo(9.96, 2);
    expect(r.safety.level).toBe('uyari');
    expect(r.safety.messages.join()).toContain('5 dk (NFPA 2001 Tablo 4.3.2.4(c))');
  });

  it('2 × 90 kg: 40 °C %12.85; LOAEL %10.5 aşılır, maruziyet tablosu süre vermez', () => {
    const r = withFill(90);
    expect(r.achieved!.atMaxTemp).toBeCloseTo(12.85, 2);
    expect(r.safety.level).toBe('risk');
    expect(r.safety.messages.join()).toMatch(/süresi vermez/);
  });

  it('3 × 32.93 kg gerçek dolum: 40 °C %7.49, NOAEL altında', () => {
    const r = withFill(32.93);
    expect(r.achieved!.cylinders).toBe(3);
    expect(r.achieved!.atMaxTemp).toBeCloseTo(7.49, 2);
    expect(r.safety.level).toBe('ok');
  });

  it('NFPA 2001 Tablo 4.3.2.4(b)/(c) maruziyet süreleri', () => {
    const t = (id: string, c: number) => permittedExposure(id, c)?.minutes;
    expect([11.5, 12, 12.5, 13, 13.5, 13.6].map((c) => t('HFC-125', c))).toEqual([5, 1.67, 0.59, 0.54, 0.49, null]);
    expect([10.5, 11, 11.5, 12, 12.1].map((c) => t('HFC-227ea', c))).toEqual([5, 1.13, 0.6, 0.49, null]);
    expect(t('HFC-227ea', 10.6)).toBe(1.13); // ara değer üst satırdan
    expect(permittedExposure('FK-5-1-12', 11)).toBeNull();
  });

  it('IG-541: 100 m³, %38.5, 4 × 15.5 m³; 50 °C ve kalan O₂', () => {
    // m³(20 °C) = 100·ln(100/61.5) = 48.61 → 4 tüp = 62 m³; S(50)/S(20) = 0.77749/0.70579
    const g = { gasId: 'IG-541', standard: 'NFPA2001' as const, hazard: 'C-elektrik' };
    const r = calculate(
      { L: 10, W: 5, H: 2, deductM3: 0, altitudeM: 0, tempC: 20, maxTempC: 50, occupied: true, ...g },
      gas('IG-541'),
      15.5,
    );
    const c = 100 * (1 - Math.exp((-0.62 * 0.77749) / 0.70579));
    expect(r.achieved!.cylinders).toBe(4);
    expect(r.achieved!.atMaxTemp).toBeCloseTo(c, 1); // ≈ %49.5
    expect(r.o2After!).toBeCloseTo(0.209 * (100 - c), 1);
    expect(r.safety.level).toBe('uyari'); // %43–52 arası
  });

  it('tam gerekli miktar ve tek sıcaklıkta tasarım değerini geri verir (irtifa dâhil)', () => {
    for (const g of gasList.filter((x) => x.category !== 'co2')) {
      const input = { L: 10, W: 10, H: 5, deductM3: 0, altitudeM: 1500, tempC: 5, occupied: true, customC: 12 };
      const r = calculate({ ...input, gasId: g.id, standard: g.standards[0], hazard: 'B' }, g);
      expect(r.achieved!.atMaxTemp).toBeCloseTo(12, 1);
    }
  });

  it('en yüksek sıcaklık en düşükten küçük olamaz; CO₂ için ulaşılan değer hesaplanmaz', () => {
    expect(() => withFill(45, { tempC: 30, maxTempC: 20 })).toThrow(/küçük olamaz/);
    expect(() => withFill(45, { maxTempC: 80 })).toThrow(/En yüksek sıcaklık/);
    expect(() => withFill(0)).toThrow(/dolum/);
    expect(run({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Deep' }).achieved).toBeUndefined();
  });
});

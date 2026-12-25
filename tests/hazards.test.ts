/** Tehlike sınıfları: her standardın kendi metni ve tablolarıyla karşılaştırma. */
import { describe, expect, it } from 'vitest';
import {
  calculate,
  designValue,
  fuelOptions,
  hazardsForStandard,
  INERTING,
  OTHER_FUEL,
  type CalcInput,
  type StandardId,
} from '../src/lib/calc';
import { fuelData, gasList } from '../src/data/validate';

const gas = (id: string) => gasList.find((g) => g.id === id)!;
const input = (o: Partial<CalcInput>): CalcInput => ({
  L: 10,
  W: 6,
  H: 3,
  deductM3: 0,
  altitudeM: 0,
  tempC: 20,
  occupied: false,
  gasId: 'HFC-227ea',
  standard: 'ISO14520',
  hazard: 'B',
  ...o,
});
const design = (o: Partial<CalcInput>) => designValue(input(o), gas(o.gasId ?? 'HFC-227ea'));
const run = (o: Partial<CalcInput>) => calculate(input(o), gas(o.gasId ?? 'HFC-227ea'));

describe('sınıf listesi', () => {
  it.each([
    ['NFPA2001', ['A-yuzey', 'A-derin', 'B', 'C-elektrik', INERTING]],
    ['EN15004', ['A-yuzey', 'A-derin', 'B', 'A-yuksek', INERTING]],
    ['ISO14520', ['A-yuzey', 'A-derin', 'B', 'A-yuksek', INERTING]],
    ['NFPA12', ['Surface', 'Deep', 'Deep-arsiv', 'Deep-toz']],
  ] as [StandardId, string[]][])('%s', (std, ids) => {
    expect(hazardsForStandard(std).map((h) => h.id)).toEqual(ids);
  });

  it('EN/ISO: yüksek risk = max(yüzey A, 0,95 × B)', () => {
    for (const g of gasList) {
      for (const std of ['EN15004', 'ISO14520'] as const) {
        const c = g.designC[std];
        if (!c) continue;
        expect(Math.abs(c['A-yuksek'] - Math.max(c['A-yuzey'], 0.95 * c['B']))).toBeLessThan(0.11);
      }
    }
  });
});

describe('B sınıfı: yakıta özel değer', () => {
  it('yakıt seçilmezse heptan değeri kullanılır', () => {
    expect(design({})).toMatchObject({ c: 9, verified: true });
  });

  it.each([
    ['FK-5-1-12', 'metanol', 8.5],
    ['HFC-227ea', 'metanol', 12.9],
    ['HFC-125', 'etanol', 14.7],
    ['HFC-23', 'propan', 18.5],
    ['IG-55', 'metanol', 59],
    ['IG-541', 'etilen', 54.7],
  ])('ISO %s %s → %d', (gasId, fuel, c) => {
    expect(design({ gasId, fuel })).toMatchObject({ c, verified: true });
  });

  it('heptan tasarım değerinin altına inmez', () => {
    expect(design({ fuel: 'toluen' })?.c).toBe(9);
    for (const g of gasList) {
      for (const std of g.standards) {
        const b = g.designC[std]?.['B'];
        for (const f of fuelOptions(g, std, 'B')) expect(f.designC).toBeGreaterThanOrEqual(b!);
      }
    }
  });

  it('ISO tablosu NFPA ve EN altında doğrulanmadı işaretlidir', () => {
    expect(design({ standard: 'NFPA2001', fuel: 'metanol' })).toMatchObject({ c: 12.9, verified: false });
    expect(design({ standard: 'EN15004', fuel: 'metanol' })).toMatchObject({ c: 12.9, verified: false });
  });

  it('EN metninin çıkardığı tablolar ISO değeriyle doldurulmaz', () => {
    expect(() => run({ standard: 'EN15004', gasId: 'IG-55', fuel: 'metanol' })).toThrow(/tablo değeri yok/);
    expect(() => run({ standard: 'EN15004', gasId: 'IG-01', hazard: INERTING, fuel: 'metan' })).toThrow(
      /tablo değeri yok/,
    );
  });

  it('EN bölümü elde olmayan gazlar kaynağıyla birlikte doğrulanmadı işaretlenir', () => {
    expect(design({ standard: 'EN15004', gasId: 'FK-5-1-12' })).toMatchObject({
      c: 5.9,
      verified: false,
      source: 'ISO 14520-5:2024',
    });
    for (const id of ['HFC-227ea', 'IG-01', 'IG-100', 'IG-55', 'IG-541']) {
      expect(design({ standard: 'EN15004', gasId: id })?.verified, id).toBe(true);
    }
  });

  it('değeri olmayan yakıtta heptana düşmez, C ister', () => {
    expect(() => run({ gasId: 'IG-01', fuel: 'metanol' })).toThrow(/tablo değeri yok/);
    expect(() => run({ fuel: OTHER_FUEL })).toThrow(/Listede olmayan yakıt/);
    expect(run({ fuel: OTHER_FUEL, customC: 11 }).designC).toBe(11);
  });

  it('tablodaki tasarım değeri söndürme × 1,3 ile tutarlı (heptana yükseltilenler hariç)', () => {
    for (const [id, t] of Object.entries(fuelData.flame)) {
      for (const [fuel, [c, d]] of Object.entries(t.values)) {
        expect(d, `${id} ${fuel}`).toBeGreaterThan(c * 1.3 - 0.11);
      }
    }
  });
});

describe('inertleme sınıfı', () => {
  it('yakıt seçilmeden değer vermez', () => {
    expect(() => run({ hazard: INERTING })).toThrow(/Yanıcı maddeyi seçin/);
  });

  it.each([
    ['ISO14520', 'FK-5-1-12', 'metan', 9.7],
    ['ISO14520', 'IG-01', 'metan', 61.4],
    ['ISO14520', 'IG-541', 'propan', 53.9],
    ['NFPA2001', 'IG-100', 'etan', 48.4],
    ['NFPA2001', 'HFC-125', 'propan', 17.3],
    ['NFPA2001', 'HFC-227ea', 'propan', 12.8],
  ] as [StandardId, string, string, number][])('%s %s %s → %d', (standard, gasId, fuel, c) => {
    expect(design({ standard, gasId, fuel, hazard: INERTING })).toMatchObject({ c, verified: true });
  });

  it('ISO tablolarında tasarım = inertleme × 1,1', () => {
    for (const t of Object.values(fuelData.inertingIso)) {
      for (const [c, d] of Object.values(t.values)) expect(Math.abs(d - c * 1.1)).toBeLessThan(0.06);
    }
  });

  it('inert gazda boşalma süresi B sınıfı gibi 60 s', () => {
    expect(run({ gasId: 'IG-541', hazard: INERTING, fuel: 'metan' }).dischargeTimeS).toBe(60);
  });
});

describe('NFPA 2001 §7.2.2.4.2', () => {
  it('480 V üstünde enerjili kalan ekipmanda otomatik değer vermez', () => {
    const o = { standard: 'NFPA2001', hazard: 'C-elektrik', energizedAbove480V: true } as const;
    expect(() => run(o)).toThrow(/480 V/);
    expect(run({ ...o, customC: 6.5 }).belowMinimumC).toBe(true);
  });
});

describe('irtifa düzeltmesi', () => {
  const kg = (standard: StandardId, altitudeM: number) => run({ standard, hazard: 'A-yuzey', altitudeM });

  it('EN/ISO: 1000 m altında gaz azaltılmaz (ISO 14520-1 §7.8, EN 15004-1 §7.7)', () => {
    for (const std of ['EN15004', 'ISO14520'] as const) {
      expect(kg(std, 900).agentKg).toBe(kg(std, 0).agentKg);
      expect(kg(std, 1000).agentKg! / kg(std, 0).agentKg!).toBeCloseTo(0.885, 2);
    }
  });

  it('ulaşılan konsantrasyon gerçek basınçla hesaplanır', () => {
    expect(kg('ISO14520', 900).achieved!.atMinTemp).toBeGreaterThan(kg('ISO14520', 0).achieved!.atMinTemp);
  });

  it('NFPA 2001 her rakımda düzeltir', () => {
    expect(kg('NFPA2001', 500).agentKg!).toBeLessThan(kg('NFPA2001', 0).agentKg!);
  });
});

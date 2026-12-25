import { describe, expect, it } from 'vitest';
import {
  altitudeFactor,
  buildCalcSteps,
  calculate,
  cylinderCount,
  cylinderOptions,
  airDensityKgM3,
  co2AtmosphereDensityKgM3,
  co2FloodingFactorForVolume,
  co2MinimumQuantityKg,
  co2MaterialConversionFactor,
  co2OpeningCompensationKg,
  co2VentCompensationKg,
  co2VaporDensityKgM3,
  co2VolumeFactorForVolume,
  dischargeTimeS,
  gasesForStandard,
  holdTimeAdvisory,
  inertLimitsAtAltitude,
  designTrace,
  netVolume,
  safetyFactorFor,
  specificVolume,
  ventAreaM2,
  volumeBreakdown,
} from '../src/lib/calc';
import { inertSafety } from '../src/lib/calc/safety';
import type { CalcInput, GasDef, StandardId } from '../src/lib/calc';
import gases from '../src/data/gases.json';

const list = gases as unknown as GasDef[];
const fm200 = list.find((g) => g.id === 'HFC-227ea')!;
const ig55 = list.find((g) => g.id === 'IG-55')!;
const novec = list.find((g) => g.id === 'FK-5-1-12')!;
const co2 = list.find((g) => g.id === 'CO2')!;

const MATRIX: { std: StandardId; hazards: string[] }[] = [
  { std: 'NFPA2001', hazards: ['A-yuzey', 'B', 'C-elektrik'] },
  { std: 'EN15004', hazards: ['A-yuzey', 'B', 'A-yuksek'] },
  { std: 'ISO14520', hazards: ['A-yuzey', 'B', 'A-yuksek'] },
];

function base(over: Partial<CalcInput> = {}): CalcInput {
  return {
    L: 10,
    W: 5,
    H: 2,
    deductM3: 0,
    altitudeM: 0,
    tempC: 20,
    occupied: true,
    gasId: 'HFC-227ea',
    standard: 'NFPA2001',
    hazard: 'C-elektrik',
    ...over,
  };
}

describe('netVolume', () => {
  it('geçirimsiz hacmi düşer', () => {
    expect(netVolume({ L: 10, W: 6, H: 3, deductM3: 5, altitudeM: 0, tempC: 20, occupied: true })).toBe(175);
  });
  it('geçirimsiz hacim brütten büyükse 0 verir (negatif olmaz)', () => {
    expect(netVolume({ L: 2, W: 2, H: 2, deductM3: 99, altitudeM: 0, tempC: 20, occupied: true })).toBe(0);
  });
  it('korumalı döşeme boşluğu eklenir (10×6 oda + 0.5 m → 210 m³)', () => {
    expect(
      netVolume({
        L: 10,
        W: 6,
        H: 3,
        deductM3: 0,
        altitudeM: 0,
        tempC: 20,
        occupied: true,
        floorVoid: { heightM: 0.5, protected: true },
      }),
    ).toBe(210);
  });
  it('korumasız boşluk hesaba katılmaz', () => {
    expect(
      netVolume({
        L: 10,
        W: 6,
        H: 3,
        deductM3: 0,
        altitudeM: 0,
        tempC: 20,
        occupied: true,
        floorVoid: { heightM: 0.5, protected: false },
        ceilingVoid: { heightM: 1, protected: false },
      }),
    ).toBe(180);
  });
  it('döşeme + tavan birlikte eklenir', () => {
    expect(
      netVolume({
        L: 10,
        W: 6,
        H: 3,
        deductM3: 0,
        altitudeM: 0,
        tempC: 20,
        occupied: true,
        floorVoid: { heightM: 0.5, protected: true },
        ceilingVoid: { heightM: 1, protected: true },
      }),
    ).toBe(270);
  });
  it('sıfır yükseklikli korumalı boşluk eklenmez', () => {
    expect(
      netVolume({
        L: 10,
        W: 6,
        H: 3,
        deductM3: 0,
        altitudeM: 0,
        tempC: 20,
        occupied: true,
        floorVoid: { heightM: 0, protected: true },
      }),
    ).toBe(180);
  });
});

describe('volumeBreakdown', () => {
  it('döküm verir', () => {
    expect(
      volumeBreakdown({
        L: 10,
        W: 6,
        H: 3,
        deductM3: 0,
        altitudeM: 0,
        tempC: 20,
        occupied: true,
        floorVoid: { heightM: 0.5, protected: true },
      }),
    ).toEqual({ room: 180, floor: 30, ceil: 0 });
  });
});

describe('altitudeFactor / specificVolume', () => {
  it('deniz seviyesinde 1', () => expect(altitudeFactor(0)).toBeCloseTo(1, 5));
  it('yüksek kotta < 1 (ISO 14520-1 §7.8: P/P0, daha az gaz)', () => {
    // ISO 14520-1 Tablo 6: 1000 m → 0.885, 2000 m → 0.785, 3000 m → 0.690
    expect(altitudeFactor(1000)).toBeCloseTo(0.885, 2);
    expect(altitudeFactor(2000)).toBeCloseTo(0.785, 2);
    expect(altitudeFactor(3000)).toBeCloseTo(0.69, 2);
  });
  it('negatif rakım 0 sayılır', () => expect(altitudeFactor(-100)).toBeCloseTo(1, 5));
  it('sıcaklık artınca özgül hacim artar', () => {
    expect(specificVolume(0.1269, 0.000513, 30)).toBeGreaterThan(specificVolume(0.1269, 0.000513, 10));
  });
  it('irtifada inert NOAEL/LOAEL düşer (ISO 14520-1 Tablo 3)', () => {
    expect(inertLimitsAtAltitude(0)).toEqual({ noael: 43.1, loael: 52.1 });
    expect(inertLimitsAtAltitude(2000)).toEqual({ noael: 27.5, loael: 38.9 });
    expect(inertLimitsAtAltitude(3000)).toEqual({ noael: 17.8, loael: 30.7 });
  });
});

describe('HFC-227ea halokarbon örneği', () => {
  it('V=100m³ T=20°C C=%7 → ~54.9 kg', () => {
    const r = calculate(base({ customC: 7, occupied: false }), fm200);
    expect(r.agentKg).toBeCloseTo(54.88, 1);
    expect(r.vNet).toBe(100);
    expect(r.formula).toContain('Vnet');
  });
});

describe('IG-55 inert örneği', () => {
  it('V=100m³ C=%37.5 → referans hacim ~47 m³ (ISO 14520-14 Tablo 3 ile uyumlu)', () => {
    const r = calculate(base({ gasId: 'IG-55', standard: 'EN15004', hazard: 'A-yuzey', customC: 37.5 }), ig55);
    // V/V(37.5%) ≈ 0.470 → agentM3 ≈ 47.0 m³ (tablo: 34%→0.416, 38%→0.478)
    expect(r.agentM3).toBeCloseTo(47.0, 0);
    expect(r.agentKg).toBeCloseTo(66.37, 0);
    expect(r.o2After).toBeCloseTo(13.06, 1);
  });
});

describe('tüm gazlar × kapsamlı kombinasyonlar duman testi', () => {
  for (const g of list) {
    for (const { std, hazards } of MATRIX) {
      if (!g.standards.includes(std)) continue;
      for (const h of hazards) {
        it(`${g.id} · ${std} · ${h} → pozitif miktar, hata yok`, () => {
          const r = calculate(base({ gasId: g.id, standard: std, hazard: h }), g);
          expect(r.designC).toBeGreaterThan(0);
          expect(r.designC).toBeLessThan(90);
          if (g.category === 'halocarbon') {
            expect(r.agentKg).toBeGreaterThan(0);
            expect(r.S).toBeGreaterThan(0);
          } else {
            expect(r.agentM3).toBeGreaterThan(0);
            expect(r.o2After).toBeGreaterThan(0);
          }
        });
      }
    }
  }
});

describe('özel konsantrasyon (customC)', () => {
  it('verilirse tablo yerine kullanılır', () => {
    const r = calculate(base({ customC: 8 }), fm200);
    expect(r.designC).toBe(8);
  });
  it('geçersiz aralık hata verir', () => {
    expect(() => calculate(base({ customC: 0 }), fm200)).toThrow();
    expect(() => calculate(base({ customC: 90 }), fm200)).toThrow();
    expect(() => calculate(base({ customC: -3 }), fm200)).toThrow();
  });
});

describe('güvenlik seviyeleri', () => {
  it('FK-5-1-12 tablo değeri NOAEL altında → ok', () => {
    const r = calculate(base({ gasId: 'FK-5-1-12' }), novec);
    expect(r.safety.level).toBe('ok');
  });
  it('NOAEL üstü / LOAEL altı → uyari (insanlı)', () => {
    const r = calculate(base({ customC: 9.5 }), fm200); // NOAEL 9, LOAEL 10.5
    expect(r.safety.level).toBe('uyari');
  });
  it('LOAEL üstü → risk', () => {
    const r = calculate(base({ customC: 11 }), fm200);
    expect(r.safety.level).toBe('risk');
  });
  it('insansız mahalde de NOAEL aşımı uyarılır', () => {
    const r = calculate(base({ customC: 9.5, occupied: false }), fm200);
    expect(r.safety.level).toBe('uyari');
  });
  it('inert %52 üstü → risk', () => {
    const r = calculate(base({ gasId: 'IG-55', customC: 60 }), ig55);
    expect(r.safety.level).toBe('risk');
  });
  it('inert LOAEL üstü (C=%55) → risk', () => {
    const r = calculate(base({ gasId: 'IG-55', customC: 55 }), ig55);
    expect(r.safety.level).toBe('risk');
  });
  it('inert NOAEL–LOAEL arası (C=%45) → uyari', () => {
    const r = calculate(base({ gasId: 'IG-55', customC: 45 }), ig55);
    expect(r.safety.level).toBe('uyari');
  });
});

describe('irtifa etkisi', () => {
  it('1500 m’de daha AZ gaz gerekir (ISO 14520-1 §7.8)', () => {
    const low = calculate(base({ customC: 7, occupied: false }), fm200);
    const high = calculate(base({ customC: 7, occupied: false, altitudeM: 1500 }), fm200);
    expect(high.agentKg!).toBeLessThan(low.agentKg!);
    expect(high.altitudeFactor).toBeLessThan(1);
  });
});

describe('gasesForStandard (standart → gaz kapsamı)', () => {
  it('NFPA2001 → 10 gaz (HCFC dahil)', () => {
    const r = gasesForStandard(list, 'NFPA2001');
    expect(r).toHaveLength(10);
    expect(r.some((g) => g.id === 'HCFC-Blend-A')).toBe(true);
  });
  it('EN15004 → 9 gaz (HCFC hariç: EN 15004-3 geri çekildi)', () => {
    const r = gasesForStandard(list, 'EN15004');
    expect(r).toHaveLength(9);
    expect(r.some((g) => g.id === 'HCFC-Blend-A')).toBe(false);
    expect(r.some((g) => g.id === 'Halocarbon-Blend-55')).toBe(true);
  });
  it('ISO14520 → 9 gaz (HCFC hariç)', () => {
    const r = gasesForStandard(list, 'ISO14520');
    expect(r).toHaveLength(9);
    expect(r.some((g) => g.id === 'HCFC-Blend-A')).toBe(false);
    expect(r.some((g) => g.id === 'Halocarbon-Blend-55')).toBe(true);
  });
});

describe('A-yuksek (yüksek risk) değeri', () => {
  it('EN/ISO matrislerinde tanımlı ve yüzey değerinden küçük değil', () => {
    for (const g of list) {
      for (const s of ['EN15004', 'ISO14520'] as StandardId[]) {
        if (!g.standards.includes(s)) continue;
        const yuksek = g.designC[s]!['A-yuksek'];
        expect(yuksek).toBeGreaterThanOrEqual(g.designC[s]!['A-yuzey']);
      }
    }
  });
  it('doğrulanmış ajanlarda standart yüksek-risk değerleriyle eşleşir', () => {
    expect(fm200.designC.EN15004!['A-yuksek']).toBe(8.5); // EN 15004-5
    expect(ig55.designC.EN15004!['A-yuksek']).toBe(45.2); // EN 15004-9:2017
  });
});

describe('standart-dışı tehlike reddedilir', () => {
  it('EN15004 + C-elektrik → hata verir', () => {
    expect(() => calculate(base({ standard: 'EN15004', hazard: 'C-elektrik' }), fm200)).toThrow(/tanımlı değil/);
  });
  it('bilinmeyen tehlike kimliği → hata verir', () => {
    expect(() => calculate(base({ hazard: 'X' }), fm200)).toThrow(/tanımlı değil/);
  });
});

describe('Faz B: veri izlenebilirliği ve güvenlik', () => {
  it('her halokarbon gazında dolum yoğunluğu tanımlı', () => {
    for (const g of list) {
      if (g.category === 'halocarbon') expect(g.fillDensityKgPerL).toBeGreaterThan(0);
    }
  });

  it('tüp kapasitesi gaza göre değişir (hacim × yoğunluk)', () => {
    const o227 = cylinderOptions(fm200);
    expect(o227[0].unit).toBe('kg');
    expect(o227[0].capacity).toBeCloseTo(40 * 1.15, 2); // 46 kg
    const o23 = cylinderOptions(list.find((g) => g.id === 'HFC-23')!);
    expect(o23[0].capacity).toBeLessThan(o227[0].capacity); // düşük yoğunluk
  });

  it('inert gaz kütlesi logaritmik formülle hesaplanır', () => {
    const r = calculate(base({ gasId: 'IG-55', standard: 'EN15004', hazard: 'A-yuzey', customC: 37.5 }), ig55);
    // m = (V/S)·ln(100/(100−C)) = (100/0.70812)·ln(100/62.5) ≈ 66.37 kg
    expect(r.agentKg).toBeCloseTo(66.37, 1);
    expect(r.agentM3).toBeCloseTo(47.0, 1);
  });

  it('MEC ve güvenlik faktörü izlenebilir', () => {
    expect(designTrace({ standard: 'NFPA2001', hazard: 'C-elektrik' }, fm200)).toBe('A sınıfı MEC %5.2 × 1.35 = %7.02');
    expect(designTrace({ standard: 'EN15004', hazard: 'B' }, fm200)).toBe('MEC %6.9 × 1.3 = %8.97');
    expect(designTrace({ standard: 'EN15004', hazard: 'A-derin' }, fm200)).toBeNull();
    expect(safetyFactorFor('NFPA2001', 'B')).toBe(1.3);
    expect(safetyFactorFor('EN15004', 'A-yuzey')).toBe(1.3);
    expect(safetyFactorFor('NFPA2001', 'C-elektrik')).toBe(1.35);
  });

  it('inert NOAEL/LOAEL limitleri gaz verisinden kullanılır', () => {
    const uyari = inertSafety(46, 14, 43, 52, true);
    expect(uyari.level).toBe('uyari');
    expect(uyari.messages.some((m) => /NOAEL \(%43\)/.test(m))).toBe(true);
    const risk = inertSafety(55, 14, 43, 52, true);
    expect(risk.level).toBe('risk');
  });

  it('tablo altı manuel C uyarısı üretir', () => {
    const r = calculate(base({ customC: 5, occupied: false }), fm200); // tablo %7
    expect(r.belowMinimumC).toBe(true);
    expect(r.safety.messages.some((m) => /altında/.test(m))).toBe(true);
    expect(r.safety.level).toBe('uyari');
  });

  it('tüm ajanlar standart değerleriyle doğrulandı', () => {
    for (const g of list) expect(g.designVerified).toBe(true);
  });

  it('inert ajanlarda özgül hacim sabitleri tanımlı', () => {
    for (const g of list) {
      if (g.category === 'inert') {
        expect(g.inertVolume?.k1).toBeGreaterThan(0);
        expect(g.inertVolume?.k2).toBeGreaterThan(0);
      }
    }
  });
});

describe('Faz C: mühendislik yardımcıları ve hesap adımları', () => {
  it('deşarj süresi kategori + tehlike sınıfına göre', () => {
    // NFPA 2001 §7.5.1 / ISO 14520-1 §7.10.1
    expect(dischargeTimeS('halocarbon', 'A-yuzey')).toBe(10);
    expect(dischargeTimeS('inert', 'B')).toBe(60);
    expect(dischargeTimeS('inert', 'A-yuzey')).toBe(120);
    expect(dischargeTimeS('inert', 'A-yuksek')).toBe(120);
    // NFPA 12 §5.5.2
    expect(dischargeTimeS('co2', 'Surface')).toBe(60);
    expect(dischargeTimeS('co2', 'Deep')).toBe(420);
  });

  it('tahliye kapağı alanı hesaplanır', () => {
    // V=180, C=%7 → 13.548 m³ / 10 s / 5 m/s ≈ 0.271 m²
    expect(ventAreaM2(180, 7, 10)).toBeCloseTo(0.271, 3);
  });

  it('geçersiz girdide vent alanı 0', () => {
    expect(ventAreaM2(0, 7, 10)).toBe(0);
    expect(ventAreaM2(180, 100, 10)).toBe(0);
    expect(ventAreaM2(180, 7, 0)).toBe(0);
  });

  it('hold-time < 10 dk risk', () => {
    expect(holdTimeAdvisory('iyi', 5).level).toBe('risk');
  });

  it('sızdırmazlık seviyesine göre uyarı', () => {
    expect(holdTimeAdvisory('zayif', 10).level).toBe('risk');
    expect(holdTimeAdvisory('orta', 10).level).toBe('uyari');
    expect(holdTimeAdvisory('iyi', 10).level).toBe('ok');
  });

  it('hesap adımları sonuçla tutarlı üretilir', () => {
    const inp = base({ customC: 7, occupied: false });
    const r = calculate(inp, fm200);
    const steps = buildCalcSteps(inp, fm200, r);
    expect(steps.length).toBeGreaterThanOrEqual(4);
    expect(steps[0].detail).toMatch(/Vnet = 100 m³/);
    expect(steps.some((s) => /54\.88 kg/.test(s.detail))).toBe(true);
    expect(steps.some((s) => /Özgül hacim/.test(s.title))).toBe(true);
  });

  it('inert hesabında logaritmik kütle adımı bulunur', () => {
    const inp = base({ gasId: 'IG-55', standard: 'EN15004', hazard: 'A-yuzey', customC: 37.5 });
    const r = calculate(inp, ig55);
    const steps = buildCalcSteps(inp, ig55, r);
    expect(steps.some((s) => /İnert gaz kütlesi/.test(s.title))).toBe(true);
    expect(steps.some((s) => /ln\(100/.test(s.detail))).toBe(true);
  });
});

describe('CO₂ modülü (NFPA 12)', () => {
  it('flooding factor hacme göre NFPA 12 Tablo 5.3.3(b) ile uyumlu', () => {
    expect(co2FloodingFactorForVolume(3)).toBeCloseTo(1.15, 2);
    expect(co2FloodingFactorForVolume(10)).toBeCloseTo(1.07, 2);
    expect(co2FloodingFactorForVolume(30)).toBeCloseTo(1.01, 2);
    expect(co2FloodingFactorForVolume(100)).toBeCloseTo(0.9, 2);
    expect(co2FloodingFactorForVolume(500)).toBeCloseTo(0.8, 2);
    expect(co2FloodingFactorForVolume(2000)).toBeCloseTo(0.74, 2);
  });

  it('tablo minimum miktarı (kolon C)', () => {
    expect(co2MinimumQuantityKg(3)).toBe(0);
    expect(co2MinimumQuantityKg(10)).toBe(4.5);
    expect(co2MinimumQuantityKg(30)).toBe(15.1);
    expect(co2MinimumQuantityKg(100)).toBe(45.4);
    expect(co2MinimumQuantityKg(2000)).toBe(1135);
  });

  it('malzeme dönüşüm faktörü (C>%34)', () => {
    expect(co2MaterialConversionFactor(34)).toBe(1);
    expect(co2MaterialConversionFactor(30)).toBe(1);
    expect(co2MaterialConversionFactor(50)).toBeCloseTo(1.668, 2);
  });

  it('CO₂ miktarı tablo ile hesaplanır (V=100, yüzey → 90 kg)', () => {
    const r = calculate(base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface' }), co2);
    expect(r.co2Volumes![0].q).toBeCloseTo(0.9, 2);
    expect(r.agentKg).toBeCloseTo(90, 0); // 100 × 0.90 × 1
  });

  it('derin yangında Tablo 5.4.2.1 faktörü kullanılır (V=100, kuru elektrik → 133 kg)', () => {
    const r = calculate(base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Deep' }), co2);
    expect(r.materialConversionFactor).toBe(1);
    expect(r.agentKg).toBe(133); // 100 × 1.33
  });

  it('CO₂ deşarj süresi yüzey 60 s, derin 420 s', () => {
    const surface = calculate(base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface' }), co2);
    expect(surface.dischargeTimeS).toBe(60);
    const deep = calculate(base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Deep' }), co2);
    expect(deep.dischargeTimeS).toBe(420);
  });

  it('CO₂ irtifa düzeltmesi uygulamaz (NFPA 12)', () => {
    const r = calculate(base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface', altitudeM: 2000 }), co2);
    expect(r.altitudeFactor).toBe(1);
  });

  it('CO₂ yalnız NFPA12 kapsamında; ISO6183 yöntemi eklenene kadar kapalı', () => {
    expect(gasesForStandard(list, 'NFPA12').map((g) => g.id)).toContain('CO2');
    expect(gasesForStandard(list, 'ISO6183')).toEqual([]);
    expect(gasesForStandard(list, 'NFPA2001').map((g) => g.id)).not.toContain('CO2');
  });

  it('insanlı mahalde CO₂ risk, insansızda uyarı', () => {
    const occ = calculate(base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface', occupied: true }), co2);
    expect(occ.safety.level).toBe('risk');
    const unocc = calculate(base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface', occupied: false }), co2);
    expect(unocc.safety.level).toBe('uyari');
  });

  it('CO₂ tüpleri kg bazlıdır', () => {
    const opts = cylinderOptions(co2);
    expect(opts[0].unit).toBe('kg');
    expect(opts[0].capacity).toBeGreaterThan(0);
  });

  it('CO₂ hesap adımları flooding factor içerir', () => {
    const inp = base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface' });
    const r = calculate(inp, co2);
    const steps = buildCalcSteps(inp, co2, r);
    expect(steps.some((s) => /Flooding factor/.test(s.title))).toBe(true);
    expect(steps.some((s) => /90 kg/.test(s.detail))).toBe(true);
    expect(steps.some((s) => /Toplam CO₂ miktarı/.test(s.title))).toBe(true);
  });
});

describe('CO₂ açıklık/ventilasyon telafisi (NFPA 12 §5.3.5.1/.2)', () => {
  it('ideal gaz yoğunlukları doğru (A.5.5.2 girdileri)', () => {
    expect(co2VaporDensityKgM3(20)).toBeCloseTo(1.83, 2);
    expect(airDensityKgM3(20)).toBeCloseTo(1.204, 3);
    expect(co2AtmosphereDensityKgM3(50, 20)).toBeCloseTo(1.517, 3);
    expect(co2AtmosphereDensityKgM3(50, 20)).toBeGreaterThan(airDensityKgM3(20));
  });

  it('A.5.5.2 kaçak debisi: C=%50, 0.1 m², h=3 m → ≈19.1 kg/dk', () => {
    expect(co2OpeningCompensationKg(50, 0.1, 3, 20)).toBeCloseTo(19.1, 1);
  });

  it('açıklık yok / tavan kotunda / geçersiz C → kayıp 0', () => {
    expect(co2OpeningCompensationKg(50, 0, 3, 20)).toBe(0);
    expect(co2OpeningCompensationKg(50, 0.1, 0, 20)).toBe(0);
    expect(co2OpeningCompensationKg(100, 0.1, 3, 20)).toBe(0);
  });

  it('hacim faktörü Tablo 5.3.3(b) kolon B ile uyumlu', () => {
    expect(co2VolumeFactorForVolume(100)).toBeCloseTo(1.11, 2);
    expect(co2VolumeFactorForVolume(3)).toBeCloseTo(0.86, 2);
  });

  it('ventilasyon telafisi hacim faktörü ve malzeme faktörü ile', () => {
    // (10 m³/dk × 1 dk) / 1.11 m³/kg = 9.01 kg (C=%30 ≤ %34 → f=1)
    expect(co2VentCompensationKg(10, 60, 1.11, 30)).toBeCloseTo(9.01, 1);
    // C=%50 → §5.3.5.2.2 malzeme dönüşüm faktörü (≈1.668) uygulanır
    expect(co2VentCompensationKg(10, 60, 1.11, 50)).toBeCloseTo(9.01 * 1.668, 1);
  });

  it('derin yangında deşarj süresi 7 kat → telafi 7 kat artar', () => {
    const surface = co2VentCompensationKg(10, 60, 1.11, 50);
    const deep = co2VentCompensationKg(10, 420, 1.11, 50);
    expect(deep).toBeCloseTo(surface * 7, 5);
  });

  it('sıfır girdide telafi yok, sonuç değişmez', () => {
    const a = calculate(base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface' }), co2);
    const b = calculate(
      base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface', openingAreaM2: 0, ventAirflowM3Min: 0 }),
      co2,
    );
    expect(a.agentKg).toBe(b.agentKg);
    expect(b.compensationKg).toBe(0);
    expect(b.baseAgentKg).toBe(b.agentKg);
  });

  it('açıklık telafisi temel miktara eklenir (V=100, C=%34, H=2, 0.1 m² → ≈9.1 kg)', () => {
    const r = calculate(base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface', openingAreaM2: 0.1 }), co2);
    expect(r.baseAgentKg).toBeCloseTo(90, 0);
    expect(r.openingCompKg).toBeCloseTo(9.1, 0);
    expect(r.agentKg).toBeCloseTo(99.1, 0);
  });

  it('tavan kotu açıklığında telafi uygulanmaz (h=0)', () => {
    const r = calculate(
      base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface', openingAreaM2: 0.5, openingHeightM: 2 }),
      co2,
    );
    expect(r.openingCompKg).toBe(0);
    expect(r.agentKg).toBe(90);
  });

  it('telafi temel miktarı aşarsa §5.2.1.2 uyarısı üretilir', () => {
    const r = calculate(base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface', openingAreaM2: 5 }), co2);
    expect(r.compensationKg!).toBeGreaterThan(r.baseAgentKg!);
    expect(r.safety.messages.some((m) => /5\.2\.1\.2/.test(m))).toBe(true);
  });

  it('negatif telafi girdileri hata verir', () => {
    expect(() =>
      calculate(base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface', openingAreaM2: -1 }), co2),
    ).toThrow(/Açıklık/);
    expect(() =>
      calculate(base({ gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface', ventAirflowM3Min: -5 }), co2),
    ).toThrow(/Havalandırma/);
  });

  it('telafi hesap adımlarında görünür', () => {
    const inp = base({
      gasId: 'CO2',
      standard: 'NFPA12',
      hazard: 'Surface',
      openingAreaM2: 0.1,
      ventAirflowM3Min: 10,
    });
    const r = calculate(inp, co2);
    const steps = buildCalcSteps(inp, co2, r);
    expect(steps.some((s) => /Açıklık telafisi/.test(s.title))).toBe(true);
    expect(steps.some((s) => /Havalandırma telafisi/.test(s.title))).toBe(true);
    expect(steps.some((s) => /telafi/.test(s.detail))).toBe(true);
  });
});

describe('standart tablolarına karşı altın değerler', () => {
  it('IG-541 referans hacmi EN 15004-10 Tablo 3 ile uyumlu (20 °C)', () => {
    // V/V: 34% → 0.416 ; 42% → 0.545 ; 50% → 0.693
    const a = calculate(
      base({ gasId: 'IG-541', standard: 'EN15004', hazard: 'A-yuzey', customC: 34 }),
      list.find((g) => g.id === 'IG-541')!,
    );
    expect(a.agentM3).toBeCloseTo(41.6, 0);
    const b = calculate(
      base({ gasId: 'IG-541', standard: 'EN15004', hazard: 'A-yuzey', customC: 42 }),
      list.find((g) => g.id === 'IG-541')!,
    );
    expect(b.agentM3).toBeCloseTo(54.5, 0);
    const c = calculate(
      base({ gasId: 'IG-541', standard: 'EN15004', hazard: 'A-yuzey', customC: 50 }),
      list.find((g) => g.id === 'IG-541')!,
    );
    expect(c.agentM3).toBeCloseTo(69.3, 0);
  });

  it('IG-541 soğukta daha fazla gaz gerektirir (S küçülür)', () => {
    const warm = calculate(
      base({ gasId: 'IG-541', standard: 'EN15004', hazard: 'A-yuzey', customC: 40, tempC: 20 }),
      list.find((g) => g.id === 'IG-541')!,
    );
    const cold = calculate(
      base({ gasId: 'IG-541', standard: 'EN15004', hazard: 'A-yuzey', customC: 40, tempC: -20 }),
      list.find((g) => g.id === 'IG-541')!,
    );
    expect(cold.agentKg!).toBeGreaterThan(warm.agentKg!);
  });

  it('HFC-227ea özgül kütle EN 15004-5 Tablo 3 ile uyumlu (20 °C, %8 → 0.6335 kg/m³)', () => {
    const r = calculate(base({ customC: 8, occupied: false }), fm200);
    expect(r.agentKg! / r.vNet).toBeCloseTo(0.634, 3);
  });

  it('FK-5-1-12 NOAEL %10, LOAEL >%10 (ISO 14520-5)', () => {
    expect(novec.halocarbon!.noael).toBe(10);
    expect(novec.halocarbon!.loael).toBeGreaterThanOrEqual(10);
  });
});

describe('cylinderCount', () => {
  it('yukarı yuvarlar', () => expect(cylinderCount(100, 45)).toBe(3));
  it('tam bölünmede artan tüp yok', () => expect(cylinderCount(90, 45)).toBe(2));
  it('ihtiyaç yoksa 0 döner', () => {
    expect(cylinderCount(0, 45)).toBe(0);
    expect(cylinderCount(-5, 45)).toBe(0);
  });
  it('sıfır kapasite hata verir', () => expect(() => cylinderCount(10, 0)).toThrow());
});

describe('girdi doğrulama', () => {
  it('sıfır/negatif ölçü hata verir', () => {
    expect(() => calculate(base({ H: 0 }), fm200)).toThrow(/pozitif/);
    expect(() => calculate(base({ L: -1 }), fm200)).toThrow(/pozitif/);
  });
  it('aralık dışı sıcaklık hata verir', () => {
    expect(() => calculate(base({ tempC: 80 }), fm200)).toThrow(/sıcakl/);
    expect(() => calculate(base({ tempC: -50 }), fm200)).toThrow(/sıcakl/);
  });
  it('aralık dışı rakım hata verir', () => {
    expect(() => calculate(base({ altitudeM: 6000 }), fm200)).toThrow(/Rakım/);
    expect(() => calculate(base({ altitudeM: -10 }), fm200)).toThrow(/Rakım/);
  });
});

import { describe, expect, it } from 'vitest';
import { gasList, hazardList, validateGas } from '../src/data/validate';

describe('veri şeması doğrulaması', () => {
  it('gaz listesi geçerli ve 11 ajan', () => {
    expect(gasList).toHaveLength(11);
    expect(gasList.every((g) => g.designVerified)).toBe(true);
  });

  it('her gazın en az bir standardı ve tasarım konsantrasyonu var', () => {
    for (const g of gasList) {
      expect(g.standards.length).toBeGreaterThan(0);
      expect(Object.keys(g.designC).length).toBeGreaterThan(0);
    }
  });

  it('tehlike listesi geçerli', () => {
    expect(hazardList.length).toBeGreaterThan(0);
    expect(hazardList.every((h) => h.safetyFactor > 0)).toBe(true);
  });

  it('bozuk gaz (geçersiz konsantrasyon) açık hata verir', () => {
    expect(() => validateGas({ ...gasList[0], designC: { NFPA2001: { 'A-yuzey': -1 } } }, 0)).toThrow(/doğrulama/);
  });

  it('bilinmeyen kategori hata verir', () => {
    expect(() => validateGas({ ...gasList[0], category: 'x' }, 0)).toThrow(/kategori/);
  });

  it('inert gazda k1/k2 eksikse hata verir', () => {
    const ig = gasList.find((g) => g.category === 'inert')!;
    expect(() => validateGas({ ...ig, inertVolume: undefined }, 0)).toThrow(/inertVolume/);
  });
});

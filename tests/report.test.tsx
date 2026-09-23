/**
 * Rapor bileşeni testi: başlık, adım tablosu, sonuç ve yasal uyarı içermeli.
 * (Ekranda gizli, yazdırmada görünür.)
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import ReportView from '../src/components/ReportView';
import { buildCalcSteps, calculate, cylinderOptions, type CalcInput, type GasDef } from '../src/lib/calc';
import gases from '../src/data/gases.json';

const list = gases as unknown as GasDef[];
const gas = list.find((g) => g.id === 'HFC-227ea')!;
const co2 = list.find((g) => g.id === 'CO2')!;

const input: CalcInput = {
  L: 10,
  W: 6,
  H: 3,
  deductM3: 0,
  altitudeM: 0,
  tempC: 20,
  occupied: true,
  gasId: 'HFC-227ea',
  standard: 'NFPA2001',
  hazard: 'C-elektrik',
  sealing: 'orta',
  holdTimeMin: 10,
};

function renderReport() {
  const result = calculate(input, gas);
  render(
    <ReportView
      input={input}
      gas={gas}
      standardLabel="NFPA 2001"
      gasRefLabel="NFPA 2001"
      steps={buildCalcSteps(input, gas, result)}
      result={result}
      cylOptions={cylinderOptions(gas)}
      cylCount={3}
      cylSelectedLabel="40 L tüp"
      generatedAt="01.01.2026 12:00"
    />,
  );
}

describe('ReportView', () => {
  it('başlık ve tarih görünür', () => {
    renderReport();
    expect(screen.getByText('Gazlı Söndürme Hesap Raporu')).toBeTruthy();
    expect(screen.getByText(/01\.01\.2026 12:00/)).toBeTruthy();
  });

  it('girdi, hesap adımları, sonuç ve uyarı bölümleri var', () => {
    renderReport();
    expect(screen.getByText('1 · Girdiler')).toBeTruthy();
    expect(screen.getByText('2 · Hesap Adımları')).toBeTruthy();
    expect(screen.getByText('3 · Sonuç')).toBeTruthy();
    expect(screen.getByText('4 · Güvenlik ve Uyarılar')).toBeTruthy();
  });

  it('yasal uyarı ve tüp tablosu içerir', () => {
    renderReport();
    expect(screen.getByText(/Yasal uyarı/)).toBeTruthy();
    expect(screen.getByText('40 L tüp')).toBeTruthy();
    expect(screen.getByText(/40 L tüp × 3 adet/)).toBeTruthy();
  });

  it('CO₂ telafi girdileri ve sonucu rapora eklenir', () => {
    const co2Input: CalcInput = {
      ...input,
      gasId: 'CO2',
      standard: 'NFPA12',
      hazard: 'Surface',
      openingAreaM2: 0.5,
      ventAirflowM3Min: 10,
    };
    const result = calculate(co2Input, co2);
    render(
      <ReportView
        input={co2Input}
        gas={co2}
        standardLabel="NFPA 12"
        gasRefLabel="NFPA 12"
        steps={buildCalcSteps(co2Input, co2, result)}
        result={result}
        cylOptions={cylinderOptions(co2)}
        cylCount={2}
        cylSelectedLabel="68 L (yüksek basınç)"
        generatedAt="01.01.2026 12:00"
      />,
    );
    expect(screen.getByText('Kapatılamayan açıklık')).toBeTruthy();
    expect(screen.getByText('Kapatılamayan havalandırma')).toBeTruthy();
    expect(screen.getByText('Telafi (açıklık + havalandırma)')).toBeTruthy();
  });
});

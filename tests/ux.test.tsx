/** Kullanım kolaylığı: geri alma, sınırlar, alan uyarıları, yazdırma ve sayı biçimi. */
import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from '../src/App';
import { trText } from '../src/lib/format';
import { emptyProject, initialInput, MAX_SCENARIOS, useStore } from '../src/store/useStore';

beforeEach(() => {
  useStore.setState({
    input: { ...initialInput },
    scenarios: [],
    project: emptyProject,
    discharged: false,
    notices: [],
    undo: null,
  });
});

const field = (name: RegExp) => screen.getByLabelText<HTMLInputElement>(name);
const type = (name: RegExp, value: string) => fireEvent.change(field(name), { target: { value } });

describe('trText', () => {
  it.each([
    ['W = 98.78 kg, C %7.02.', 'W = 98,78 kg, C %7,02.'],
    ['NFPA 12 Tablo 5.3.3(b) ve §7.4', 'NFPA 12 Tablo 5.3.3(b) ve §7.4'],
    ['Tablo 7.4 · A.5.5.2 · §5.3.5.4 · v1.2.0', 'Tablo 7.4 · A.5.5.2 · §5.3.5.4 · v1.2.0'],
    ['O₂ = 20.9 × (100−C)/100', 'O₂ = 20,9 × (100−C)/100'],
  ])('%s', (text, expected) => expect(trText(text)).toBe(expected));
});

describe('geri alma', () => {
  it('sıfırlanan form geri gelir', () => {
    render(<App />);
    type(/Uzunluk L/, '17');
    fireEvent.click(screen.getByText('Formu sıfırla'));
    expect(field(/Uzunluk L/).value).toBe('10');
    fireEvent.click(screen.getByText('Geri al'));
    expect(field(/Uzunluk L/).value).toBe('17');
    expect(screen.queryByText('Geri al')).toBeNull();
  });

  it('silinen senaryo geri gelir', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Senaryoyu kaydet/ }));
    fireEvent.click(screen.getByText('Sil'));
    expect(useStore.getState().scenarios).toHaveLength(0);
    fireEvent.click(screen.getByText('Geri al'));
    expect(useStore.getState().scenarios).toHaveLength(1);
  });
});

describe('sınırlar ve uyarılar', () => {
  it('senaryo sınırında eski kayıt silinmez, kaydetme kapanır', () => {
    render(<App />);
    const save = screen.getByRole<HTMLButtonElement>('button', { name: /Senaryoyu kaydet/ });
    for (let i = 0; i < MAX_SCENARIOS; i++) act(() => useStore.getState().addScenario());
    const first = useStore.getState().scenarios[0];
    act(() => useStore.getState().addScenario());
    expect(useStore.getState().scenarios).toHaveLength(MAX_SCENARIOS);
    expect(useStore.getState().scenarios[0]).toBe(first);
    expect(save.disabled).toBe(true);
    expect(screen.getByText(/senaryo sınırına ulaşıldı/)).toBeTruthy();
  });

  it.each(['0', '-5'])('ölçü %s ise ilgili alan işaretlenir', (value) => {
    render(<App />);
    type(/Uzunluk L/, value);
    expect(field(/Uzunluk L/).getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toMatch(/Uzunluk L.*büyük olmalı/);
  });

  it('alışılmadık ölçü uyarılır ama hesap sürer', () => {
    render(<App />);
    type(/Uzunluk L/, '99999');
    expect(screen.getByText(/Alışılmadık büyüklükte/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('en yüksek sıcaklık en düşükten küçükse alanı işaretlenir', () => {
    render(<App />);
    type(/En yüksek sıcaklık/, '10');
    expect(field(/En yüksek sıcaklık/).getAttribute('aria-invalid')).toBe('true');
  });
});

describe('sonuç ve yazdırma', () => {
  it('güvenlik durumu başlıkta yazar', () => {
    render(<App />);
    expect(screen.getByText('İnsan güvenliği: önlem gerekli')).toBeTruthy();
    type(/Tüp başına dolum/, '32,93');
    expect(screen.getByText('İnsan güvenliği: gaz sınırların içinde')).toBeTruthy();
  });

  it('tarayıcının yazdırma komutunda rapor hazırlanır, sonra kalkar', () => {
    render(<App />);
    act(() => void window.dispatchEvent(new Event('beforeprint')));
    expect(screen.getByText('Gazlı Söndürme Hesap Raporu')).toBeTruthy();
    act(() => void window.dispatchEvent(new Event('afterprint')));
    expect(screen.queryByText('Gazlı Söndürme Hesap Raporu')).toBeNull();
  });
});

describe('proje ve karşılaştırma', () => {
  it('proje bilgisi rapora yazılır, senaryolar tabloda karşılaştırılır', () => {
    render(<App />);
    fireEvent.change(field(/Proje adı/), { target: { value: 'Trafo Merkezi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Senaryoyu kaydet' }));
    type(/Uzunluk L/, '17');
    const rows = screen.getAllByRole('row').filter((r) => /Şu anki giriş|10×6×3m/.test(r.textContent ?? ''));
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/167,92 kg.*4 × 40 L tüp/),
      expect.stringMatching(/98,78 kg.*3 × 40 L tüp/),
    ]);
    act(() => void window.dispatchEvent(new Event('beforeprint')));
    const report = document.querySelector('.report')!;
    expect(report.textContent).toMatch(/Trafo Merkezi/);
    expect(report.textContent).toMatch(/Senaryo karşılaştırması/);
  });
});

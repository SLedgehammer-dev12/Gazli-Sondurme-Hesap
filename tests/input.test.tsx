/** Sessiz yanlış hesap üretebilen girdi yolları: sayı ayrıştırma, sınırlar, eski kayıtlar. */
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import App from '../src/App';
import { calculate, type CalcInput, type StandardId } from '../src/lib/calc';
import { parseDecimal } from '../src/lib/parse';
import { gasList } from '../src/data/validate';
import { sanitizeInput } from '../src/store/sanitize';
import { initialInput, useStore } from '../src/store/useStore';

beforeEach(() => {
  useStore.setState({
    input: { ...initialInput },
    rooms: [{ id: 1, name: 'Mahal 1', input: { ...initialInput } }],
    activeRoom: 1,
    scenarios: [],
    discharged: false,
    notices: [],
  });
});

const field = (name: RegExp) => screen.getByLabelText<HTMLInputElement>(name);
const type = (name: RegExp, value: string) => fireEvent.change(field(name), { target: { value } });

describe('parseDecimal', () => {
  it.each([
    ['3,5', 3.5],
    ['3.5', 3.5],
    ['0,125', 0.125],
    ['0.125', 0.125],
    ['1,125', 1.125],
    ['-5', -5],
    [' 12 ', 12],
    ['10.', 10],
    [',5', 0.5],
  ])('%s → %s', (text, value) => expect(parseDecimal(text)).toEqual({ kind: 'ok', value }));

  it.each(['1.000', '12.500', '1.234,5', '3abc', '1,2,3', '1e3', '--2', ','])('%s reddedilir', (text) =>
    expect(parseDecimal(text).kind).toBe('invalid'),
  );
  it('boş metin ayrı bildirilir', () => expect(parseDecimal('  ').kind).toBe('empty'));
});

describe('sayı alanı', () => {
  it('virgüllü yükseklik doğru hesaplanır (3,5 → 210 m³)', () => {
    render(<App />);
    type(/Yükseklik H/, '3,5');
    expect(field(/Yükseklik H/).value).toBe('3,5');
    expect(screen.getByText('210 m³')).toBeTruthy();
  });

  it('okunamayan değerde eski sonuç gösterilmez; düzeltilince geri gelir', () => {
    render(<App />);
    type(/Rakım/, '1.000');
    expect(screen.getByRole('alert').textContent).toMatch(/Rakım.*1000 veya 1,000/);
    expect(screen.queryByText('180 m³')).toBeNull();
    type(/Rakım/, '1000');
    expect(screen.getByText('180 m³')).toBeTruthy();
  });

  it('form sıfırlanınca geçersiz metin temizlenir', () => {
    render(<App />);
    type(/Uzunluk L/, 'abc');
    fireEvent.click(screen.getByText('Formu sıfırla'));
    expect(field(/Uzunluk L/).value).toBe('10');
    expect(screen.getByText('180 m³')).toBeTruthy();
  });

  it('geçersiz alan ekrandan kalkınca hatası da kalkar', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: /NFPA 12/ }));
    type(/Havalandırma debisi/, 'x');
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /EN 15004/ }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('konsantrasyon alanı boşaltılınca tablo değeri kullanılır', () => {
    render(<App />);
    type(/Tasarım konsantrasyonu/, '9,5');
    expect(useStore.getState().input.customC).toBe(9.5);
    type(/Tasarım konsantrasyonu/, '');
    expect(useStore.getState().input.customC).toBeUndefined();
    fireEvent.blur(field(/Tasarım konsantrasyonu/));
    expect(field(/Tasarım konsantrasyonu/).value).toBe('7');
  });
});

describe('hesap girdi sınırları', () => {
  const gas = gasList.find((g) => g.id === 'HFC-227ea')!;
  const co2 = gasList.find((g) => g.id === 'CO2')!;
  const calc = (o: Partial<CalcInput>) => () => calculate({ ...initialInput, ...o }, gas);

  it('geçirimsiz hacim mahali aşarsa 0 kg yerine hata verir', () => {
    expect(calc({ deductM3: 180 })).toThrow(/Net hacim/);
    expect(calc({ deductM3: 500 })).toThrow(/Net hacim/);
  });
  it('geçersiz boşluk yüksekliği hata verir', () => {
    expect(calc({ floorVoid: { heightM: -1, protected: true } })).toThrow(/döşeme/);
    expect(calc({ ceilingVoid: { heightM: NaN, protected: true } })).toThrow(/tavan/);
  });
  it('açıklık kotu mahalden yüksek olamaz', () => {
    const o: CalcInput = { ...initialInput, gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface' };
    expect(() => calculate({ ...o, openingAreaM2: 0.5, openingHeightM: 9 }, co2)).toThrow(/Açıklık kotu/);
  });
  it('gaz standart kapsamında değilse hata verir', () => {
    const blend = gasList.find((g) => g.id === 'HCFC-Blend-A')!;
    expect(() => calculate({ ...initialInput, standard: 'EN15004', hazard: 'B' }, blend)).toThrow(/tanımlı değil/);
  });
});

describe('kayıtlı veri', () => {
  it('geçerli kayıt değişmez, uyarı üretmez', () => {
    expect(sanitizeInput(initialInput, initialInput)).toEqual({ input: initialInput, warnings: [] });
  });
  it('bilinmeyen gaz sessizce değiştirilmez', () => {
    const r = sanitizeInput({ ...initialInput, gasId: 'OLD' }, initialInput);
    expect(r.warnings.join()).toMatch(/OLD/);
  });
  it('ISO 6183 kaydı NFPA 12 olarak ve bildirimle açılır', () => {
    const r = sanitizeInput({ ...initialInput, standard: 'ISO6183', gasId: 'CO2', hazard: 'Deep' }, initialInput);
    expect(r.input).toMatchObject({ standard: 'NFPA12', gasId: 'CO2', hazard: 'Deep' });
    expect(r.warnings).toHaveLength(1);
  });
  it('null sayı varsayılana döner ve bildirilir', () => {
    const r = sanitizeInput({ ...initialInput, H: null as unknown as number }, initialInput);
    expect(r.input.H).toBe(3);
    expect(r.warnings).toHaveLength(1);
  });
  it('eski senaryo yüklenince bildirim görünür', () => {
    const input: CalcInput = { ...initialInput, standard: 'ISO6183', gasId: 'CO2', hazard: 'Surface' };
    useStore.setState({ scenarios: [{ id: 1, label: 'eski', input }] });
    render(<App />);
    fireEvent.click(screen.getByText('Yükle'));
    expect(screen.getByText(/ISO 6183 seçeneği kaldırıldı/)).toBeTruthy();
    expect(screen.getAllByText(/144 kg/).length).toBeGreaterThan(0);
  });
  it('setStandard tehlike sınıfını uyumlu tutar, bilinmeyen standardı yok sayar', () => {
    useStore.getState().setStandard('NFPA12');
    expect(useStore.getState().input).toMatchObject({ gasId: 'CO2', hazard: 'Surface' });
    useStore.getState().setStandard('X' as StandardId);
    expect(useStore.getState().input.standard).toBe('NFPA12');
  });
});

describe('gerçek dolum ve en yüksek sıcaklık', () => {
  it('tüp tam doluysa uyarır, gerçek dolum girilince güvenli görünür', () => {
    render(<App />);
    expect(screen.getByText('%10,15')).toBeTruthy(); // 3 × 46 kg, 40 °C: x = 138·0.14742/180
    expect(screen.getByText(/DİKKAT: En yüksek sıcaklıkta \(40 °C\)/)).toBeTruthy();
    type(/Tüp başına dolum/, '32,93');
    expect(screen.getByText('%7,49')).toBeTruthy();
    expect(screen.queryByText(/DİKKAT: En yüksek/)).toBeNull();
  });

  it('dolum tüp kapasitesini aşamaz; tüp değişince dolum sıfırlanır', () => {
    render(<App />);
    type(/Tüp başına dolum/, '50');
    expect(screen.getAllByRole('alert').some((x) => /aşamaz/.test(x.textContent ?? ''))).toBe(true);
    useStore.getState().set({ cylinderId: '80L' });
    expect(useStore.getState().input.fillKg).toBeUndefined();
  });

  it('dolum alanı aşım hatasında da düzeltilebilir', () => {
    render(<App />);
    type(/Tüp başına dolum/, '50');
    type(/Tüp başına dolum/, '40');
    expect(screen.getByText('98,78 kg')).toBeTruthy();
  });

  it('en yüksek sıcaklığı olmayan eski kayıt bildirilir', () => {
    const old: Partial<CalcInput> = { ...initialInput, tempC: 45 };
    delete old.maxTempC;
    const r = sanitizeInput(old, initialInput);
    expect(r.input.maxTempC).toBe(45);
    expect(r.warnings.join()).toMatch(/en yüksek sıcaklığı/);
  });
});

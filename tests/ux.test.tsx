/** Kullanım kolaylığı: geri alma, sınırlar, alan uyarıları, yazdırma ve sayı biçimi. */
import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from '../src/App';
import { trText } from '../src/lib/format';
import { parseProject, serializeProject } from '../src/store/projectFile';
import { projectBanks } from '../src/lib/banks';
import { currentRooms, emptyProject, initialInput, MAX_SCENARIOS, useStore } from '../src/store/useStore';

beforeEach(() => {
  useStore.setState({
    input: { ...initialInput },
    rooms: [{ id: 1, name: 'Mahal 1', input: { ...initialInput } }],
    activeRoom: 1,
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

describe('birden çok mahal', () => {
  it('yeni mahal kopya olarak açılır, mahaller kendi girdisini korur', () => {
    render(<App />);
    fireEvent.click(screen.getByText('+ Mahal ekle'));
    type(/Uzunluk L/, '17');
    fireEvent.click(screen.getByRole('button', { name: 'Mahal 1' }));
    expect(field(/Uzunluk L/).value).toBe('10');
    fireEvent.click(screen.getByRole('button', { name: 'Mahal 2' }));
    expect(field(/Uzunluk L/).value).toBe('17');
    const { totals } = projectBanks(currentRooms(useStore.getState()));
    expect(totals).toEqual([expect.objectContaining({ main: 7, reserve: 0 })]);
  });

  it('silinen mahal geri alınır', () => {
    render(<App />);
    fireEvent.click(screen.getByText('+ Mahal ekle'));
    type(/Uzunluk L/, '17');
    fireEvent.click(screen.getByText('Bu mahali sil'));
    expect(useStore.getState().rooms).toHaveLength(1);
    fireEvent.click(screen.getByText('Geri al'));
    expect(field(/Uzunluk L/).value).toBe('17');
    expect(useStore.getState().rooms).toHaveLength(2);
  });

  it('rapor bütün mahalleri ve toplamı içerir', () => {
    render(<App />);
    fireEvent.click(screen.getByText('+ Mahal ekle'));
    act(() => void window.dispatchEvent(new Event('beforeprint')));
    expect(document.querySelectorAll('.report')).toHaveLength(3);
    expect(document.querySelector('.report')!.textContent).toMatch(/Toplam tüp/);
  });
});

describe('proje dosyası', () => {
  const data = () => {
    const s = useStore.getState();
    return {
      project: { ...emptyProject, name: 'P1' },
      rooms: currentRooms(s),
      activeRoom: 1,
      scenarios: s.scenarios,
      reserve: s.reserve,
    };
  };

  it('kaydedilen dosya aynı içerikle açılır', () => {
    useStore.getState().addRoom();
    useStore.getState().set({ L: 17 });
    const json = serializeProject({ ...data(), activeRoom: 2 });
    useStore.getState().newProject();
    expect(useStore.getState().openProject(json)).toBeNull();
    const s = useStore.getState();
    expect(s.project.name).toBe('P1');
    expect(s.input.L).toBe(17);
    expect(s.rooms).toHaveLength(2);
    expect(s.notices).toEqual([]);
  });

  it.each(['{', '[]', '{"format":"x"}', '{"format":"gazli-sondurme-proje","version":1,"rooms":[]}'])(
    'geçersiz dosya formu değiştirmez: %s',
    (json) => {
      const before = useStore.getState().input;
      expect(useStore.getState().openProject(json)).toMatch(/dosya/i);
      expect(useStore.getState().input).toBe(before);
    },
  );

  it('bozuk alanlar bildirilerek düzeltilir', () => {
    const raw = JSON.parse(serializeProject(data())) as { rooms: { input: Record<string, unknown> }[] };
    Object.assign(raw.rooms[0].input, { L: 'x', occupied: 'hayır', floorVoid: { heightM: 'a' }, customC: {} });
    const r = parseProject(JSON.stringify(raw), initialInput);
    if (!r.ok) throw new Error(r.error);
    expect(r.data.rooms[0].input).toMatchObject({ L: 10, occupied: true });
    expect(r.data.rooms[0].input.floorVoid).toBeUndefined();
    expect(r.warnings).toHaveLength(4);
  });
});

describe('yakıt, tutma süresi ve mevzuat alanları', () => {
  const select = (name: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText<HTMLSelectElement>(name), { target: { value } });

  it('inertlemede yakıt seçilince sonuç gelir, sınıf değişince yakıt sıfırlanır', () => {
    render(<App />);
    select(/Tehlike sınıfı/, 'B-inert');
    expect(screen.getByRole('alert').textContent).toMatch(/Yanıcı maddeyi seçin/);
    fireEvent.change(screen.getByRole('combobox', { name: /^Yanıcı madde/ }), { target: { value: 'propan' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(useStore.getState().input.fuel).toBe('propan');
    select(/Tehlike sınıfı/, 'A-yuzey');
    expect(useStore.getState().input.fuel).toBeUndefined();
  });

  it('480 V kutusu C değerini ister', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('checkbox', { name: /480 V/ }));
    expect(screen.getByRole('alert').textContent).toMatch(/480 V/);
  });

  it('yetersiz tutma süresi sonuç kartında görünür', () => {
    render(<App />);
    type(/Korunan en yüksek nokta/, '2,2');
    expect(screen.getByText(/izin verilen eşdeğer kaçak alanı en çok/)).toBeTruthy();
    type(/Ölçülen eşdeğer kaçak/, '5000');
    expect(screen.getAllByText(/Tahmini tutma süresi/).length).toBeGreaterThan(1);
    expect(screen.getByText(/Sızıntı kontrolü en geç 6 ayda bir/)).toBeTruthy();
  });

  it('dosyadaki bozuk yeni alanlar temizlenir', () => {
    const bad = {
      ...initialInput,
      hazard: 'B',
      fuel: 'yok-boyle',
      airMixing: 'x',
      leakAreaCm2: null,
      enclosurePa: 'a',
    };
    const file = JSON.stringify({
      format: 'gazli-sondurme-proje',
      version: 1,
      rooms: [{ id: 1, name: 'M', input: bad }],
      activeRoom: 1,
    });
    const parsed = parseProject(file, initialInput);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.data.rooms[0].input).toMatchObject({ fuel: 'diger' });
    expect(parsed.data.rooms[0].input.airMixing).toBeUndefined();
    expect(parsed.data.rooms[0].input.enclosurePa).toBeUndefined();
    expect(parsed.warnings.join()).toMatch(/yakıt.*tanınmadı/);
  });
});

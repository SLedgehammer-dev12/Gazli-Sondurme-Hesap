/** v1.4.0: inert gaz tahliyesi, L biçimli mahal, ortak tüp grubu ve yedek. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../src/App';
import { calculate, inertVentAreaM2, type CalcInput } from '../src/lib/calc';
import { bankCountFor, projectBanks } from '../src/lib/banks';
import { inputForGas } from '../src/components/GasComparison';
import { planDxf } from '../src/lib/dxf';
import { planGeometry } from '../src/lib/plan';
import { projectCsv } from '../src/lib/csv';
import { evaluate, findGas } from '../src/lib/evaluate';
import { buildPipePlan, inCorner, roomNozzles } from '../src/lib/scene/geometry';
import { roomLayout, withoutCorner } from '../src/lib/scene/layout';
import { parseProject, serializeProject, type Room } from '../src/store/projectFile';
import { currentRooms, emptyProject, initialInput, useStore } from '../src/store/useStore';

const inert: CalcInput = { ...initialInput, gasId: 'IG-55', maxTempC: 20 };
const room = (id: number, input: Partial<CalcInput>, bank?: Room['bank']): Room => ({
  id,
  name: `M${id}`,
  input: { ...initialInput, ...input },
  bank,
});

beforeEach(() => {
  useStore.getState().newProject();
  useStore.getState().dismissUndo();
});
afterEach(cleanup);

describe('inert gaz tahliye alanı', () => {
  it('FIA kılavuzunun IG-55 örneğini verir (6,74 kg/s, 500 Pa, %45,2)', () => {
    const k = findGas('IG-55').inertVolume!;
    expect(inertVentAreaM2(6.7389, k.k1 + k.k2 * 20, 45.2, 20, 500)).toBeCloseTo(0.243, 2);
  });

  it('IG-100 örneğinin altında kalmaz (5 °C, 250 Pa, %40,3)', () => {
    // Kılavuz karışımın yoğunluğunu kullanır; burada havadan hafif karışımda hava alındığı için sonuç biraz büyüktür.
    const k = findGas('IG-100').inertVolume!;
    const S = k.k1 + k.k2 * 5;
    const air = 1 / (1.205 * (293.15 / 278.15));
    const mixture = (40.3 / S + 59.7 / air) / 100;
    const flow = (0.803 / S) * Math.sqrt(250 / mixture);
    const area = inertVentAreaM2(flow, S, 40.3, 5, 250);
    expect(area).toBeGreaterThanOrEqual(0.803);
    expect(area).toBeLessThan(0.803 * 1.03);
  });

  it('dört kat dayanım alanı yarıya indirir, rakım büyütür', () => {
    const a = inertVentAreaM2(5, 0.7, 40, 20, 250);
    expect(inertVentAreaM2(5, 0.7, 40, 20, 1000)).toBeCloseTo(a / 2, 6);
    expect(inertVentAreaM2(5, 0.7, 40, 20, 250, 0.81)).toBeCloseTo(a / 0.9, 6);
  });

  it('yalnız dayanım ve en yüksek debi birlikte girilince hesaplanır', () => {
    const gas = findGas('IG-55');
    expect(calculate({ ...inert, enclosurePa: 500 }, gas, 20).ventBasis).toBe('sematik');
    const r = calculate({ ...inert, enclosurePa: 500, peakFlowPct: 3 }, gas, 20);
    expect(r.ventBasis).toBe('debi');
    const kg = r.achieved!.installed / (gas.inertVolume!.k1 + gas.inertVolume!.k2 * 20);
    expect(r.peakFlowKgS).toBeCloseTo(kg * 0.03, 2);
    const hot = calculate({ ...inert, maxTempC: 40, enclosurePa: 500, peakFlowPct: 3 }, gas, 20);
    expect(hot.ventAreaM2!).toBeGreaterThan(r.ventAreaM2!);
  });

  it('halokarbonda inert alanları kullanılmaz', () => {
    const r = calculate({ ...initialInput, enclosurePa: 500, peakFlowPct: 3 }, findGas('HFC-227ea'));
    expect(r.ventBasis).toBe('sematik');
  });
});

describe('başka gazda gizli kalan alanlar', () => {
  it('CO₂ açıklık kotu halokarbon hesabını, korunan yükseklik CO₂ hesabını engellemez', () => {
    expect(evaluate({ ...initialInput, openingAreaM2: 1, openingHeightM: 9 }).ok).toBe(true);
    const co2: CalcInput = { ...initialInput, gasId: 'CO2', standard: 'NFPA12', hazard: 'Surface', occupied: false };
    expect(evaluate({ ...co2, protectedHeightM: 9 }).ok).toBe(true);
    expect(evaluate({ ...co2, openingAreaM2: 1, openingHeightM: 9 }).ok).toBe(false);
  });

  it('sıfır tutma süresi hata verir', () => {
    expect(evaluate({ ...initialInput, holdTimeMin: 0, protectedHeightM: 2 }).ok).toBe(false);
  });
});

describe('L biçimli mahal', () => {
  const l: CalcInput = { ...initialInput, notch: { l: 4, w: 2 } };

  it('eksik köşe mahalden ve korunan boşluklardan çıkarılır', () => {
    const ev = evaluate({ ...l, floorVoid: { heightM: 0.5, protected: true } });
    expect(ev.ok && ev.result.vBreakdown).toEqual({ room: 156, floor: 26, ceil: 0 });
    const same = evaluate({ ...initialInput, L: 52 / 6 });
    const plain = evaluate(l);
    expect(ev.ok && plain.ok && same.ok && plain.needed).toBeCloseTo((same as { needed: number }).needed, 1);
  });

  it.each([
    { l: 10, w: 2 },
    { l: 4, w: 6 },
    { l: 0, w: 2 },
    { l: -1, w: 2 },
  ])('geçersiz köşe %o hesaplanmaz', (notch) => {
    expect(evaluate({ ...initialInput, notch }).ok).toBe(false);
  });

  it.each([
    [10, 6, { l: 4, w: 2 }],
    [30, 20, { l: 12, w: 14 }],
    [8, 9, { l: 7, w: 8 }],
  ])('3D: nozul, boru ve donanım köşeye girmez (%d × %d)', (L, W, c) => {
    const { nozzles, mainZ } = roomNozzles(L, W, c, 30, 6);
    expect(nozzles.filter(([x, z]) => inCorner(x, z, L, W, c))).toEqual([]);
    const pipes = buildPipePlan({
      riserX: -L / 2 - 0.3,
      manifoldY: 1,
      layers: [{ on: true, ceilingY: 3, nozzles, levels: [2.7] }],
      mainZ,
    });
    for (const { a, b } of pipes) {
      for (let t = 0; t <= 1; t += 0.05) {
        expect(inCorner(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t, L, W, c)).toBe(false);
      }
    }
    const plan = withoutCorner(roomLayout('pano', L, W, 3), L, W, c);
    expect(plan.units.filter((u) => inCorner(u.x + plan.unitW / 2, u.z - plan.unitD / 2, L, W, c))).toEqual([]);
  });

  it('2D planda mahal ve köşe ölçüleri yazılır', () => {
    useStore.getState().set({ notch: { l: 4, w: 2 } });
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: '2D plan' }));
    const plan = screen.getByRole('img', { name: /ölçülü planı/ });
    expect([...plan.querySelectorAll('text')].map((t) => t.textContent)).toEqual(['10 m', '6 m', '4 m', '2 m']);
  });

  it('formda seçilir, sonuç ve rapor metni değişir', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText(/Mahal biçimi/), { target: { value: 'L' } });
    expect(useStore.getState().input.notch).toEqual({ l: 3.33, w: 2 });
    fireEvent.change(screen.getByLabelText(/Eksik köşenin boyu/), { target: { value: '4' } });
    expect(screen.getByText('156 m³')).toBeTruthy();
  });
});

describe('ortak tüp grubu', () => {
  it('en büyük mahale göre belirlenir, yedek kat olarak eklenir', () => {
    const rooms = [room(1, {}, 'A'), room(2, { L: 30 }, 'A'), room(3, { L: 5 })];
    const counts = rooms.map((r) => (evaluate(r.input) as { count: number }).count);
    const { shared, totals, missing } = projectBanks(rooms, 1);
    expect(shared[0]).toMatchObject({ id: 'A', count: counts[1], problem: null });
    expect(shared[0].members.map((m) => m.count)).toEqual(counts.slice(0, 2));
    expect(totals).toHaveLength(1);
    expect(totals[0]).toMatchObject({ main: counts[1] + counts[2], reserve: counts[1] + counts[2] });
    expect(missing).toEqual([]);
    // bütün tüpler küçük mahale boşalırsa derişim artar, büyük mahalde kendi değeridir
    const own = rooms.map((r) => evaluate(r.input)).map((e) => (e.ok ? e.result.achieved!.atMaxTemp : 0));
    expect(shared[0].members[0].fullC!).toBeGreaterThan(own[0]);
    expect(shared[0].members[1].fullC).toBe(own[1]);
    expect(shared[0].members[0].fullLevel).toBe('risk');
  });

  it.each([
    ['farklı gaz', { gasId: 'FK-5-1-12' }],
    ['farklı dolum', { fillKg: 30 }],
    ['hatalı mahal', { L: 0 }],
  ])('%s: grup toplama girmez', (_, second) => {
    const { shared, totals, missing } = projectBanks([room(1, {}, 'B'), room(2, second, 'B')]);
    expect(shared[0].problem).not.toBeNull();
    expect(totals).toEqual([]);
    expect(missing).toEqual(['M1', 'M2']);
  });

  it('tüp odasında grubun tamamı çizilir; geçersiz grupta mahalin kendi tüpleri', () => {
    const rooms = [room(1, {}, 'A'), room(2, { L: 30 }, 'A')];
    const own = evaluate(rooms[0].input);
    const big = evaluate(rooms[1].input);
    expect(own.ok && big.ok && bankCountFor(rooms, 1, own) === big.count).toBe(true);
    const mixed = [rooms[0], room(2, { L: 30, gasId: 'FK-5-1-12' }, 'A')];
    expect(own.ok && bankCountFor(mixed, 1, own) === own.count).toBe(true);
  });

  it('formu geçersiz mahal eski değeriyle hesaba katılmaz', () => {
    const rooms = [room(1, {}), room(2, {})];
    expect(projectBanks(rooms, 0, 2).missing).toEqual(['M2']);
    expect(projectCsv(rooms, 2)).toMatch(/M2;Formda geçersiz giriş var/);
  });

  it('özette seçilir, dosyada saklanır; bozuk değer bildirilir', () => {
    render(<App />);
    fireEvent.click(screen.getByText('+ Mahal ekle'));
    fireEvent.click(screen.getByRole('tab', { name: /Proje özeti/ }));
    const panel = screen.getByRole('tabpanel', { name: /Proje özeti/ });
    for (const n of [1, 2]) {
      fireEvent.change(within(panel).getByLabelText(`Mahal ${n} tüp grubu`), { target: { value: 'A' } });
    }
    fireEvent.change(within(panel).getByLabelText('Yedek tüp'), { target: { value: '1' } });
    expect(panel.textContent).toMatch(/Ortak grup A: \d+ tüp/);
    const s = useStore.getState();
    const json = serializeProject({
      project: emptyProject,
      rooms: currentRooms(s),
      activeRoom: 1,
      scenarios: [],
      reserve: s.reserve,
    });
    const parsed = parseProject(json, initialInput);
    expect(parsed.ok && parsed.data.rooms.map((r) => r.bank)).toEqual(['A', 'A']);
    expect(parsed.ok && parsed.data.reserve).toBe(1);
    const bad = parseProject(
      json.replace('"bank": "A"', '"bank": "Z"').replace('"reserve": 1', '"reserve": 99'),
      initialInput,
    );
    expect(bad.ok && bad.warnings.join()).toMatch(/ortak tüp grubu okunamadı/);
    expect(bad.ok && bad.data.reserve).toBe(0);
  });
});

describe('gaz karşılaştırma', () => {
  it('elle girilen değer ve dolum başka gaza taşınmaz', () => {
    const input = { ...initialInput, customC: 8, fillKg: 30 };
    expect(inputForGas(input, findGas('HFC-227ea'))).toBe(input);
    expect(inputForGas(input, findGas('FK-5-1-12'))).toMatchObject({ customC: undefined, fillKg: undefined });
  });

  it('tablodaki sonuç, gaz seçilince formda aynen çıkar', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Gaz karşılaştırma' }));
    const row = within(screen.getByRole('tabpanel', { name: 'Gaz karşılaştırma' })).getByRole('row', {
      name: /IG-541/,
    });
    const amount = row.querySelector('td')!.textContent;
    fireEvent.click(within(row).getByText('Bu gazı seç'));
    expect(useStore.getState().input.gasId).toBe('IG-541');
    expect(document.querySelector('#sec4 .kpi b')!.textContent).toBe(amount);
  });
});

describe('DXF planı', () => {
  it('kod ve değer çiftlerinden oluşur, ASCII dışı karakter içermez', () => {
    const plan = planGeometry({ ...initialInput, notch: { l: 4, w: 2 } }, '40L', 3)!;
    const dxf = planDxf(plan, 'Çığ odası ışık × 2');
    expect([...dxf].every((c) => c.charCodeAt(0) < 127)).toBe(true);
    const lines = dxf.trimEnd().split('\r\n');
    expect(lines.length % 2).toBe(0);
    expect(lines.filter((_, i) => i % 2 === 0).every((c) => /^\d+$/.test(c))).toBe(true);
    expect(dxf).toContain('Cig odasi isik x 2');
    expect(dxf.match(/\r\nCIRCLE\r\n/g)).toHaveLength(plan.nozzles.length + 3);
    expect(dxf.trimEnd().endsWith('EOF')).toBe(true);
  });

  it('geçersiz ölçüde plan yoktur', () => {
    expect(planGeometry({ ...initialInput, L: 0 }, '40L', 3)).toBeNull();
  });
});

describe('3D saydamlık ayarı', () => {
  it('döşeme ayarı yalnız korunan döşeme altı varsa çıkar', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Görünüm ayarları'));
    expect(screen.getByLabelText(/Duvar, tavan ve çatı saydamlığı/)).toBeTruthy();
    expect(screen.queryByLabelText(/döşeme saydamlığı/)).toBeNull();
    fireEvent.click(screen.getByLabelText(/Yükseltilmiş döşeme var/));
    const slider = screen.getByLabelText<HTMLInputElement>(/döşeme saydamlığı/);
    expect(slider.value).toBe('70');
    fireEvent.change(slider, { target: { value: '20' } });
    expect(slider.value).toBe('20');
    fireEvent.click(screen.getByLabelText(/Aynı sistemle korunuyor/));
    expect(screen.queryByLabelText(/döşeme saydamlığı/)).toBeNull();
    expect(screen.getByText(/işaretli olmadığı için/)).toBeTruthy();
  });
});

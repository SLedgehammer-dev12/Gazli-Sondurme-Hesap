import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { hazardText, type CalcInput, type GasDef, type StandardId } from '../lib/calc';
import { findGas } from '../lib/evaluate';
import { gasList } from '../data/validate';
import {
  emptyProject,
  MAX_ROOMS,
  MAX_SCENARIOS,
  parseProject,
  sanitizeProject,
  sanitizeReserve,
  sanitizeRooms,
  sanitizeScenarios,
  type BankId,
  type ProjectData,
  type ProjectInfo,
  type Room,
  type Scenario,
} from './projectFile';
import { ACTIVE_STANDARDS, sanitizeInput, selectionForStandard } from './sanitize';

/** Varsayılan form durumu – testlerde sıfırlama için dışa açık. */
export const initialInput: CalcInput = {
  L: 10,
  W: 6,
  H: 3,
  deductM3: 0,
  altitudeM: 0,
  tempC: 20,
  maxTempC: 40,
  occupied: true,
  wallT: 0.2,
  sealing: 'orta',
  holdTimeMin: 10,
  gasId: 'HFC-227ea',
  standard: 'NFPA2001',
  hazard: 'C-elektrik',
  openingAreaM2: 0,
  openingHeightM: 0,
  ventAirflowM3Min: 0,
};

const firstRoom = (): Room => ({ id: 1, name: 'Mahal 1', input: { ...initialInput } });

/** Tarayıcıda saklanan bölüm. `input`, seçili mahalin güncel girdisidir. */
type Saved = ProjectData & { input: CalcInput };

/** Tek adımlık geri alma: işlemden önceki proje. */
export type UndoState = Saved & { message: string };

interface State extends Saved {
  setProject: (p: Partial<ProjectInfo>) => void;
  discharged: boolean;
  /** Kayıtlı veride yapılan düzeltmeler (kullanıcıya gösterilir, saklanmaz). */
  notices: string[];
  /** Form dışarıdan yenilendiğinde artar (sıfırla / senaryo yükle / mahal değiştir). */
  formVersion: number;
  undo: UndoState | null;
  undoLast: () => void;
  dismissUndo: () => void;
  set: (p: Partial<CalcInput>) => void;
  /** Standardı değiştirir; kapsam dışı gaz/tehlikeyi geçerli değere çeker. */
  setStandard: (s: StandardId) => void;
  dismissNotices: () => void;
  reset: () => void;
  toggleDischarge: () => void;
  addScenario: () => void;
  removeScenario: (id: number) => void;
  loadScenario: (id: number) => void;
  /** Seçili mahalin kopyasıyla yeni mahal açar. */
  addRoom: () => void;
  selectRoom: (id: number) => void;
  renameRoom: (name: string) => void;
  setBank: (id: number, bank: BankId | undefined) => void;
  setReserve: (reserve: number) => void;
  /** Seçili mahali siler; son mahal silinmez. */
  removeRoom: () => void;
  newProject: () => void;
  /** Dosyadan proje açar; hata metni veya null döner. */
  openProject: (json: string) => string | null;
  gasDef: () => GasDef;
}

/** Mahal listesi, seçili mahalin formdaki güncel girdisiyle. */
export function currentRooms(s: Pick<Saved, 'rooms' | 'activeRoom' | 'input'>): Room[] {
  return s.rooms.map((r) => (r.id === s.activeRoom ? { ...r, input: s.input } : r));
}

const saved = (s: Saved): Saved => ({
  input: s.input,
  rooms: currentRooms(s),
  activeRoom: s.activeRoom,
  scenarios: s.scenarios,
  project: s.project,
  reserve: s.reserve,
});

/** Formu dışarıdan yenileyen işlemlerin ortak alanları. */
const refreshed = (s: State) => ({ discharged: false, notices: [], formVersion: s.formVersion + 1 });

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      input: { ...initialInput },
      rooms: [firstRoom()],
      activeRoom: 1,
      scenarios: [],
      project: emptyProject,
      reserve: 0,
      setProject: (p) => set((s) => ({ project: { ...s.project, ...p } })),
      discharged: false,
      notices: [],
      formVersion: 0,
      undo: null,
      undoLast: () =>
        set((s) => {
          if (!s.undo) return {};
          const { message: _message, ...before } = s.undo;
          return { ...refreshed(s), ...before, undo: null };
        }),
      dismissUndo: () => set({ undo: null }),
      set: (p) =>
        set((s) => {
          // standart/tehlike/gaz değişince manuel konsantrasyon override'ı sıfırlanır
          const clearC = p.standard !== undefined || p.hazard !== undefined || p.gasId !== undefined;
          // dolum, tüpe ve gaza özeldir
          const clearFill = p.gasId !== undefined || p.cylinderId !== undefined;
          // yakıt ve 480 V bilgisi tehlike sınıfına özeldir
          const clearFuel = p.standard !== undefined || p.hazard !== undefined;
          return {
            input: {
              ...s.input,
              ...p,
              ...(clearFuel ? { fuel: undefined, energizedAbove480V: undefined } : {}),
              ...(clearC || 'fuel' in p || 'energizedAbove480V' in p ? { customC: undefined } : {}),
              ...(clearFill ? { fillKg: undefined } : {}),
            },
          };
        }),
      setStandard: (standard) => {
        if (ACTIVE_STANDARDS.includes(standard)) get().set(selectionForStandard(standard, get().input.gasId));
      },
      dismissNotices: () => set({ notices: [] }),
      reset: () =>
        set((s) => ({
          ...refreshed(s),
          undo: { ...saved(s), message: 'Form sıfırlandı.' },
          input: { ...initialInput },
        })),
      toggleDischarge: () => set((s) => ({ discharged: !s.discharged })),
      addScenario: () =>
        set((s) => {
          // Eski kayıt sessizce silinmez; arayüz sınırda kullanıcıdan yer açmasını ister.
          if (s.scenarios.length >= MAX_SCENARIOS) return {};
          const vs = [
            s.input.floorVoid?.protected ? `döş.${s.input.floorVoid.heightM}m` : '',
            s.input.ceilingVoid?.protected ? `tav.${s.input.ceilingVoid.heightM}m` : '',
          ]
            .filter(Boolean)
            .join('+');
          return {
            scenarios: [
              ...s.scenarios,
              {
                id: Math.max(Date.now(), ...s.scenarios.map((x) => x.id + 1)),
                label: `${s.input.gasId} · ${s.input.standard} · ${hazardText(s.input)} · ${s.input.L}×${s.input.W}×${s.input.H}m${s.input.notch ? ' (L biçimli)' : ''}${vs ? ` +${vs}` : ''}`,
                input: { ...s.input },
              },
            ],
          };
        }),
      removeScenario: (id) =>
        set((s) => ({
          undo: { ...saved(s), message: 'Senaryo silindi.' },
          scenarios: s.scenarios.filter((x) => x.id !== id),
        })),
      loadScenario: (id) =>
        set((s) => {
          const found = s.scenarios.find((x) => x.id === id);
          if (!found) return {};
          const { input, warnings } = sanitizeInput(found.input, initialInput);
          return {
            ...refreshed(s),
            undo: { ...saved(s), message: 'Senaryo forma yüklendi.' },
            input,
            notices: warnings,
          };
        }),
      addRoom: () =>
        set((s) => {
          if (s.rooms.length >= MAX_ROOMS) return {};
          const id = Math.max(...s.rooms.map((r) => r.id)) + 1;
          const names = new Set(s.rooms.map((r) => r.name));
          let n = s.rooms.length + 1;
          while (names.has(`Mahal ${n}`)) n++;
          const input = { ...s.input };
          return {
            ...refreshed(s),
            rooms: [...currentRooms(s), { id, name: `Mahal ${n}`, input }],
            activeRoom: id,
            input,
          };
        }),
      selectRoom: (id) =>
        set((s) => {
          const room = s.rooms.find((r) => r.id === id);
          if (!room || id === s.activeRoom) return {};
          return { ...refreshed(s), rooms: currentRooms(s), activeRoom: id, input: room.input };
        }),
      renameRoom: (name) =>
        set((s) => ({ rooms: s.rooms.map((r) => (r.id === s.activeRoom ? { ...r, name: name.slice(0, 120) } : r)) })),
      setBank: (id, bank) => set((s) => ({ rooms: s.rooms.map((r) => (r.id === id ? { ...r, bank } : r)) })),
      setReserve: (reserve) => set({ reserve }),
      removeRoom: () =>
        set((s) => {
          if (s.rooms.length < 2) return {};
          const i = s.rooms.findIndex((r) => r.id === s.activeRoom);
          const rooms = s.rooms.filter((r) => r.id !== s.activeRoom);
          const next = rooms[Math.max(0, i - 1)];
          return {
            ...refreshed(s),
            undo: { ...saved(s), message: `${s.rooms[i].name || 'Mahal'} silindi.` },
            rooms,
            activeRoom: next.id,
            input: next.input,
          };
        }),
      newProject: () =>
        set((s) => {
          const room = firstRoom();
          return {
            ...refreshed(s),
            undo: { ...saved(s), message: 'Yeni proje açıldı.' },
            project: emptyProject,
            reserve: 0,
            scenarios: [],
            rooms: [room],
            activeRoom: room.id,
            input: room.input,
          };
        }),
      openProject: (json) => {
        const parsed = parseProject(json, initialInput);
        if (!parsed.ok) return parsed.error;
        const { data, warnings } = parsed;
        set((s) => ({
          ...refreshed(s),
          undo: { ...saved(s), message: 'Proje dosyası açıldı.' },
          ...data,
          input: data.rooms.find((r) => r.id === data.activeRoom)!.input,
          notices: warnings,
        }));
        return null;
      },
      gasDef: () => findGas(get().input.gasId),
    }),
    {
      name: 'gazli-sondurme-hesap-v1',
      version: 1,
      // Sürüm 0 kayıtları da merge içinde doğrulanır; alan yapısı aynıdır.
      migrate: (persisted) => persisted as Saved,
      partialize: (s): Saved => saved(s),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Saved>;
        const { input, warnings } = sanitizeInput(p.input ?? {}, initialInput);
        // 1.1.0 ve öncesinde mahal listesi yoktur: formdaki girdi ilk mahal olur.
        const restored = sanitizeRooms(p.rooms, initialInput).rooms;
        const index = Array.isArray(p.rooms) ? p.rooms.findIndex((r) => r?.id === p.activeRoom) : -1;
        const rooms = restored.length > 0 ? restored : [{ ...firstRoom(), input }];
        return {
          ...current,
          input,
          notices: warnings,
          rooms,
          activeRoom: (rooms[index] ?? rooms[0]).id,
          scenarios: sanitizeScenarios(p.scenarios),
          project: sanitizeProject(p.project),
          reserve: sanitizeReserve(p.reserve),
        };
      },
    },
  ),
);

export { gasList, emptyProject, MAX_ROOMS, MAX_SCENARIOS };
export type { ProjectInfo, Room, Scenario };

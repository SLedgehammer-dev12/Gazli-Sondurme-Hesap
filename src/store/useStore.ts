import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { hazardLabel, type CalcInput, type GasDef, type StandardId } from '../lib/calc';
import { gasList } from '../data/validate';
import { ACTIVE_STANDARDS, sanitizeInput, selectionForStandard } from './sanitize';

export interface Scenario {
  id: number;
  label: string;
  input: CalcInput;
}

/** Rapor başlığı bilgisi; hesaba girmez. */
export interface ProjectInfo {
  name: string;
  client: string;
  preparedBy: string;
  revision: string;
}

export const emptyProject: ProjectInfo = { name: '', client: '', preparedBy: '', revision: '' };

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

/** Tek adımlık geri alma: işlemden önceki form ve senaryolar. */
export interface UndoState {
  message: string;
  input: CalcInput;
  scenarios: Scenario[];
}

export const MAX_SCENARIOS = 6;

interface State {
  input: CalcInput;
  scenarios: Scenario[];
  project: ProjectInfo;
  setProject: (p: Partial<ProjectInfo>) => void;
  discharged: boolean;
  /** Kayıtlı veride yapılan düzeltmeler (kullanıcıya gösterilir, saklanmaz). */
  notices: string[];
  /** Form dışarıdan yenilendiğinde artar (sıfırla / senaryo yükle). */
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
  gasDef: () => GasDef;
}

/** Tarayıcıda saklanan bölüm. */
type Saved = Pick<State, 'input' | 'scenarios' | 'project'>;

function sanitizeProject(raw: unknown): ProjectInfo {
  const r = (raw ?? {}) as Record<string, unknown>;
  const text = (key: keyof ProjectInfo) => (typeof r[key] === 'string' ? r[key].slice(0, 120) : '');
  return { name: text('name'), client: text('client'), preparedBy: text('preparedBy'), revision: text('revision') };
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      input: { ...initialInput },
      scenarios: [],
      project: emptyProject,
      setProject: (p) => set((s) => ({ project: { ...s.project, ...p } })),
      discharged: false,
      notices: [],
      formVersion: 0,
      undo: null,
      undoLast: () =>
        set((s) =>
          s.undo
            ? {
                input: s.undo.input,
                scenarios: s.undo.scenarios,
                undo: null,
                notices: [],
                formVersion: s.formVersion + 1,
              }
            : {},
        ),
      dismissUndo: () => set({ undo: null }),
      set: (p) =>
        set((s) => {
          // standart/tehlike/gaz değişince manuel konsantrasyon override'ı sıfırlanır
          const clearC = p.standard !== undefined || p.hazard !== undefined || p.gasId !== undefined;
          // dolum, tüpe ve gaza özeldir
          const clearFill = p.gasId !== undefined || p.cylinderId !== undefined;
          return {
            input: {
              ...s.input,
              ...p,
              ...(clearC ? { customC: undefined } : {}),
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
          undo: { message: 'Form sıfırlandı.', input: s.input, scenarios: s.scenarios },
          input: { ...initialInput },
          discharged: false,
          notices: [],
          formVersion: s.formVersion + 1,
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
                id: Date.now(),
                label: `${s.input.gasId} · ${s.input.standard} · ${hazardLabel(s.input.standard, s.input.hazard)} · ${s.input.L}×${s.input.W}×${s.input.H}m${vs ? ` +${vs}` : ''}`,
                input: { ...s.input },
              },
            ],
          };
        }),
      removeScenario: (id) =>
        set((s) => ({
          undo: { message: 'Senaryo silindi.', input: s.input, scenarios: s.scenarios },
          scenarios: s.scenarios.filter((x) => x.id !== id),
        })),
      loadScenario: (id) =>
        set((s) => {
          const found = s.scenarios.find((x) => x.id === id);
          if (!found) return {};
          const { input, warnings } = sanitizeInput(found.input, initialInput);
          return {
            undo: { message: 'Senaryo forma yüklendi.', input: s.input, scenarios: s.scenarios },
            input,
            notices: warnings,
            formVersion: s.formVersion + 1,
          };
        }),
      gasDef: () => {
        const { gasId } = get().input;
        const gas = gasList.find((g) => g.id === gasId);
        if (!gas) throw new Error(`Bilinmeyen gaz: ${gasId}`);
        return gas;
      },
    }),
    {
      name: 'gazli-sondurme-hesap-v1',
      version: 1,
      // Sürüm 0 kayıtları da merge içinde doğrulanır; alan yapısı aynıdır.
      migrate: (persisted) => persisted as Saved,
      partialize: (s): Saved => ({ input: s.input, scenarios: s.scenarios, project: s.project }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Saved>;
        const { input, warnings } = sanitizeInput(p.input ?? {}, initialInput);
        return {
          ...current,
          input,
          notices: warnings,
          scenarios: Array.isArray(p.scenarios) ? p.scenarios : [],
          project: sanitizeProject(p.project),
        };
      },
    },
  ),
);

export { gasList };

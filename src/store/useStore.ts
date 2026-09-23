import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { hazardLabel, type CalcInput, type GasDef } from '../lib/calc';
import { gasList } from '../data/validate';

export interface Scenario {
  id: number;
  label: string;
  input: CalcInput;
}

/** Varsayılan form durumu – testlerde sıfırlama için dışa açık. */
export const initialInput: CalcInput = {
  L: 10,
  W: 6,
  H: 3,
  deductM3: 0,
  altitudeM: 0,
  tempC: 20,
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

interface State {
  input: CalcInput;
  scenarios: Scenario[];
  discharged: boolean;
  set: (p: Partial<CalcInput>) => void;
  reset: () => void;
  toggleDischarge: () => void;
  addScenario: () => void;
  removeScenario: (id: number) => void;
  loadScenario: (id: number) => void;
  gasDef: () => GasDef;
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      input: { ...initialInput },
      scenarios: [],
      discharged: false,
      set: (p) =>
        set((s) => {
          // standart/tehlike/gaz değişince manuel konsantrasyon override'ı sıfırlanır
          const clearC = p.standard !== undefined || p.hazard !== undefined || p.gasId !== undefined;
          return { input: { ...s.input, ...p, ...(clearC ? { customC: undefined } : {}) } };
        }),
      reset: () => set({ input: { ...initialInput }, discharged: false }),
      toggleDischarge: () => set((s) => ({ discharged: !s.discharged })),
      addScenario: () =>
        set((s) => {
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
            ].slice(-6),
          };
        }),
      removeScenario: (id) => set((s) => ({ scenarios: s.scenarios.filter((x) => x.id !== id) })),
      loadScenario: (id) =>
        set((s) => {
          const found = s.scenarios.find((x) => x.id === id);
          return found ? { input: { ...found.input } } : {};
        }),
      gasDef: () => gasList.find((g) => g.id === get().input.gasId) ?? gasList[0],
    }),
    {
      name: 'gazli-sondurme-hesap-v1',
      partialize: (s) => ({ input: s.input, scenarios: s.scenarios }),
    },
  ),
);

export { gasList };

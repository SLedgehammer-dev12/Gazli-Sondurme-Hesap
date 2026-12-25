import { calculate, type SafetyLevel } from './calc';
import { evaluate, type Evaluation, type OkEvaluation } from './evaluate';
import type { BankId, Room } from '../store/projectFile';

export interface BankMember {
  room: Room;
  /** Bu mahalde açılması gereken tüp sayısı. */
  count: number;
  /** Grubun bütün tüpleri bu mahale boşalırsa en yüksek sıcaklıktaki konsantrasyon (%); CO₂'de null. */
  fullC: number | null;
  /** O durumda insan güvenliği. */
  fullLevel: SafetyLevel | null;
}

/** Yön vanalarıyla birden çok mahale hizmet eden tüp grubu. */
export interface SharedBank {
  id: BankId;
  members: BankMember[];
  /** Ana tüp sayısı: en çok tüp isteyen mahalinki. */
  count: number;
  /** Grup kurulamıyorsa nedeni; bu durumda tüpleri toplama girmez. */
  problem: string | null;
}

export interface CylinderTotal {
  key: string;
  ev: OkEvaluation;
  main: number;
  reserve: number;
}

export interface ProjectBanks {
  shared: SharedBank[];
  totals: CylinderTotal[];
  /** Toplama girmeyen mahaller. */
  missing: string[];
}

const cylinderKey = (ev: OkEvaluation) => `${ev.gas.id}|${ev.cylinder.id}|${ev.fill}`;
const nameOf = (r: Room) => r.name || 'Adsız mahal';

/**
 * Projedeki tüp ihtiyacı. Ortak grupta miktar en büyük tek tehlikeye göre belirlenir
 * (NFPA 2001 §5.1.1.1, NFPA 12 §4.6.1, ISO 14520-1 §6.2.1.1); yedek, ananın katıdır.
 *
 * @param invalidRoom formunda okunamayan alan olan mahal; eski değeriyle hesaba katılmaz
 */
export function projectBanks(rooms: Room[], reserve = 0, invalidRoom: number | null = null): ProjectBanks {
  const totals = new Map<string, CylinderTotal>();
  const missing: string[] = [];
  const add = (ev: OkEvaluation, count: number) => {
    const key = cylinderKey(ev);
    const main = (totals.get(key)?.main ?? 0) + count;
    totals.set(key, { key, ev, main, reserve: main * reserve });
  };
  const groups = new Map<BankId, { room: Room; ev: OkEvaluation | null }[]>();
  for (const room of rooms) {
    const result = room.id === invalidRoom ? null : evaluate(room.input);
    const ev = result?.ok ? result : null;
    if (room.bank) groups.set(room.bank, [...(groups.get(room.bank) ?? []), { room, ev }]);
    else if (ev) add(ev, ev.count);
    else missing.push(nameOf(room));
  }

  const shared = [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, list]): SharedBank => {
      const ok = list.flatMap(({ room, ev }) => (ev ? [{ room, ev }] : []));
      const failed = list.filter((x) => !x.ev).map((x) => nameOf(x.room));
      const count = Math.max(0, ...ok.map((x) => x.ev.count));
      const problem =
        failed.length > 0
          ? `Geçerli sonucu olmayan mahal var: ${failed.join(', ')}.`
          : new Set(ok.map((x) => cylinderKey(x.ev))).size > 1
            ? 'Gruptaki mahallerin gazı, tüp tipi ve tüp başına dolumu aynı olmalı.'
            : null;
      if (problem) missing.push(...list.map((x) => nameOf(x.room)));
      else add(ok[0].ev, count);
      const members = ok.map(({ room, ev }) => {
        // bütün grup tek tüp gibi verilince güvenlik, tam boşalma için hesaplanır
        const full = problem ? null : calculate(room.input, ev.gas, count * ev.fill);
        return {
          room,
          count: ev.count,
          fullC: full?.achieved?.atMaxTemp ?? null,
          fullLevel: full?.achieved ? full.safety.level : null,
        };
      });
      return { id, members, count, problem };
    });
  return { shared, totals: [...totals.values()], missing };
}

/** Mahalin tüp odasında duran ana tüp sayısı: geçerli ortak grupta grubun tamamı, yoksa kendi tüpleri. */
export function bankCountFor(rooms: Room[], roomId: number, ev: Evaluation): number {
  if (!ev.ok) return 0;
  const bank = rooms.find((r) => r.id === roomId)?.bank;
  if (!bank) return ev.count;
  const group = projectBanks(rooms.filter((r) => r.bank === bank)).shared[0];
  return group.problem ? ev.count : group.count;
}

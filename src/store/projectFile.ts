import type { CalcInput } from '../lib/calc';
import { sanitizeInput } from './sanitize';

/** Rapor başlığı bilgisi; hesaba girmez. */
export interface ProjectInfo {
  name: string;
  client: string;
  preparedBy: string;
  revision: string;
}

/** Yön vanalı ortak tüp grupları. */
export const BANK_IDS = ['A', 'B', 'C', 'D'] as const;
export type BankId = (typeof BANK_IDS)[number];
/** Yedek miktar, ana miktarın en çok bu kadar katı seçilir. */
export const MAX_RESERVE = 2;

/** Projedeki bir mahal. Seçili mahalin güncel girdisi formdadır (`input`). */
export interface Room {
  id: number;
  name: string;
  input: CalcInput;
  /** Ortak tüp grubu; yoksa mahalin kendi grubu vardır. */
  bank?: BankId;
}

export interface Scenario {
  id: number;
  label: string;
  input: CalcInput;
}

export interface ProjectData {
  project: ProjectInfo;
  rooms: Room[];
  activeRoom: number;
  scenarios: Scenario[];
  /** Yedek tüp: ana miktarın katı (0 = yok). */
  reserve: number;
}

export const MAX_SCENARIOS = 6;
export const MAX_ROOMS = 30;
export const MAX_FILE_BYTES = 1_000_000;
const FORMAT = 'gazli-sondurme-proje';
/** 2: ortak tüp grubu, yedek ve L biçimli mahal. Eski uygulama bunları yok sayıp başka sonuç vermesin diye artırıldı. */
const FILE_VERSION = 2;

export const emptyProject: ProjectInfo = { name: '', client: '', preparedBy: '', revision: '' };

type RawKey =
  | 'format'
  | 'version'
  | 'project'
  | 'rooms'
  | 'activeRoom'
  | 'scenarios'
  | 'reserve'
  | 'bank'
  | 'id'
  | 'label'
  | 'input'
  | keyof ProjectInfo;
/** Doğrulanmamış kayıt: bilinen alanların türü henüz belirsizdir. */
type Raw = Partial<Record<RawKey, unknown>>;
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max = 120) => (typeof v === 'string' ? v.slice(0, max) : '');

export function sanitizeProject(raw: unknown): ProjectInfo {
  const r = isObject(raw) ? raw : {};
  return {
    name: text(r.name),
    client: text(r.client),
    preparedBy: text(r.preparedBy),
    revision: text(r.revision),
  };
}

export const sanitizeReserve = (raw: unknown): number =>
  typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= MAX_RESERVE ? raw : 0;

/** Bozuk öğeler atlanır; öğe içeriği yüklenirken `sanitizeInput` ile doğrulanır. */
export function sanitizeScenarios(raw: unknown): Scenario[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s): s is Raw & { input: Raw } => isObject(s) && isObject(s.input))
    .slice(0, MAX_SCENARIOS)
    .map((s, i) => ({
      id: typeof s.id === 'number' ? s.id : i + 1,
      label: text(s.label, 200) || `Senaryo ${i + 1}`,
      input: s.input as unknown as CalcInput,
    }));
}

/** Mahal listesini doğrular; en az bir mahal döner. Uyarılarda mahal adı geçer. */
export function sanitizeRooms(raw: unknown, defaults: CalcInput): { rooms: Room[]; warnings: string[] } {
  const warnings: string[] = [];
  const list = Array.isArray(raw) ? raw.filter((r): r is Raw => isObject(r) && isObject(r.input)) : [];
  if (Array.isArray(raw) && list.length < raw.length) warnings.push('Okunamayan mahal kayıtları atlandı.');
  if (list.length > MAX_ROOMS) warnings.push(`İlk ${MAX_ROOMS} mahal açıldı.`);
  const rooms = list.slice(0, MAX_ROOMS).map((r, i) => {
    const name = text(r.name) || `Mahal ${i + 1}`;
    const clean = sanitizeInput(r.input as Partial<CalcInput>, defaults);
    warnings.push(...clean.warnings.map((w) => `${name}: ${w}`));
    const bank = BANK_IDS.find((b) => b === r.bank);
    if (r.bank != null && !bank) warnings.push(`${name}: Kayıtlı ortak tüp grubu okunamadı; kendi grubu varsayıldı.`);
    return { id: i + 1, name, input: clean.input, ...(bank ? { bank } : {}) };
  });
  return { rooms, warnings };
}

export function serializeProject(data: ProjectData): string {
  return JSON.stringify({ format: FORMAT, version: FILE_VERSION, ...data }, null, 2);
}

export type ParsedProject = { ok: true; data: ProjectData; warnings: string[] } | { ok: false; error: string };

/** Proje dosyasını okur. Dosya dışarıdan gelir; her alan doğrulanır. */
export function parseProject(json: string, defaults: CalcInput): ParsedProject {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, error: 'Dosya okunamadı: geçerli bir proje dosyası değil.' };
  }
  if (!isObject(raw) || raw.format !== FORMAT) {
    return { ok: false, error: 'Bu dosya Gazlı Söndürme proje dosyası değil.' };
  }
  if (typeof raw.version !== 'number' || raw.version > FILE_VERSION) {
    return { ok: false, error: 'Dosya daha yeni bir sürümle kaydedilmiş. Uygulamayı güncelleyin.' };
  }
  const { rooms, warnings } = sanitizeRooms(raw.rooms, defaults);
  if (rooms.length === 0) return { ok: false, error: 'Dosyada okunabilir mahal yok.' };
  const oldIndex = Array.isArray(raw.rooms)
    ? raw.rooms.filter((r) => isObject(r) && isObject(r.input)).findIndex((r: Raw) => r.id === raw.activeRoom)
    : -1;
  return {
    ok: true,
    warnings,
    data: {
      project: sanitizeProject(raw.project),
      rooms,
      activeRoom: rooms[oldIndex]?.id ?? rooms[0].id,
      scenarios: sanitizeScenarios(raw.scenarios),
      reserve: sanitizeReserve(raw.reserve),
    },
  };
}

export function projectFileName(project: ProjectInfo): string {
  const base = project.name
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return `${base || 'gazli-sondurme-proje'}.json`;
}

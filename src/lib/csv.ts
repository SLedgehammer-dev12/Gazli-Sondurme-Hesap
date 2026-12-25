import type { Room } from '../store/projectFile';
import { hazardText } from './calc';
import { evaluate, verdict } from './evaluate';
import { formatDecimal } from './parse';

const HEAD = [
  'Mahal',
  'Standart',
  'Tehlike sınıfı',
  'Gaz',
  'Uzunluk (m)',
  'Genişlik (m)',
  'Yükseklik (m)',
  'Net hacim (m³)',
  'Tasarım C (%)',
  'Konsantrasyon doğrulandı mı',
  'Gerekli gaz',
  'Birim',
  'Tüp',
  'Tüp başına',
  'Tüp adedi',
  'Ulaşılan C (%)',
  'İnsan güvenliği',
  'Tutma süresi (dk)',
  'İzin verilen kaçak (cm²)',
  'Tahliye alanı (m²)',
  'Tahliye alanı dayanağı',
  'Eksik köşe (m)',
  'Tüp grubu',
];

const VENT_BASIS = { sematik: 'Şematik', nfpa12: 'NFPA 12 §5.6.2', debi: 'En yüksek debi (ön hesap)' };

/** Ayırıcı içeren metin tırnaklanır; formül gibi başlayan kullanıcı metni Excel'de çalışmaz. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Mahal sonuçları; Türkçe Excel'in doğrudan açtığı biçimde (noktalı virgül, ondalık virgül, UTF-8 imi). */
export function projectCsv(rooms: Room[], invalidRoom: number | null = null): string {
  const rows = rooms.map(({ id, name, input, bank }) => {
    const ev = evaluate(input);
    if (id === invalidRoom) return [name || 'Adsız mahal', 'Formda geçersiz giriş var, sonuç yok'];
    const start = [name || 'Adsız mahal', input.standard, hazardText(input), ev.gas.name];
    const size = [input.L, input.W, input.H].map(formatDecimal);
    if (!ev.ok) return [...start, ...size, `Hesap hatası: ${ev.error}`];
    const { result: r } = ev;
    return [
      ...start,
      ...size,
      formatDecimal(r.vNet),
      formatDecimal(r.designC),
      input.customC !== undefined ? 'Elle girildi' : r.designVerified ? 'Evet' : 'Hayır',
      formatDecimal(ev.needed),
      ev.gas.category === 'inert' ? 'm³' : 'kg',
      ev.cylinder.label,
      formatDecimal(ev.fill),
      String(ev.count),
      r.achieved ? formatDecimal(r.achieved.atMaxTemp) : '',
      verdict(r).short,
      r.holdTime?.minutes == null ? '' : formatDecimal(r.holdTime.minutes),
      r.holdTime ? String(r.holdTime.maxLeakAreaCm2) : '',
      formatDecimal(r.ventAreaM2 ?? 0),
      VENT_BASIS[r.ventBasis ?? 'sematik'],
      input.notch ? `${formatDecimal(input.notch.l)} × ${formatDecimal(input.notch.w)}` : '',
      bank ? `Ortak ${bank}` : 'Kendi grubu',
    ];
  });
  return `\uFEFF${[HEAD, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`;
}

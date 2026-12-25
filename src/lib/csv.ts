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
];

/** Ayırıcı içeren metin tırnaklanır; formül gibi başlayan kullanıcı metni Excel'de çalışmaz. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Mahal sonuçları; Türkçe Excel'in doğrudan açtığı biçimde (noktalı virgül, ondalık virgül, UTF-8 imi). */
export function projectCsv(rooms: Room[]): string {
  const rows = rooms.map(({ name, input }) => {
    const ev = evaluate(input);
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
    ];
  });
  return `\uFEFF${[HEAD, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`;
}

/** Kullanıcı sayısını ayrıştırma sonucu. */
export type ParsedNumber = { kind: 'ok'; value: number } | { kind: 'empty' } | { kind: 'invalid'; message: string };

/**
 * Ondalık sayıyı KATI biçimde okur: virgül ve nokta ondalık ayırıcıdır, kalan metin kabul edilmez.
 * "1.000" / "1.500" belirsizdir (Türkçe binlik ayırıcı olabilir) → sessizce yorumlanmaz, hata verir.
 */
export function parseDecimal(text: string): ParsedNumber {
  const t = text.trim().replace(/^\u2212/, '-');
  if (t === '') return { kind: 'empty' };
  if (/^[+-]?[1-9]\d{0,2}\.\d{3}$/.test(t)) {
    return {
      kind: 'invalid',
      message: `"${t}" belirsiz: ${t.replace('.', '')} veya ${t.replace('.', ',')} yazın`,
    };
  }
  if (!/^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(t)) {
    return { kind: 'invalid', message: `"${t}" sayı değil (örnek: 3,5)` };
  }
  return { kind: 'ok', value: Number(t.replace(',', '.')) };
}

/** Sayıyı giriş alanında gösterir (ondalık virgül); tanımsız/sonsuz değer boş metindir. */
export function formatDecimal(value: number): string {
  return Number.isFinite(value) ? String(value).replace('.', ',') : '';
}

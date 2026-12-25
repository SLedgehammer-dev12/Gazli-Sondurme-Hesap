/**
 * Hesap çekirdeğinin ürettiği metinlerdeki ondalık noktayı virgüle çevirir ("98.78 kg" → "98,78 kg").
 * Madde ve tablo numaralarına (§7.4, Tablo 5.3.3(b), A.5.5.2, v1.2.0) dokunmaz.
 */
export function trText(text: string): string {
  return text.replace(/(Tablo |§\s?|[A-Za-z]\.?)?\d+(?:\.\d+)+/g, (token: string, prefix: string | undefined) =>
    prefix !== undefined || token.split('.').length > 2 ? token : token.replace('.', ','),
  );
}

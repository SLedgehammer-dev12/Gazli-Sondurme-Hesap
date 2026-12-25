import { permittedExposure } from './achieved';
import type { AchievedConcentration, CalcInput, SafetyLevel, SafetyStatus } from './types';

/**
 * Halokarbon: NOAEL/LOAEL kontrolü. Tasarım değeri değil, kurulu gazın en yüksek sıcaklıkta
 * ulaştığı konsantrasyon karşılaştırılır (ISO 14520-1 §5.2.2 Tablo 2, NFPA 2001 §4.3.2.4).
 */
export function halocarbonSafety(
  input: Pick<CalcInput, 'occupied' | 'standard'>,
  gasId: string,
  achieved: AchievedConcentration,
  { noael, loael }: { noael: number; loael: number },
): SafetyStatus {
  const c = achieved.atMaxTemp;
  const at = `En yüksek sıcaklıkta (${achieved.maxTempC} °C) ulaşılan konsantrasyon %${c}`;
  if (c <= noael) return { level: 'ok', messages: [`${at}, NOAEL (%${noael}) limitinde/altında.`] };

  const messages: string[] = [];
  let level: SafetyLevel = 'uyari';
  if (c <= loael) {
    messages.push(
      `DİKKAT: ${at}; NOAEL (%${noael}) üstü, LOAEL (%${loael}) altında. ` +
        (input.occupied
          ? 'İnsanlı mahalde tahliye gecikmesi + alarm prosedürü zorunlu (NFPA 2001 §4.3 / EN 15004-1 §5).'
          : 'İnsansız mahal; kilitleme ve giriş prosedürü uygulayın.'),
    );
  } else {
    level = 'risk';
    messages.push(`RİSK: ${at}; LOAEL (%${loael}) üstünde – bu konfigürasyonla insanlı mahalde kullanılamaz.`);
  }
  const exposure = input.standard === 'NFPA2001' ? permittedExposure(gasId, c) : null;
  if (exposure) {
    messages.push(
      exposure.minutes === null
        ? `NFPA 2001 Tablo ${exposure.table} bu konsantrasyon için izin verilen maruziyet süresi vermez.`
        : `İzin verilen en uzun maruziyet ${exposure.minutes} dk (NFPA 2001 Tablo ${exposure.table}).`,
    );
  }
  return { level, messages };
}

/**
 * İnert: son O2 + NOAEL/LOAEL kontrolü (en yüksek sıcaklıkta ulaşılan konsantrasyonla).
 * NOAEL/LOAEL deniz seviyesinde 43/52'dir; irtifada ISO 14520-1 Tablo 3'e göre
 * belirgin şekilde düşer (çağıran taraf hesaplar). O2 limitleri bu eşiklere
 * karşılık gelir (NOAEL ≈ %12, LOAEL ≈ %10 O2), ayrı bir eşik gerekmez.
 */
export function inertSafety(
  c: number,
  o2After: number,
  noael: number,
  loael: number,
  occupied: boolean,
  altitudeM = 0,
  maxTempC?: number,
): SafetyStatus {
  const at = maxTempC === undefined ? 'Konsantrasyon' : `En yüksek sıcaklıkta (${maxTempC} °C) ulaşılan konsantrasyon`;
  const messages: string[] = [`Deşarj sonrası tahmini O2: %${o2After.toFixed(1)} (taze hava %20.9 bazlı).`];
  if (altitudeM > 0) {
    messages.push(
      `İrtifa ${Math.round(altitudeM)} m: NOAEL/LOAEL irtifaya göre düzeltildi (%${noael}/%${loael}) — ISO 14520-1 Tablo 3.`,
    );
  }
  let level: SafetyLevel = 'ok';

  if (c > loael) {
    messages.push(`RİSK: ${at} %${c} LOAEL (%${loael}) üstünde – bu atmosfer insan için ölümcül.`);
    level = 'risk';
  } else if (c > noael) {
    messages.push(
      `DİKKAT: ${at} %${c} NOAEL (%${noael}) üstünde. ` +
        (occupied
          ? 'İnsanlı mahalde tahliye gecikmesi + alarm + kilitleme zorunlu (ISO 14520-1 §5.2.2).'
          : 'İnsansız mahal; giriş kilidi ve prosedürü uygulayın.'),
    );
    level = 'uyari';
  }

  if (level === 'ok') {
    messages.push(`${at} %${c}, NOAEL (%${noael}) limitinde/altında. Aşırı basınç tahliye kapağı kontrolü yapın.`);
  }
  return { level, messages };
}

/**
 * CO₂: tasarım konsantrasyonu insan limitlerinin çok üstündedir; toplam taşkın
 * insan hayatı için ölümcüldür. NFPA 12 §4.1.1 kullanım kısıtları.
 */
export function co2Safety(designC: number, occupied: boolean): SafetyStatus {
  const messages: string[] = [
    `CO₂ tasarım konsantrasyonu %${designC} – insan için ölümcül seviye.`,
    'Deşarj öncesi tahliye, sesli/görsel alarm, kilit ve uyarı levhası zorunludur (NFPA 12 §4.3, §4.5).',
  ];
  if (occupied) {
    messages.push(
      'RİSK: Normalde insanlı mahalde yeni CO₂ toplam taşkın sistemi, §4.1.1.1–.5 istisnaları dışında kurulamaz (NFPA 12 §4.1.1).',
    );
    return { level: 'risk', messages };
  }
  messages.push('İnsansız mahal – deşarj sonrası giriş kilidi ve havalandırma prosedürü zorunludur.');
  return { level: 'uyari', messages };
}

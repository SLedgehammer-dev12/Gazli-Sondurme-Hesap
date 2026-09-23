import type { SafetyLevel, SafetyStatus } from './types';

/** Halokarbon: NOAEL/LOAEL kontrolü (insanlı mahalde kritik) */
export function halocarbonSafety(designC: number, noael: number, loael: number, occupied: boolean): SafetyStatus {
  const messages: string[] = [];
  if (designC <= noael) {
    messages.push(`Tasarım konsantrasyonu (%${designC}) NOAEL (%${noael}) limitinde/altında.`);
    return { level: 'ok', messages };
  }
  if (designC <= loael) {
    messages.push(
      `DİKKAT: %${designC} NOAEL (%${noael}) üstü, LOAEL (%${loael}) altında. ` +
        (occupied
          ? 'İnsanlı mahalde tahliye gecikmesi + alarm prosedürü zorunlu (NFPA 2001 §1.5 / EN 15004-1 §5).'
          : 'İnsansız mahal; kilitleme ve giriş prosedürü uygulayın.'),
    );
    return { level: 'uyari', messages };
  }
  messages.push(`RİSK: %${designC} LOAEL (%${loael}) üstünde – bu konfigürasyonla insanlı mahalde kullanılamaz.`);
  return { level: 'risk', messages };
}

/**
 * İnert: son O2 + NOAEL/LOAEL kontrolü.
 * NOAEL/LOAEL deniz seviyesinde 43/52'dir; irtifada ISO 14520-1 Tablo 3'e göre
 * belirgin şekilde düşer (çağıran taraf hesaplar). O2 limitleri bu eşiklere
 * karşılık gelir (NOAEL ≈ %12, LOAEL ≈ %10 O2), ayrı bir eşik gerekmez.
 */
export function inertSafety(
  designC: number,
  o2After: number,
  noael: number,
  loael: number,
  occupied: boolean,
  altitudeM = 0,
): SafetyStatus {
  const messages: string[] = [`Deşarj sonrası tahmini O2: %${o2After.toFixed(1)} (taze hava %20.9 bazlı).`];
  if (altitudeM > 0) {
    messages.push(
      `İrtifa ${Math.round(altitudeM)} m: NOAEL/LOAEL irtifaya göre düzeltildi (%${noael}/%${loael}) — ISO 14520-1 Tablo 3.`,
    );
  }
  let level: SafetyLevel = 'ok';

  if (designC > loael) {
    messages.push(`RİSK: Konsantrasyon %${designC} LOAEL (%${loael}) üstünde – bu atmosfer insan için ölümcül.`);
    level = 'risk';
  } else if (designC > noael) {
    messages.push(
      `DİKKAT: Konsantrasyon %${designC} NOAEL (%${noael}) üstünde. ` +
        (occupied
          ? 'İnsanlı mahalde tahliye gecikmesi + alarm + kilitleme zorunlu (ISO 14520-1 §5.2.2).'
          : 'İnsansız mahal; giriş kilidi ve prosedürü uygulayın.'),
    );
    level = 'uyari';
  }

  if (level === 'ok') {
    messages.push('Konsantrasyon NOAEL altında; güvenli aralıkta. Aşırı basınç tahliye kapağı kontrolü yapın.');
  }
  return { level, messages };
}

/**
 * CO₂: tasarım konsantrasyonu insan limitlerinin çok üstündedir; toplam taşkın
 * insan hayatı için ölümcüldür. NFPA 12 §4.1 / ISO 6183 §4 kullanım kısıtları.
 */
export function co2Safety(designC: number, occupied: boolean): SafetyStatus {
  const messages: string[] = [
    `CO₂ tasarım konsantrasyonu %${designC} – insan için ölümcül seviye.`,
    'Deşarj öncesi tahliye, sesli/görsel alarm, kilit ve uyarı levhası zorunludur (NFPA 12 §4.5 / ISO 6183).',
  ];
  if (occupied) {
    messages.push('RİSK: İnsanlı mahalde yeni CO₂ toplam taşkın sistemi kurulamaz (NFPA 12 §4.1).');
    return { level: 'risk', messages };
  }
  messages.push('İnsansız mahal – deşarj sonrası giriş kilidi ve havalandırma prosedürü zorunludur.');
  return { level: 'uyari', messages };
}

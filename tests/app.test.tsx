/**
 * Fonksiyonel testler: gerçek App bileşeni jsdom'da render edilir,
 * kullanıcı akışı (ölçü değiştir → sonuç güncellenir → senaryo kaydet/sil) uçtan uca doğrulanır.
 * 3D sahne WebGL'siz ortamda fallback'e düşmeli, sayfa çökmemeli.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import App from '../src/App';
import { initialInput, useStore } from '../src/store/useStore';

beforeEach(() => {
  useStore.setState({
    input: { ...initialInput },
    rooms: [{ id: 1, name: 'Mahal 1', input: { ...initialInput } }],
    activeRoom: 1,
    scenarios: [],
    discharged: false,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App render', () => {
  it('başlık + varsayılan sonuç görünür (180 m³, ~98.78 kg)', async () => {
    render(<App />);
    expect(screen.getByText('Gazlı Söndürme Hesap Aracı')).toBeTruthy();
    expect(screen.getByText('180 m³')).toBeTruthy();
    // HFC-227ea NFPA2001 C-elektrik %7: V=180, S(20°C)=0.13716 → 180/0.13716×7/93 ≈ 98.78 kg
    expect(screen.getByText('98,78 kg')).toBeTruthy();
  });

  it('3D sahne WebGL yokken fallback gösterir, hesaplar çalışır', async () => {
    render(<App />);
    // 3D modülü o an yüklenir; yüklü makinede varsayılan 1 sn yetmeyebilir
    const fallback = await screen.findByText(/WebGL yok/i, {}, { timeout: 4000 });
    expect(fallback).toBeTruthy();
    // fallback'e rağmen sonuç kartı ayakta
    expect(screen.getByText('98,78 kg')).toBeTruthy();
  });
});

describe('kullanıcı akışı', () => {
  it('uzunluk değişince net hacim ve gaz miktarı güncellenir', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText(/Uzunluk L/), { target: { value: '12' } });
    // V = 12×6×3 = 216 m³
    expect(screen.getByText('216 m³')).toBeTruthy();
  });

  it('tehlike sınıfı B seçilince tasarım C ve miktar artar (FM-200 NFPA: %7 → %8.7)', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText(/Tehlike sınıfı/), { target: { value: 'B' } });
    // S=0.13716, 180/0.13716×8.7/91.3 ≈ 125.05 kg
    expect(screen.getByText('125,05 kg')).toBeTruthy();
  });

  it('gaz IG-55 seçilince sonuç m³ + O₂ gösterir', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText(/Söndürme gazı/), { target: { value: 'IG-55' } });
    // IG-55 NFPA2001 C-elektrik %42.7: m=(180/0.70812)·ln(100/57.3) ≈ 141.55 kg → Vref ≈ 100.24 m³
    expect(screen.getByText('100,24 m³')).toBeTruthy();
    expect(screen.getByText(/Deşarj sonrası O₂/)).toBeTruthy();
  });

  it('senaryo kaydet → kart görünür → sil → kart gider', () => {
    render(<App />);
    expect(screen.queryByText(/HFC-227ea · NFPA2001 · C – Enerjili elektrik · 10×6×3m/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Senaryoyu kaydet/ }));
    expect(screen.getByText(/HFC-227ea · NFPA2001 · C – Enerjili elektrik · 10×6×3m/)).toBeTruthy();
    fireEvent.click(screen.getByText('Sil'));
    expect(screen.queryByText(/HFC-227ea · NFPA2001 · C – Enerjili elektrik · 10×6×3m/)).toBeNull();
  });
});

describe('standart öncelikli akış', () => {
  it('NFPA2001 B sınıfı gazı da kapsar, EN15004 B sınıfı yalnızca sıvıdır', () => {
    render(<App />);
    expect(screen.getByRole('option', { name: /B – Yanıcı sıvı ve gaz/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /EN 15004/ }));
    expect(screen.getByRole('option', { name: /^B – Yanıcı sıvı/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Yanıcı sıvı ve gaz/ })).toBeNull();
  });

  it('EN15004 altında elektrik (C) seçeneği yoktur + açıklama notu görünür', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: /EN 15004/ }));
    expect(screen.queryByRole('option', { name: /Enerjili elektrik/ })).toBeNull();
    expect(screen.getByText(/EN 2 \/ ISO sınıflandırmasına göre C sınıfı/)).toBeTruthy();
  });

  it('HCFC Blend A NFPAde var, ENde yok (EN 15004-3 geri çekildi)', () => {
    render(<App />);
    expect(screen.getByRole('option', { name: /HCFC Blend A/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /EN 15004/ }));
    expect(screen.queryByRole('option', { name: /HCFC Blend A/ })).toBeNull();
  });

  it('standart değişince tehlike sıfırlanır ve sonuç yeniden hesaplanır', () => {
    render(<App />);
    expect(screen.getByText('98,78 kg')).toBeTruthy(); // NFPA C-elektrik %7
    fireEvent.click(screen.getByRole('radio', { name: /EN 15004/ }));
    // tehlike A-yüzey'e döndü: FM-200 EN A-yüzey %7.9 → 112.57 kg
    expect(screen.getByText('112,57 kg')).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Enerjili elektrik/ })).toBeNull();
  });

  it('tehlike sınıfı seçenekleri seçili standardın C değerlerini gösterir', () => {
    render(<App />);
    expect(screen.getByRole('option', { name: /C – Enerjili elektrik.*%7$/ })).toBeTruthy();
  });
});

describe('ISO 14520 standardı', () => {
  it('ISO kartı 4 tehlike listeler (A-yuksek dahil), C notu görünür', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: /^ISO 14520/ }));
    expect(screen.getByRole('option', { name: /A – Yüksek risk/ })).toBeTruthy();
    expect(screen.getByText(/EN 2 \/ ISO sınıflandırmasına göre C sınıfı/)).toBeTruthy();
  });

  it('ISO bölüm referansı görünür (FK → ISO 14520-5)', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: /^ISO 14520/ }));
    fireEvent.change(screen.getByLabelText(/Söndürme gazı/), { target: { value: 'FK-5-1-12' } });
    expect(screen.getByText(/ISO 14520-5 kapsamında/)).toBeTruthy();
  });

  it('A-yuksek seçilince doğrulanmış ajanlarda "örnek değer" uyarısı çıkmaz', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: /^ISO 14520/ }));
    fireEvent.change(screen.getByLabelText(/Tehlike sınıfı/), { target: { value: 'A-yuksek' } });
    expect(screen.queryByText(/Yüksek risk konsantrasyonu örnek değerdir/)).toBeNull();
  });
});

describe('boşluklu hacim', () => {
  it('döşeme boşluğu açılınca net hacim artar (180 → 210 m³)', () => {
    render(<App />);
    fireEvent.click(screen.getByLabelText(/Yükseltilmiş döşeme var/));
    expect(screen.getByText('210 m³')).toBeTruthy();
    expect(screen.getByText(/Hacim dökümü/)).toBeTruthy();
  });

  it('koruma kaldırılınca boşluk hesaptan düşer', () => {
    render(<App />);
    fireEvent.click(screen.getByLabelText(/Yükseltilmiş döşeme var/));
    expect(screen.getByText('210 m³')).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Aynı sistemle korunuyor/));
    expect(screen.getByText('180 m³')).toBeTruthy();
  });
});

describe('tüp seçimi ve 3D bilgisi', () => {
  it('varsayılan tip ve adet 3D bölümünde yazılır (40 L × 3)', () => {
    render(<App />);
    // 98.78 kg / 45 kg → 3 adet
    expect(screen.getByText(/40 L tüp × 3 adet/)).toBeTruthy();
  });

  it('tüp tipi değişince adet güncellenir (80 L × 2)', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: '80 L tüp' }));
    // 98.78 kg / 90 kg → 2 adet
    expect(screen.getByText(/80 L tüp × 2 adet/)).toBeTruthy();
  });
});

describe('3D görünüm kontrolleri', () => {
  it('duvar kalınlığı girişi değer alır', () => {
    render(<App />);
    const inp = screen.getByLabelText<HTMLInputElement>(/Duvar kalınlığı/);
    fireEvent.change(inp, { target: { value: '0.3' } });
    expect(inp.value).toBe('0.3');
  });

  it('pano ve duvar seçenekleri açılıp kapatılabilir', () => {
    render(<App />);
    for (const [label, initial] of [
      [/Mahal içi donanım/, true],
      [/^Personel$/, true],
      [/^Çatı$/, true],
      [/Duvar ve tavanı kapat/, false],
    ] as const) {
      const box = screen.getByLabelText<HTMLInputElement>(label);
      expect(box.checked).toBe(initial);
      fireEvent.click(box);
      expect(box.checked).toBe(!initial);
    }
  });

  it('mahal tipi tehlike sınıfını izler, elle seçim onu geçersiz kılar', () => {
    render(<App />);
    const room = screen.getByLabelText<HTMLSelectElement>(/Mahal tipi/);
    const shown = () => room.selectedOptions[0].textContent;
    expect(shown()).toBe('Otomatik: Elektrik pano odası');
    fireEvent.change(screen.getByLabelText(/Tehlike sınıfı/), { target: { value: 'B' } });
    expect(shown()).toBe('Otomatik: Yanıcı sıvı deposu');
    fireEvent.change(room, { target: { value: 'arsiv' } });
    fireEvent.change(screen.getByLabelText(/Tehlike sınıfı/), { target: { value: 'A-yuzey' } });
    expect(shown()).toBe('Kâğıt arşivi');
  });

  it('kamera görünümü seçilir', () => {
    render(<App />);
    const btn = screen.getByRole('button', { name: 'İçeriden' });
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
  });

  it('kesit ekseni seçilince konum kaydırıcısı görünür', () => {
    render(<App />);
    expect(screen.queryByLabelText(/Kesit konumu/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Kesit/), { target: { value: 'x' } });
    expect(screen.getByLabelText(/Kesit konumu/)).toBeTruthy();
  });
});

describe('konsantrasyon override', () => {
  it('manuel C girilince sıfırlama düğmesi çıkar', () => {
    render(<App />);
    expect(screen.queryByText('Tablo değerine sıfırla')).toBeNull();
    fireEvent.change(screen.getByLabelText(/Tasarım konsantrasyonu/), { target: { value: '8' } });
    expect(screen.getByText('Tablo değerine sıfırla')).toBeTruthy();
  });

  it('standart değişince manuel C sıfırlanır', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText(/Tasarım konsantrasyonu/), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('radio', { name: /EN 15004/ }));
    expect(screen.queryByText('Tablo değerine sıfırla')).toBeNull();
  });

  it('sıfırla düğmesi tablo değerine döndürür', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText(/Tasarım konsantrasyonu/), { target: { value: '8' } });
    fireEvent.click(screen.getByText('Tablo değerine sıfırla'));
    expect(screen.getByText('98,78 kg')).toBeTruthy();
  });
});

describe('Faz B: doğrulama ve izlenebilirlik', () => {
  it('doğrulanmış ajanlarda "DOĞRULANMADI" rozeti görünmez', () => {
    render(<App />);
    expect(screen.queryByText(/DOĞRULANMADI/)).toBeNull();
  });

  it('MEC × güvenlik faktörü izlenebilirliği görünür', () => {
    render(<App />);
    expect(screen.getByText(/A sınıfı MEC %5,2 × 1,35 = %7,02/)).toBeTruthy();
  });

  it('inert seçilince kütle (kg) de gösterilir', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText(/Söndürme gazı/), { target: { value: 'IG-55' } });
    // V=180, C-elektrik %42.7 → m ≈ 141.55 kg
    expect(screen.getByText(/≈ 141,55 kg/)).toBeTruthy();
  });
});

describe('Faz C: mühendislik girdileri', () => {
  it('sızdırmazlık seçilince hold-time değerlendirmesi görünür', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText(/Mahal sızdırmazlığı/), { target: { value: 'zayif' } });
    expect(screen.getByText(/Sızdırmazlık zayıf/)).toBeTruthy();
  });

  it('hesap adımları açılır bölümü ve deşarj/vent bilgisi görünür', () => {
    render(<App />);
    expect(screen.getByText('Hesap adımları')).toBeTruthy();
    expect(screen.getByText(/Deşarj süresi \(şematik\)/)).toBeTruthy();
  });

  it('derin/köz yangını ek uyarısı görünür', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText(/Tehlike sınıfı/), { target: { value: 'A-derin' } });
    // standart değer vermez: C girilene kadar miktar gösterilmez
    expect(screen.getByRole('alert').textContent).toMatch(/test veya üretici/);
    fireEvent.change(screen.getByLabelText(/Tasarım konsantrasyonu/), { target: { value: '9' } });
    expect(screen.getByText(/Derin\/köz yangını: yüksek konsantrasyon/)).toBeTruthy();
  });
});

describe('CO₂ modülü', () => {
  it('NFPA 12 seçilince CO₂ + yüzey yangını listelenir ve güvenlik uyarısı görünür', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: /NFPA 12/ }));
    expect(screen.getByRole('option', { name: /CO₂/ })).toBeTruthy();
    expect(screen.getByRole('option', { name: /Yüzey yangını/ })).toBeTruthy();
    expect(screen.getByText(/Toplam taşkın CO₂ insan için ölümcüldür/)).toBeTruthy();
  });

  it('CO₂ sonucu kg ve flooding factor gösterir', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: /NFPA 12/ }));
    // V=180 m³ (127.36–1415 aralığı) → q = 0.80 kg/m³, W = 180 × 0.80 = 144 kg
    expect(screen.getAllByText(/144 kg/).length).toBeGreaterThan(0);
    expect(screen.getByText(/CO₂ flooding factor q = 0,8 kg\/m³/)).toBeTruthy();
  });

  it('CO₂ açıklık telafisi girilince sonuç ve döküm güncellenir', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: /NFPA 12/ }));
    expect(screen.getAllByText(/144 kg/).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText(/Kapatılamayan açıklık alanı/), { target: { value: '0.5' } });
    expect(screen.getByText(/CO₂ telafi: temel 144 kg/)).toBeTruthy();
    expect(screen.getByText(/açıklık 55,48 kg/)).toBeTruthy();
  });
});

describe('Faz 3: arayüz iyileştirmeleri', () => {
  it('ondalık değer yazılabilir (12.5 → 225 m³)', () => {
    render(<App />);
    const l = screen.getByLabelText<HTMLInputElement>(/Uzunluk L/);
    fireEvent.change(l, { target: { value: '12.5' } });
    expect(l.value).toBe('12.5');
    expect(screen.getByText('225 m³')).toBeTruthy();
  });

  it('"Formu sıfırla" varsayılana döndürür', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText(/Uzunluk L/), { target: { value: '20' } });
    expect(screen.getByText('360 m³')).toBeTruthy();
    fireEvent.click(screen.getByText('Formu sıfırla'));
    expect(screen.getByText('180 m³')).toBeTruthy();
  });

  it('senaryo "Yükle" girdileri geri getirir', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Senaryoyu kaydet/ }));
    fireEvent.change(screen.getByLabelText(/Uzunluk L/), { target: { value: '20' } });
    expect(screen.getByText('360 m³')).toBeTruthy();
    fireEvent.click(screen.getByText('Yükle'));
    expect(screen.getByText('180 m³')).toBeTruthy();
  });

  it('bölüm navigasyonu bağlantıları mevcut', () => {
    render(<App />);
    expect(screen.getByRole('navigation', { name: /Bölümler/ })).toBeTruthy();
    expect(screen.getByText('4 Sonuç')).toBeTruthy();
  });
});

describe('kullanıcı akışı (devam)', () => {
  it('deşarj düğmesi metni duruma göre değişir', () => {
    render(<App />);
    const btn = screen.getByText('3D deşarjı çalıştır');
    fireEvent.click(btn);
    expect(screen.getByText('Deşarjı sıfırla')).toBeTruthy();
  });
});

describe('sürüm ve güncelleme kontrolü', () => {
  it('sürüm rozeti ve güncelleme butonu görünür', () => {
    render(<App />);
    expect(screen.getByText(/^v\d+\.\d+\.\d+$/)).toBeTruthy();
    expect(screen.getByText('Güncelleme kontrol et')).toBeTruthy();
  });

  it('yeni sürüm bulunca indirme bağlantılı banner gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ tag_name: 'v9.9.9', html_url: 'https://example.com/rel' }),
      })),
    );
    render(<App />);
    fireEvent.click(screen.getByText('Güncelleme kontrol et'));
    expect(await screen.findByText(/Yeni sürüm v9\.9\.9 hazır/)).toBeTruthy();
    expect(screen.getByText('İndir / sürüm notları')).toBeTruthy();
  });

  it('çevrimdışıysa sessizce "kontrol edilemedi" gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    render(<App />);
    fireEvent.click(screen.getByText('Güncelleme kontrol et'));
    expect(await screen.findByText(/Güncelleme kontrol edilemedi/)).toBeTruthy();
  });
});

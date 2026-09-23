/**
 * Sürüm/güncelleme testleri: semver karşılaştırma, tek kaynak senkronu ve
 * GitHub Releases API yanıtlarının (başarı/hata/bozuk) işlenmesi.
 */
import { describe, expect, it, vi } from 'vitest';
import { APP_VERSION } from '../src/lib/version';
import { checkForUpdate, isNewerVersion, parseVersion, RELEASES_LATEST_URL } from '../src/lib/update';
import pkg from '../package.json';

const jsonResponse = (body: unknown, ok = true) => ({ ok, json: async () => body }) as unknown as Response;

describe('parseVersion / isNewerVersion', () => {
  it('v önekli ve öneksiz sürümleri çözer', () => {
    expect(parseVersion('v1.2.3')).toEqual([1, 2, 3]);
    expect(parseVersion('1.2.3')).toEqual([1, 2, 3]);
  });

  it('geçersiz etikette null', () => {
    expect(parseVersion('latest')).toBeNull();
    expect(parseVersion('v1.2')).toBeNull();
    expect(parseVersion('')).toBeNull();
  });

  it('semver karşılaştırma', () => {
    expect(isNewerVersion('v1.0.1', '1.0.0')).toBe(true);
    expect(isNewerVersion('v1.0.0', '1.0.0')).toBe(false);
    expect(isNewerVersion('v0.9.9', '1.0.0')).toBe(false);
    expect(isNewerVersion('v2.0.0', '1.9.9')).toBe(true);
    expect(isNewerVersion('v1.10.0', '1.9.0')).toBe(true);
    expect(isNewerVersion('bozuk', '1.0.0')).toBe(false);
    expect(isNewerVersion('v1.0.0', 'bozuk')).toBe(false);
  });
});

describe('sürüm tek kaynağı', () => {
  it('APP_VERSION package.json ile aynı', () => {
    expect(APP_VERSION).toBe(pkg.version);
  });
});

describe('checkForUpdate', () => {
  it('yeni sürüm varsa newer döner', async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse({ tag_name: 'v9.9.9', html_url: 'https://example.com/rel', name: 'Sürüm 9.9.9' }),
    ) as unknown as typeof fetch;
    const r = await checkForUpdate(fetchFn);
    expect(r.status).toBe('newer');
    expect(r.latestVersion).toBe('9.9.9');
    expect(r.releaseUrl).toBe('https://example.com/rel');
    expect(r.releaseName).toBe('Sürüm 9.9.9');
    expect(fetchFn).toHaveBeenCalledWith(RELEASES_LATEST_URL, expect.anything());
  });

  it('aynı sürümde current döner ve html_url yoksa Release sayfasına düşer', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ tag_name: `v${pkg.version}` })) as unknown as typeof fetch;
    const r = await checkForUpdate(fetchFn);
    expect(r.status).toBe('current');
    expect(r.latestVersion).toBe(pkg.version);
    expect(r.releaseUrl).toContain('/releases/latest');
  });

  it('HTTP hatasında unknown', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({}, false)) as unknown as typeof fetch;
    expect((await checkForUpdate(fetchFn)).status).toBe('unknown');
  });

  it('ağ hatasında unknown', async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect((await checkForUpdate(fetchFn)).status).toBe('unknown');
  });

  it('bozuk gövdede unknown', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({})) as unknown as typeof fetch;
    expect((await checkForUpdate(fetchFn)).status).toBe('unknown');
  });

  it('AbortSignal.timeout desteklenmiyorsa sinyalsiz devam eder', async () => {
    const spy = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      throw new Error('unsupported');
    });
    try {
      const fetchFn = vi.fn(async () => jsonResponse({ tag_name: `v${pkg.version}` })) as unknown as typeof fetch;
      expect((await checkForUpdate(fetchFn)).status).toBe('current');
    } finally {
      spy.mockRestore();
    }
  });
});

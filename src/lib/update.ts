import { APP_VERSION } from './version';

/** GitHub deposu ve Releases API adresleri. */
export const GITHUB_REPO = 'SLedgehammer-dev12/Gazli-Sondurme-Hesap';
export const RELEASES_LATEST_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;

export interface UpdateInfo {
  status: 'current' | 'newer' | 'unknown';
  currentVersion: string;
  /** Yeni sürüm varsa sürüm numarası (v öneksiz). */
  latestVersion?: string;
  /** Release sayfası bağlantısı. */
  releaseUrl?: string;
  releaseName?: string;
}

/** "v1.2.3" / "1.2.3" → [1, 2, 3]; geçersizse null. */
export function parseVersion(tag: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(tag.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** latest, current'tan yeni mi (semver)? Geçersiz girdide false. */
export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  if (!a || !b) return false;
  if (a[0] !== b[0]) return a[0] > b[0];
  if (a[1] !== b[1]) return a[1] > b[1];
  return a[2] > b[2];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** 8 sn zaman aşımı sinyali; ortam desteklemiyorsa (ör. jsdom) undefined. */
function timeoutSignal(): AbortSignal | undefined {
  try {
    return AbortSignal.timeout(8000);
  } catch {
    return undefined;
  }
}

/**
 * GitHub Releases API'sinden son sürümü kontrol eder.
 * Çevrimdışı/hata/bozuk yanıtta sessizce 'unknown' döner (kullanıcıya hata gösterilmez).
 */
export async function checkForUpdate(fetchFn: typeof fetch = fetch): Promise<UpdateInfo> {
  try {
    const res = await fetchFn(RELEASES_LATEST_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: timeoutSignal(),
    });
    if (!res.ok) return { status: 'unknown', currentVersion: APP_VERSION };
    const data: unknown = await res.json();
    if (!isRecord(data) || typeof data['tag_name'] !== 'string' || data['tag_name'] === '') {
      return { status: 'unknown', currentVersion: APP_VERSION };
    }
    const tag = data['tag_name'];
    return {
      status: isNewerVersion(tag, APP_VERSION) ? 'newer' : 'current',
      currentVersion: APP_VERSION,
      latestVersion: tag.replace(/^v/, ''),
      releaseUrl: typeof data['html_url'] === 'string' ? data['html_url'] : RELEASES_PAGE_URL,
      releaseName: typeof data['name'] === 'string' ? data['name'] : undefined,
    };
  } catch {
    return { status: 'unknown', currentVersion: APP_VERSION };
  }
}

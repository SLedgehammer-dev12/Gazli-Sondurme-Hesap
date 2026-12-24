import { useEffect, useState, type ReactNode } from 'react';
import { useStore } from '../store/useStore';
import { gasesForStandard, type StandardId } from '../lib/calc';
import { gasList } from '../data/validate';

const API_BASE = 'https://api.erbaseng.com';
const PORTAL_URL = 'https://erbaseng.com';
const CANONICAL_APP_URL = 'https://firegas.erbaseng.com';

interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: 'admin' | 'user';
  settings?: Record<string, unknown>;
}

interface SessionPayload {
  user: SessionUser;
  currentApp?: {
    key: string;
    appSettings?: Record<string, unknown>;
  };
}

declare global {
  interface Window {
    __ERBAS_USER__?: SessionPayload;
  }
}

/**
 * Yayın sırasında eklenen /auth-gate.js oturum çubuğunu kendisi çizer; ikinci çubuk çıkmasın.
 * Betik etiketi tek başına yetmez: çalıştıysa sayfayı gizlemiş veya çubuğu eklemiştir.
 * Yalnız çubuğu etkiler, yetki kontrolü burada her durumda yapılır.
 */
function externalBarActive(): boolean {
  return (
    document.getElementById('erbas-auth-bar') !== null ||
    (document.querySelector('script[src="/auth-gate.js"]') !== null &&
      document.documentElement.style.visibility === 'hidden')
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const host = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
  const isPagesDev = host.endsWith('.pages.dev');
  const enforceAuth = /^(?:[a-z0-9-]+\.)?erbaseng\.com$/i.test(host);

  const [externalBar] = useState(externalBarActive);
  const [status, setStatus] = useState<'loading' | 'authorized' | 'forbidden' | 'redirecting'>(
    isPagesDev ? 'redirecting' : enforceAuth ? 'loading' : 'authorized',
  );
  const [session, setSession] = useState<SessionPayload | null>(null);

  useEffect(() => {
    if (isPagesDev) {
      window.location.replace(`${CANONICAL_APP_URL}${window.location.pathname}${window.location.search}`);
      return;
    }
    if (!enforceAuth) return;

    let cancelled = false;
    async function verify() {
      try {
        const res = await fetch(`${API_BASE}/api/me?app=firegas`, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (cancelled) return;

        if (res.status === 401) {
          setStatus('redirecting');
          window.location.replace(`${PORTAL_URL}/login?next=${encodeURIComponent(window.location.href)}`);
          return;
        }
        if (res.status === 403) {
          setStatus('forbidden');
          return;
        }
        if (!res.ok) {
          setStatus('forbidden');
          return;
        }

        const data = (await res.json()) as SessionPayload;
        if (cancelled) return;
        window.__ERBAS_USER__ = data;

        // Apply admin-configured defaults when no local calculation state exists yet
        if (!localStorage.getItem('gazli-sondurme-hesap-v1') && data.currentApp?.appSettings) {
          const as = data.currentApp.appSettings;
          const store = useStore.getState();
          // setStandard geçersiz standardı yok sayar ve gaz/tehlikeyi uyumlu tutar
          if (typeof as['defaultStandard'] === 'string') store.setStandard(as['defaultStandard'] as StandardId);
          const gasId = as['defaultGasId'];
          const covered = gasesForStandard(gasList, useStore.getState().input.standard);
          if (typeof gasId === 'string' && covered.some((g) => g.id === gasId)) store.set({ gasId });
        }

        setSession(data);
        setStatus('authorized');
      } catch {
        if (!cancelled) setStatus('forbidden');
      }
    }
    void verify();
    return () => {
      cancelled = true;
    };
  }, [enforceAuth, isPagesDev]);

  async function handleLogout() {
    await fetch(`${API_BASE}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    }).catch(() => {});
    window.location.replace(`${PORTAL_URL}/login`);
  }

  if (status === 'loading' || status === 'redirecting') {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', fontFamily: 'system-ui, sans-serif' }}>
        <div style={{ padding: '1.25rem 1.5rem', borderRadius: 10, border: '1px solid #dce2ea', background: '#fff' }}>
          {status === 'redirecting' ? 'Giriş sayfasına yönlendiriliyor...' : 'Oturum ve yetki kontrol ediliyor...'}
        </div>
      </div>
    );
  }

  if (status === 'forbidden') {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          fontFamily: 'system-ui, sans-serif',
          padding: '1rem',
        }}
      >
        <div
          style={{
            maxWidth: 440,
            padding: '1.5rem',
            borderRadius: 12,
            border: '1px solid #fecaca',
            background: '#fff',
          }}
        >
          <h1 style={{ margin: '0 0 0.5rem', fontSize: '1.2rem', color: '#b91c1c' }}>Erişim Yetkiniz Yok</h1>
          <p style={{ margin: '0 0 1rem', color: '#475569', fontSize: '0.94rem' }}>
            Bu uygulamayı kullanmak için hesabınıza yetki tanımlanmamış. Yöneticinizden erişim talep edebilirsiniz.
          </p>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            <a
              href={PORTAL_URL}
              style={{
                padding: '0.5rem 0.9rem',
                borderRadius: 8,
                background: '#0f4c81',
                color: '#fff',
                textDecoration: 'none',
                fontWeight: 600,
              }}
            >
              Portala Dön
            </a>
            <button
              type="button"
              onClick={() => void handleLogout()}
              style={{
                padding: '0.5rem 0.9rem',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#fff',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Çıkış Yap
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!enforceAuth || !session || externalBar) {
    return <>{children}</>;
  }

  const companyName =
    typeof session.user.settings?.['companyName'] === 'string' ? session.user.settings['companyName'] : '';

  return (
    <>
      <style>{'@media print { .erbas-auth-bar { display: none !important; } }'}</style>
      <div
        className="erbas-auth-bar"
        style={{
          background: '#0b1f33',
          color: '#f8fafc',
          padding: '0.42rem 1rem',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
          fontSize: '0.84rem',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div>
          <strong>{session.user.fullName}</strong>
          {companyName ? <span style={{ opacity: 0.85 }}> · {companyName}</span> : null}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <a href={PORTAL_URL} style={{ color: '#93c5fd', textDecoration: 'none', fontWeight: 600 }}>
            Portal
          </a>
          {session.user.role === 'admin' && (
            <a href={`${PORTAL_URL}/admin`} style={{ color: '#93c5fd', textDecoration: 'none', fontWeight: 600 }}>
              Admin
            </a>
          )}
          <button
            type="button"
            onClick={() => void handleLogout()}
            style={{
              background: 'rgba(255,255,255,0.14)',
              color: '#fff',
              border: '1px solid rgba(255,255,255,0.25)',
              borderRadius: 6,
              padding: '0.2rem 0.6rem',
              cursor: 'pointer',
              fontSize: '0.8rem',
            }}
          >
            Çıkış
          </button>
        </div>
      </div>
      {children}
    </>
  );
}

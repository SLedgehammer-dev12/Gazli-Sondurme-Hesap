import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AuthGate } from '../src/auth/AuthGate';

const user = { id: '1', email: 'a@b.c', fullName: 'Deneme Kullanıcı', role: 'user' };

function visit(status: number) {
  vi.stubGlobal('location', {
    hostname: 'firegas.erbaseng.com',
    href: 'https://firegas.erbaseng.com/',
    replace: vi.fn(),
  });
  const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ user }), { status })));
  vi.stubGlobal('fetch', fetchMock);
  render(
    <AuthGate>
      <p>uygulama</p>
    </AuthGate>,
  );
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.head.innerHTML = '';
  document.documentElement.style.visibility = '';
  localStorage.clear();
});

function injectGate(ran: boolean) {
  const s = document.createElement('script');
  s.setAttribute('type', 'text/plain');
  s.setAttribute('src', '/auth-gate.js');
  document.head.appendChild(s);
  if (ran) document.documentElement.style.visibility = 'hidden';
}

describe('AuthGate', () => {
  it('yetkili kullanıcıda uygulamayı oturum çubuğuyla açar', async () => {
    visit(200);
    expect(await screen.findByText('uygulama')).toBeTruthy();
    expect(screen.getByText('Deneme Kullanıcı')).toBeTruthy();
  });

  it('yayın betiği çalışıyorsa ikinci çubuk çizmez ama yetkiyi yine kontrol eder', async () => {
    injectGate(true);
    const f = visit(200);
    expect(await screen.findByText('uygulama')).toBeTruthy();
    expect(screen.queryByText('Deneme Kullanıcı')).toBeNull();
    expect(f).toHaveBeenCalledOnce();
  });

  it('betik yüklenemediyse kendi çubuğunu çizer', async () => {
    injectGate(false);
    visit(200);
    expect(await screen.findByText('Deneme Kullanıcı')).toBeTruthy();
  });

  it.each([true, false])('yetkisiz kullanıcıya uygulamayı açmaz (yayın betiği: %s)', async (ran) => {
    injectGate(ran);
    visit(403);
    expect(await screen.findByText('Erişim Yetkiniz Yok', {}, { timeout: 2000 }).catch(() => null)).toBeTruthy();
    expect(screen.queryByText('uygulama')).toBeNull();
  });
});

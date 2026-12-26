import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('../websocketService', () => ({ default: { disconnect: vi.fn() } }));

import authService, { AUTH_TOKEN_COOKIE } from '../authService';
import { proxy } from '../../proxy';

const openHome = () => proxy(new NextRequest('https://www.example.com/home', {
  headers: document.cookie ? { cookie: document.cookie } : {},
}));
const dropCookie = () => {
  document.cookie = `${AUTH_TOKEN_COOKIE}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
};

describe('sign-in cookie the proxy checks for /home', () => {
  let writes;
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    dropCookie();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    writes = vi.spyOn(document, 'cookie', 'set');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    dropCookie();
  });

  it('sends a person with a stored sign-in but no cookie to /login until the cookie is back', async () => {
    localStorage.setItem('token', 'stored-token');
    expect((await openHome()).headers.get('location')).toContain('/login');

    authService.restoreSessionCookie();
    expect((await openHome()).headers.get('location')).toBeNull();
  });

  it('puts it back for this browser session only', () => {
    localStorage.setItem('token', 'stored-token');
    authService.restoreSessionCookie();
    expect(writes).toHaveBeenCalledTimes(1);
    expect(writes.mock.calls[0][0]).toBe(`${AUTH_TOKEN_COOKIE}=stored-token; path=/; SameSite=Lax`);
    expect(writes.mock.calls[0][0]).not.toMatch(/max-age|expires/i);
  });

  it('writes nothing without a stored sign-in and leaves an existing cookie alone', () => {
    authService.restoreSessionCookie();
    expect(writes).not.toHaveBeenCalled();

    document.cookie = `${AUTH_TOKEN_COOKIE}=remembered; path=/; max-age=2592000`;
    localStorage.setItem('token', 'stored-token');
    writes.mockClear();
    authService.restoreSessionCookie();
    expect(writes).not.toHaveBeenCalled();
  });

  it('still ends with sign-out', async () => {
    localStorage.setItem('token', 'stored-token');
    authService.restoreSessionCookie();
    authService.logout();
    expect(document.cookie).not.toContain(AUTH_TOKEN_COOKIE);
    authService.restoreSessionCookie();
    expect((await openHome()).headers.get('location')).toContain('/login');
  });
});

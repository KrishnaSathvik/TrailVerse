// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/parkApi', () => ({ getAllParkSlugs: vi.fn(async () => []) }));

describe('sitemap blog fetch', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });

  it('uses the server-side API base (API_URL), not a relative public URL', async () => {
    vi.stubEnv('API_URL', 'https://api.example.test');
    vi.stubEnv('NEXT_PUBLIC_API_URL', '/api');
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: [] }) }));
    vi.stubGlobal('fetch', fetchMock);
    const { default: sitemap } = await import('../sitemap');
    await sitemap();
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls.some((url) => url.startsWith('https://api.example.test/api/blogs?'))).toBe(true);
    expect(urls.some((url) => url.startsWith('/api'))).toBe(false);
  });
});

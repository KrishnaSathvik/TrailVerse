// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/parkApi', () => ({
  getAllParkSlugs: vi.fn(async () => [{ slug: 'yellowstone-national-park' }]),
}));

const posts = [
  { slug: 'kept-post', category: 'seasonal', publishedAt: '2026-11-01T00:00:00Z', contentUpdatedAt: '2026-12-01T00:00:00Z' },
  { slug: 'older-seasonal', category: 'seasonal', publishedAt: '2026-10-01T00:00:00Z' },
  { slug: 'hidden-post', category: 'budget-travel', publishedAt: '2026-12-05T00:00:00Z', seoNoindex: true },
  { slug: 'np-guide', category: 'National Parks', publishedAt: '2026-09-01T00:00:00Z' },
];

async function buildSitemap(fetchImpl) {
  vi.stubEnv('API_URL', 'https://api.example.test');
  vi.stubGlobal('fetch', vi.fn(fetchImpl));
  const { default: sitemap } = await import('../sitemap');
  return sitemap();
}

const byPath = (entries, path) => entries.find((entry) => entry.url === `https://www.nationalparksexplorerusa.com${path}`);

describe('sitemap entries', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });

  it('omits lastModified where no genuine date exists', async () => {
    const entries = await buildSitemap(async () => ({ ok: true, json: async () => ({ data: posts }) }));
    for (const path of ['/parks/yellowstone-national-park', '/parks/state/utah', '/map', '/plan-ai', '/reports/when-to-go.html']) {
      expect(byPath(entries, path)).toBeDefined();
      expect(byPath(entries, path).lastModified).toBeUndefined();
    }
  });

  it('dates blog, guide and intent pages from their editorial dates', async () => {
    const entries = await buildSitemap(async () => ({ ok: true, json: async () => ({ data: posts }) }));
    expect(byPath(entries, '/blog/kept-post').lastModified.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(byPath(entries, '/blog').lastModified.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(byPath(entries, '/dark-sky-parks').lastModified).toBeInstanceOf(Date);
    expect(byPath(entries, '/guides').lastModified).toBeInstanceOf(Date);
  });

  it('leaves out noindexed posts and empty categories', async () => {
    const entries = await buildSitemap(async () => ({ ok: true, json: async () => ({ data: posts }) }));
    expect(byPath(entries, '/blog/hidden-post')).toBeUndefined();
    expect(byPath(entries, '/blog/category/budget-travel')).toBeUndefined();
    expect(byPath(entries, '/blog/category/seasonal').lastModified.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(byPath(entries, '/blog/category/national-parks')).toBeDefined();
  });

  it('keeps the six long-standing categories when the post fetch fails', async () => {
    const entries = await buildSitemap(async () => ({ ok: false, json: async () => ({}) }));
    const categories = entries.filter((entry) => entry.url.includes('/blog/category/'));
    expect(categories).toHaveLength(6);
  });

  it('lists each URL once', async () => {
    const entries = await buildSitemap(async () => ({ ok: true, json: async () => ({ data: posts }) }));
    const urls = entries.map((entry) => entry.url);
    expect(new Set(urls).size).toBe(urls.length);
  });
});

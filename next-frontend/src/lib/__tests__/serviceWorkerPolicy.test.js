import { beforeAll, describe, expect, it, vi } from 'vitest';

const captured = vi.hoisted(() => ({ options: null, listeners: {} }));
vi.mock('serwist', () => {
  class Strategy { constructor(options) { this.options = options; } }
  return {
    Serwist: class { constructor(options) { captured.options = options; } addEventListeners() {} },
    CacheFirst: class extends Strategy {},
    NetworkOnly: class extends Strategy {},
    StaleWhileRevalidate: class extends Strategy {},
    ExpirationPlugin: class { constructor(options) { this.options = options; } },
    CacheableResponsePlugin: class { constructor(options) { this.options = options; } },
  };
});
beforeAll(async () => {
  vi.stubGlobal('self', {
    location: { origin: 'https://example.com' },
    addEventListener: (name, fn) => { captured.listeners[name] = fn; },
  });
  await import('../../app/sw.ts');
});
function rule(path, headers = {}, destination = path.endsWith('.webp') ? 'image' : '') {
  const url = new URL(path, 'https://example.com');
  return captured.options.runtimeCaching.find(({ matcher }) => matcher({
    url, sameOrigin: url.origin === 'https://example.com',
    request: { headers: new Headers(headers), destination },
  }));
}
function handler(path, headers = {}, destination) {
  return rule(path, headers, destination)?.handler.constructor.name;
}
describe('service worker privacy and caching', () => {
  it('keeps cookie-authenticated and public API data out of shared SW caches', () => {
    for (const path of ['/api/users/profile', '/api/trips/123', '/api/parks/yell', '/api/reviews/yell', '/api/blogs', '/api/events', '/_next/data/build/profile.json']) {
      expect(handler(path)).toBe('NetworkOnly');
    }
  });
  it('bypasses static caches for authorization-bearing requests', () => {
    expect(handler('/_next/static/test.js', { authorization: 'Bearer test' })).toBe('NetworkOnly');
  });
  it('only caches versioned local logos without background revalidation', () => {
    expect(handler('/brand/trailverse-logo-80.5ba3166e4f83.webp')).toBe('CacheFirst');
    expect(handler('/brand/unversioned.webp')).toBe('StaleWhileRevalidate');
    expect(handler('https://other.example/brand/trailverse-logo-80.5ba3166e4f83.webp')).toBe('StaleWhileRevalidate');
  });
  it('purges legacy data caches on upgrade but keeps unrelated caches', async () => {
    const remove = vi.fn();
    vi.stubGlobal('caches', { keys: async () => ['api-user-data-v5', 'api-parks-v4', 'next-data-v5', 'other-app', 'next-static-v6'], delete: remove });
    let cleanup;
    captured.listeners.activate({ waitUntil: (promise) => { cleanup = promise; } });
    await cleanup;
    expect(remove.mock.calls.flat()).toEqual(['api-user-data-v5', 'api-parks-v4', 'next-data-v5']);
  });
  it('caches map basemap assets per kind with bounded, 200-only caches', () => {
    const cases = [
      ['https://api.maptiler.com/maps/outdoor-v2/style.json?key=k', 'StaleWhileRevalidate', 'map-style-v1'],
      ['https://api.maptiler.com/tiles/v3/6/14/24.pbf?key=k', 'CacheFirst', 'map-tiles-v1'],
      ['https://a.basemaps.cartocdn.com/dark_all/4/3/6@2x.png', 'CacheFirst', 'map-tiles-v1'],
      ['https://api.maptiler.com/fonts/Noto%20Sans%20Regular/0-255.pbf?key=k', 'CacheFirst', 'map-glyphs-v1'],
      ['/maplibre/6.4.1/maplibre-gl-worker.mjs', 'CacheFirst', 'map-engine-v1'],
    ];
    for (const [path, strategy, cacheName] of cases) {
      const match = rule(path);
      expect(match?.handler.constructor.name).toBe(strategy);
      expect(match.handler.options.cacheName).toBe(cacheName);
      const [cacheable, expiration] = match.handler.options.plugins;
      expect(cacheable.options).toEqual({ statuses: [200] });
      expect(expiration.options.maxEntries).toBeGreaterThan(0);
      expect(expiration.options.maxAgeSeconds).toBeGreaterThan(0);
      expect(expiration.options.purgeOnQuotaError).toBe(true);
    }
  });
  it('no longer routes Google Maps hosts to a dedicated cache', () => {
    expect(handler('https://maps.googleapis.com/maps/vt?x=1')).toBeUndefined();
    expect(handler('https://maps.gstatic.com/x.png', {}, 'image')).toBe('StaleWhileRevalidate');
  });
  it('purges older map caches and the unused Google Maps cache, keeping current ones', async () => {
    const remove = vi.fn();
    vi.stubGlobal('caches', { keys: async () => ['google-maps-v5', 'map-tiles-v0', 'map-tiles-v1', 'images-v5', 'other-app'], delete: remove });
    let cleanup;
    captured.listeners.activate({ waitUntil: (promise) => { cleanup = promise; } });
    await cleanup;
    expect(remove.mock.calls.flat()).toEqual(['google-maps-v5', 'map-tiles-v0']);
  });
});

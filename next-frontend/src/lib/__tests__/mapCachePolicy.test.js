import { describe, expect, it } from 'vitest';
import {
  MAP_CACHE_LIMITS,
  MAP_CACHE_NAMES,
  MAP_CACHE_VERSION,
  isObsoleteMapCache,
  mapAssetKind,
  mapPreconnectOrigins,
} from '../mapCachePolicy';

const ORIGIN = 'https://www.nationalparksexplorerusa.com';
const kind = (href) => mapAssetKind(new URL(href), ORIGIN);

describe('mapCachePolicy', () => {
  it('classifies MapTiler style, sprites, TileJSON, glyphs and tiles', () => {
    expect(kind('https://api.maptiler.com/maps/outdoor-v2/style.json?key=k')).toBe('style');
    expect(kind('https://api.maptiler.com/maps/outdoor-v2-dark/style.json?key=k')).toBe('style');
    expect(kind('https://api.maptiler.com/maps/outdoor-v2/sprite@2x.json?key=k')).toBe('style');
    expect(kind('https://api.maptiler.com/maps/outdoor-v2/sprite.png?key=k')).toBe('style');
    expect(kind('https://api.maptiler.com/tiles/v3/tiles.json?key=k')).toBe('style');
    expect(kind('https://api.maptiler.com/fonts/Noto%20Sans%20Regular/0-255.pbf?key=k')).toBe('glyphs');
    expect(kind('https://api.maptiler.com/tiles/v3/6/14/24.pbf?key=k')).toBe('tiles');
    expect(kind('https://api.maptiler.com/tiles/terrain-rgb-v2/6/14/24.webp?key=k')).toBe('tiles');
  });

  it('leaves other MapTiler APIs (geocoding etc.) to the network', () => {
    expect(kind('https://api.maptiler.com/geocoding/yosemite.json?key=k')).toBeNull();
    expect(kind('https://api.maptiler.com/maps/outdoor-v2/static/0,0,1/400x300.png?key=k')).toBeNull();
  });

  it('classifies the keyless fallback basemaps', () => {
    expect(kind('https://a.basemaps.cartocdn.com/dark_all/4/3/6@2x.png')).toBe('tiles');
    expect(kind('https://c.basemaps.cartocdn.com/dark_all/10/200/300@2x.png')).toBe('tiles');
    expect(kind('https://tile.opentopomap.org/4/3/6.png')).toBe('tiles');
    expect(kind('https://demotiles.maplibre.org/font/Open%20Sans%20Regular/0-255.pbf')).toBe('glyphs');
  });

  it('caches only the versioned same-origin MapLibre worker modules', () => {
    expect(kind(`${ORIGIN}/maplibre/6.4.1/maplibre-gl-worker.mjs`)).toBe('engine');
    expect(kind(`${ORIGIN}/maplibre/6.4.1/maplibre-gl-shared.mjs`)).toBe('engine');
    expect(kind(`${ORIGIN}/maplibre/latest/maplibre-gl-worker.mjs`)).toBeNull();
    expect(kind('https://evil.example/maplibre/6.4.1/maplibre-gl-worker.mjs')).toBeNull();
    expect(kind(`${ORIGIN}/map`)).toBeNull();
  });

  it('ignores lookalike hosts, plain http and unrelated hosts', () => {
    expect(kind('https://api.maptiler.com.evil.example/tiles/v3/1/1/1.pbf')).toBeNull();
    expect(kind('http://tile.opentopomap.org/4/3/6.png')).toBeNull();
    expect(kind('https://maps.googleapis.com/maps/vt?x=1')).toBeNull();
    expect(kind('https://www.nps.gov/common/uploads/x.jpg')).toBeNull();
  });

  it('bounds every map cache with an entry cap and max age', () => {
    for (const name of Object.keys(MAP_CACHE_NAMES)) {
      expect(MAP_CACHE_NAMES[name]).toMatch(new RegExp(`-${MAP_CACHE_VERSION}$`));
      expect(MAP_CACHE_LIMITS[name].maxEntries).toBeGreaterThan(0);
      expect(MAP_CACHE_LIMITS[name].maxAgeSeconds).toBeGreaterThan(0);
    }
    expect(MAP_CACHE_LIMITS.tiles.maxEntries).toBeLessThanOrEqual(600);
  });

  it('marks older map caches and the unused Google Maps cache as obsolete', () => {
    expect(isObsoleteMapCache('google-maps-v5')).toBe(true);
    expect(isObsoleteMapCache('map-tiles-v0')).toBe(true);
    expect(isObsoleteMapCache(MAP_CACHE_NAMES.tiles)).toBe(false);
    expect(isObsoleteMapCache('images-v5')).toBe(false);
    expect(isObsoleteMapCache('other-app')).toBe(false);
  });

  it('preconnects to the basemap in use', () => {
    expect(mapPreconnectOrigins(true)).toEqual(['https://api.maptiler.com']);
    expect(mapPreconnectOrigins(false)).toContain('https://tile.opentopomap.org');
  });
});

/**
 * Which /map basemap requests the service worker may keep on the device.
 *
 * MapLibre loads tiles, glyphs, sprites and the style with fetch() from its web
 * worker, so request.destination is '' (not 'image' or 'font') and the generic
 * image/font rules in sw.ts never see them. These matchers go by host and path.
 *
 * Only what the visitor's own map requests is cached (no prefetching), per
 * device, which MapTiler's terms allow as a temporary end-user cache.
 */

/** Bump to drop every saved map asset on the next service worker activation. */
export const MAP_CACHE_VERSION = 'v1';

export const MAP_CACHE_NAMES = {
  style: `map-style-${MAP_CACHE_VERSION}`,
  tiles: `map-tiles-${MAP_CACHE_VERSION}`,
  glyphs: `map-glyphs-${MAP_CACHE_VERSION}`,
  engine: `map-engine-${MAP_CACHE_VERSION}`,
};

const DAY_SECONDS = 24 * 60 * 60;

/** Entry caps keep device storage bounded (tiles are ~20-150 KB each). */
export const MAP_CACHE_LIMITS = {
  style: { maxEntries: 40, maxAgeSeconds: 7 * DAY_SECONDS },
  tiles: { maxEntries: 600, maxAgeSeconds: 7 * DAY_SECONDS },
  glyphs: { maxEntries: 80, maxAgeSeconds: 30 * DAY_SECONDS },
  engine: { maxEntries: 4, maxAgeSeconds: 90 * DAY_SECONDS },
};

const TILE_FILE = /\/\d+\/\d+\/\d+(@2x)?\.(pbf|mvt|png|jpg|jpeg|webp)$/;

/**
 * @param {URL} url
 * @param {string} [selfOrigin] the service worker's own origin
 * @returns {'style' | 'tiles' | 'glyphs' | 'engine' | null}
 */
export function mapAssetKind(url, selfOrigin) {
  if (selfOrigin && url.origin === selfOrigin) {
    // Versioned MapLibre worker modules copied by scripts/prepare-maplibre-worker.mjs.
    return /^\/maplibre\/\d+\.\d+\.\d+[\w.-]*\/maplibre-gl-(worker|shared)\.mjs$/.test(url.pathname)
      ? 'engine'
      : null;
  }

  if (url.protocol !== 'https:') return null;
  const host = url.hostname;
  const path = url.pathname;

  if (host === 'api.maptiler.com') {
    if (/^\/maps\/[^/]+\/style\.json$/.test(path)) return 'style';
    if (/^\/maps\/[^/]+\/sprite(@2x)?\.(json|png)$/.test(path)) return 'style';
    if (/^\/tiles\/[^/]+\/tiles\.json$/.test(path)) return 'style';
    if (/^\/fonts\/[^/]+\/\d+-\d+\.pbf$/.test(path)) return 'glyphs';
    if (path.startsWith('/tiles/') && TILE_FILE.test(path)) return 'tiles';
    return null;
  }

  if (/^[a-d]\.basemaps\.cartocdn\.com$/.test(host) && TILE_FILE.test(path)) return 'tiles';
  if (/^([a-c]\.)?tile\.opentopomap\.org$/.test(host) && TILE_FILE.test(path)) return 'tiles';
  if (host === 'demotiles.maplibre.org' && /^\/font\/[^/]+\/\d+-\d+\.pbf$/.test(path)) return 'glyphs';

  return null;
}

/** Older map cache buckets (and the unused Google Maps bucket) to delete on activation. */
export function isObsoleteMapCache(name) {
  if (/^google-maps-v\d+$/.test(name)) return true;
  const match = /^map-(style|tiles|glyphs|engine)-(v\d+)$/.exec(name);
  return Boolean(match && match[2] !== MAP_CACHE_VERSION);
}

/** Origins worth a preconnect on /map for the basemap in use. */
export function mapPreconnectOrigins(hasMapTilerKey) {
  return hasMapTilerKey
    ? ['https://api.maptiler.com']
    : ['https://tile.opentopomap.org', 'https://a.basemaps.cartocdn.com', 'https://demotiles.maplibre.org'];
}

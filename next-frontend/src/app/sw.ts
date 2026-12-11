/// <reference lib="webworker" />
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import {
  Serwist,
  StaleWhileRevalidate,
  NetworkOnly,
  CacheFirst,
  ExpirationPlugin,
  CacheableResponsePlugin,
} from "serwist";
import {
  MAP_CACHE_LIMITS,
  MAP_CACHE_NAMES,
  isObsoleteMapCache,
  mapAssetKind,
} from "../lib/mapCachePolicy";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

/** Bump when runtime SW caches should be invalidated on deploy */
// Retain existing static/image caches; only legacy data caches need purging.
const SW_CACHE_VERSION = "v5";

type MapAssetKind = keyof typeof MAP_CACHE_NAMES;

/** Only complete 200 responses go in; storage stays bounded and is freed on quota errors. */
function mapCachePlugins(kind: MapAssetKind) {
  return [
    new CacheableResponsePlugin({ statuses: [200] }),
    new ExpirationPlugin({ ...MAP_CACHE_LIMITS[kind], purgeOnQuotaError: true }),
  ];
}

function mapAssetRule(kind: MapAssetKind, handler: CacheFirst | StaleWhileRevalidate) {
  return {
    matcher({ url }: { url: URL }) {
      return mapAssetKind(url, self.location.origin) === kind;
    },
    handler,
  };
}

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // Let HTTP cache headers and the query client govern changing data.
    // SW Cache Storage is shared across logins and must not store API responses.
    // Cookie authentication cannot reliably be detected from request headers.
    {
      matcher({ url, request }) {
        return request.headers.has("authorization") ||
          url.pathname.startsWith("/api/") || url.pathname.startsWith("/_next/data/");
      },
      handler: new NetworkOnly(),
    },

    // Next.js static assets — immutable hashed bundles
    {
      matcher({ url }) {
        return url.origin === self.location.origin && url.pathname.startsWith("/_next/static/");
      },
      handler: new CacheFirst({
        cacheName: `next-static-${SW_CACHE_VERSION}`,
      }),
    },
    // Versioned logo assets never need background revalidation.
    {
      matcher({ url, sameOrigin }) {
        return sameOrigin && /^\/brand\/trailverse-logo-(40|80|120)\.[a-f0-9]{12}\.webp$/.test(url.pathname);
      },
      handler: new CacheFirst({ cacheName: `brand-${SW_CACHE_VERSION}` }),
    },
    // /map basemap (MapTiler, or Carto/OpenTopoMap without a key). Only what the
    // visitor's own map requests is kept, on their device, never prefetched.
    // Style, sprites and TileJSON can change, so they refresh in the background.
    mapAssetRule("style", new StaleWhileRevalidate({
      cacheName: MAP_CACHE_NAMES.style,
      plugins: mapCachePlugins("style"),
    })),
    // Tiles and glyphs: served from the device for up to their max age.
    mapAssetRule("tiles", new CacheFirst({
      cacheName: MAP_CACHE_NAMES.tiles,
      plugins: mapCachePlugins("tiles"),
    })),
    mapAssetRule("glyphs", new CacheFirst({
      cacheName: MAP_CACHE_NAMES.glyphs,
      plugins: mapCachePlugins("glyphs"),
    })),
    // MapLibre worker modules live under a versioned path, so they never change.
    mapAssetRule("engine", new CacheFirst({
      cacheName: MAP_CACHE_NAMES.engine,
      plugins: mapCachePlugins("engine"),
    })),
    // NPS images — CacheFirst
    {
      matcher({ url }) {
        return url.hostname.endsWith(".nps.gov");
      },
      handler: new CacheFirst({
        cacheName: `nps-images-${SW_CACHE_VERSION}`,
      }),
    },
    // Other images — StaleWhileRevalidate
    {
      matcher({ request }) {
        return request.destination === "image";
      },
      handler: new StaleWhileRevalidate({
        cacheName: `images-${SW_CACHE_VERSION}`,
      }),
    },
    // Fonts — CacheFirst
    {
      matcher({ request }) {
        return request.destination === "font";
      },
      handler: new CacheFirst({
        cacheName: `fonts-${SW_CACHE_VERSION}`,
      }),
    },
  ],
  fallbacks: {
    entries: [
      {
        url: "/offline",
        matcher({ request }) {
          return request.destination === "document";
        },
      },
    ],
  },
});

// Remove caches that could contain another user's data from older workers,
// plus superseded map caches (older map-* versions, the unused Google Maps bucket).
// Match only TrailVerse-owned runtime caches, never unrelated caches.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) => Promise.all(
      names.filter((name) => /^(api-(parks|user-data|reviews|blog|events)|next-data)-v\d+$/.test(name)
        || isObsoleteMapCache(name))
        .map((name) => caches.delete(name)),
    )),
  );
});

serwist.addEventListeners();

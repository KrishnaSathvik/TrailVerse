import { get, set } from 'idb-keyval';

/**
 * Small IndexedDB cache for public, rarely changing lists (map places, campgrounds).
 *
 * Entries are stored as { version, savedAt, data } under one fixed key, so a
 * version bump makes the old entry unreadable and the next write replaces it
 * (no orphaned keys). Every IndexedDB failure (private mode, quota, disabled
 * storage, SSR) falls back to the network as if nothing were cached.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function hasIndexedDb() {
  return typeof indexedDB !== 'undefined';
}

/**
 * @returns {Promise<{ data: unknown, savedAt: number, fresh: boolean } | null>}
 */
export async function readPersistentCache(key, { version, maxAgeMs, maxStaleMs = 30 * DAY_MS, now = Date.now() }) {
  if (!hasIndexedDb()) return null;
  try {
    const entry = await get(key);
    if (!entry || entry.version !== version) return null;
    if (typeof entry.savedAt !== 'number' || entry.data == null) return null;
    const age = now - entry.savedAt;
    // A clock moved backwards or a very old copy: don't trust it.
    if (age < 0 || age >= maxStaleMs) return null;
    return { data: entry.data, savedAt: entry.savedAt, fresh: age < maxAgeMs };
  } catch {
    return null;
  }
}

export async function writePersistentCache(key, { version, data, now = Date.now() }) {
  if (!hasIndexedDb()) return false;
  try {
    await set(key, { version, savedAt: now, data });
    return true;
  } catch {
    return false;
  }
}

/** True for `{ data: [...] }` responses with at least one row. Empty lists are never persisted. */
export function hasRows(value) {
  return Array.isArray(value?.data) && value.data.length > 0;
}

/**
 * Builds a react-query queryFn that serves a fresh cached copy without a request,
 * serves a stale copy at once and refreshes it in the background, and otherwise
 * fetches from the network and saves the result.
 *
 * @param {object} options
 * @param {string} options.key IndexedDB key
 * @param {string} options.version bump to drop every saved copy
 * @param {number} options.maxAgeMs how long a saved copy counts as fresh
 * @param {number} [options.maxStaleMs] how long a stale copy may still be shown while refreshing
 * @param {() => Promise<unknown>} options.fetcher network request
 * @param {(value: unknown) => boolean} [options.isValid] only valid results are saved
 * @param {(value: unknown) => void} [options.onRefreshed] receives a background refresh result
 * @param {() => number} [options.now]
 */
export function createPersistentQueryFn({
  key,
  version,
  maxAgeMs,
  maxStaleMs,
  fetcher,
  isValid = hasRows,
  onRefreshed,
  now = () => Date.now(),
}) {
  const fetchAndSave = async () => {
    const fresh = await fetcher();
    if (isValid(fresh)) {
      await writePersistentCache(key, { version, data: fresh, now: now() });
    }
    return fresh;
  };

  return async () => {
    const cached = await readPersistentCache(key, { version, maxAgeMs, maxStaleMs, now: now() });
    if (cached && isValid(cached.data)) {
      if (!cached.fresh) {
        fetchAndSave()
          .then((fresh) => {
            if (isValid(fresh)) onRefreshed?.(fresh);
          })
          .catch(() => {
            // Keep showing the saved copy; the next visit tries again.
          });
      }
      return cached.data;
    }
    return fetchAndSave();
  };
}

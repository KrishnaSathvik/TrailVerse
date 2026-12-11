import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ map: new Map(), failGet: false, failSet: false }));
vi.mock('idb-keyval', () => ({
  get: vi.fn(async (key) => {
    if (store.failGet) throw new Error('IndexedDB unavailable');
    return store.map.get(key);
  }),
  set: vi.fn(async (key, value) => {
    if (store.failSet) throw new Error('QuotaExceededError');
    store.map.set(key, value);
  }),
}));

import {
  createPersistentQueryFn,
  hasRows,
  readPersistentCache,
  writePersistentCache,
} from '../persistentQueryCache';

const DAY = 24 * 60 * 60 * 1000;
const KEY = 'trailverse_map_places';
const NOW = Date.UTC(2026, 11, 11, 12);
const rows = (label) => ({ data: [{ id: label }], total: 1 });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function makeQueryFn(overrides = {}) {
  return createPersistentQueryFn({
    key: KEY,
    version: 'v1',
    maxAgeMs: 7 * DAY,
    fetcher: vi.fn(async () => rows('network')),
    now: () => NOW,
    ...overrides,
  });
}

beforeEach(() => {
  store.map.clear();
  store.failGet = false;
  store.failSet = false;
  // jsdom has no IndexedDB; idb-keyval is mocked, so a stub is enough to enable persistence.
  vi.stubGlobal('indexedDB', {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('persistentQueryCache', () => {
  it('fetches and saves on a first visit', async () => {
    const fetcher = vi.fn(async () => rows('network'));
    const result = await makeQueryFn({ fetcher })();
    expect(result).toEqual(rows('network'));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(store.map.get(KEY)).toEqual({ version: 'v1', savedAt: NOW, data: rows('network') });
  });

  it('serves a fresh saved copy without a network request', async () => {
    store.map.set(KEY, { version: 'v1', savedAt: NOW - 2 * DAY, data: rows('saved') });
    const fetcher = vi.fn(async () => rows('network'));
    const result = await makeQueryFn({ fetcher })();
    expect(result).toEqual(rows('saved'));
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('serves a stale copy at once and refreshes it in the background', async () => {
    store.map.set(KEY, { version: 'v1', savedAt: NOW - 8 * DAY, data: rows('saved') });
    const fetcher = vi.fn(async () => rows('network'));
    const onRefreshed = vi.fn();
    const result = await makeQueryFn({ fetcher, onRefreshed })();
    expect(result).toEqual(rows('saved'));
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(onRefreshed).toHaveBeenCalledWith(rows('network'));
    expect(store.map.get(KEY).data).toEqual(rows('network'));
    expect(store.map.get(KEY).savedAt).toBe(NOW);
  });

  it('keeps the stale copy when the background refresh fails', async () => {
    store.map.set(KEY, { version: 'v1', savedAt: NOW - 8 * DAY, data: rows('saved') });
    const onRefreshed = vi.fn();
    const result = await makeQueryFn({
      fetcher: vi.fn(async () => { throw new Error('offline'); }),
      onRefreshed,
    })();
    await flush();
    expect(result).toEqual(rows('saved'));
    expect(onRefreshed).not.toHaveBeenCalled();
    expect(store.map.get(KEY).data).toEqual(rows('saved'));
  });

  it('ignores copies saved under another version (version bump)', async () => {
    store.map.set(KEY, { version: 'v0', savedAt: NOW - DAY, data: rows('old-shape') });
    const fetcher = vi.fn(async () => rows('network'));
    const result = await makeQueryFn({ fetcher })();
    expect(result).toEqual(rows('network'));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(store.map.get(KEY).version).toBe('v1');
  });

  it('refetches instead of showing very old or future-dated copies', async () => {
    store.map.set(KEY, { version: 'v1', savedAt: NOW - 45 * DAY, data: rows('ancient') });
    expect(await makeQueryFn()()).toEqual(rows('network'));
    store.map.set(KEY, { version: 'v1', savedAt: NOW + DAY, data: rows('future') });
    expect(await makeQueryFn()()).toEqual(rows('network'));
  });

  it('falls back to the network when IndexedDB reads or writes fail', async () => {
    store.failGet = true;
    store.failSet = true;
    const fetcher = vi.fn(async () => rows('network'));
    await expect(makeQueryFn({ fetcher })()).resolves.toEqual(rows('network'));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await readPersistentCache(KEY, { version: 'v1', maxAgeMs: DAY, now: NOW })).toBeNull();
    expect(await writePersistentCache(KEY, { version: 'v1', data: rows('x'), now: NOW })).toBe(false);
  });

  it('never saves or serves an empty list', async () => {
    const result = await makeQueryFn({ fetcher: vi.fn(async () => ({ data: [], total: 0 })) })();
    expect(result).toEqual({ data: [], total: 0 });
    expect(store.map.has(KEY)).toBe(false);

    store.map.set(KEY, { version: 'v1', savedAt: NOW - DAY, data: { data: [] } });
    expect(await makeQueryFn()()).toEqual(rows('network'));
  });

  it('skips storage entirely where IndexedDB does not exist (SSR, old browsers)', async () => {
    vi.stubGlobal('indexedDB', undefined);
    store.map.set(KEY, { version: 'v1', savedAt: NOW - DAY, data: rows('saved') });
    const fetcher = vi.fn(async () => rows('network'));
    expect(await makeQueryFn({ fetcher })()).toEqual(rows('network'));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(store.map.get(KEY).data).toEqual(rows('saved'));
  });

  it('propagates network errors when nothing is saved', async () => {
    await expect(makeQueryFn({ fetcher: vi.fn(async () => { throw new Error('offline'); }) })())
      .rejects.toThrow('offline');
  });

  it('hasRows only accepts non-empty data arrays', () => {
    expect(hasRows(rows('a'))).toBe(true);
    expect(hasRows({ data: [] })).toBe(false);
    expect(hasRows(null)).toBe(false);
    expect(hasRows({ data: 'x' })).toBe(false);
  });
});

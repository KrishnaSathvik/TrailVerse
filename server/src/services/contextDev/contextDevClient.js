'use strict';

/**
 * Context.dev — thin HTTP client for the parts of the API TrailVerse uses.
 *
 * Every call is opt-in behind its own flag (see `contextDevConfig.js`) and
 * every caller has a non-Context.dev fallback, so a missing key, an outage or
 * an exhausted credit balance degrades to today's behaviour rather than
 * breaking a Trailie turn.
 *
 * Deliberately axios, not the `context.dev` SDK: the SDK retries twice with a
 * 60 s default timeout, which is the wrong shape inside a Trailie evidence
 * wave (the official-page reader it replaces gives up after 7 s). Calls here
 * make ONE attempt with a caller-supplied deadline.
 *
 * Credits are reported by the API on every response (`key_metadata`); they are
 * surfaced to callers as `creditsUsed` so cost can be logged per turn.
 */

const { recordExternalProviderHttpRequest } = require('../../config/providerTestPolicy');

const DEFAULT_BASE_URL = 'https://api.context.dev/v1';
const NOT_CONFIGURED = 'context_dev_not_configured';

function apiKey(env = process.env) {
  return String(env.CONTEXT_DEV_API_KEY || '').trim();
}

function isContextDevConfigured(env = process.env) {
  return apiKey(env).length > 0;
}

function baseUrl(env = process.env) {
  return String(env.CONTEXT_DEV_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

function boundedError(code, message, extra = {}) {
  return Object.assign(new Error(message || code), { code, ...extra });
}

function creditsFrom(data) {
  const used = data?.key_metadata?.credits_consumed;
  return Number.isFinite(used) ? used : null;
}

/**
 * One attempt, bounded. Rejects with the axios error (so the shared
 * `classifyWebError` mapping — 401/403 not configured, 429 rate limited,
 * timeouts — keeps working) or with a bounded `context_dev_*` code.
 */
async function contextDevRequest(method, path, { body, query, signal, timeoutMs = 10000, queueTimeoutMs = 10000, env = process.env, http } = {}) {
  const key = apiKey(env);
  if (!key) throw boundedError(NOT_CONFIGURED, 'Context.dev is not configured');
  // One shared slot pool for every Context.dev call in this process: the plan's
  // concurrency limit is account-wide, and exceeding it returns 429s.
  const release = await limiter.acquire({ limit: maxConcurrency(env), signal, queueTimeoutMs });
  try {
    recordExternalProviderHttpRequest('context_dev', env);
    const client = http || require('axios');
    const response = await client.request({
      method,
      url: `${baseUrl(env)}${path}`,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      data: body,
      params: query,
      timeout: timeoutMs,
      signal,
    });
    return response.data;
  } finally {
    release();
  }
}

function maxConcurrency(env = process.env) {
  const n = Number.parseInt(env.CONTEXT_DEV_MAX_CONCURRENCY, 10);
  return Number.isInteger(n) && n > 0 && n <= 32 ? n : 1;
}

/**
 * FIFO slot pool. A waiter gives up after `queueTimeoutMs` (code
 * context_dev_queue_timeout) or when its signal aborts, so waiting for a slot
 * can never consume a caller's whole deadline.
 */
function createLimiter() {
  let active = 0;
  const waiters = [];
  function release() {
    active -= 1;
    while (waiters.length) {
      const next = waiters.shift();
      if (next.grant()) return;
    }
  }
  function once(fn) { let done = false; return () => { if (!done) { done = true; fn(); } }; }
  return {
    state: () => ({ active, queued: waiters.length }),
    acquire({ limit, signal, queueTimeoutMs }) {
      if (signal?.aborted) return Promise.reject(boundedError('context_dev_cancelled', 'Context.dev request cancelled'));
      if (active < limit) { active += 1; return Promise.resolve(once(release)); }
      return new Promise((resolve, reject) => {
        let settled = false;
        const finish = (fn) => { settled = true; clearTimeout(timer); signal?.removeEventListener?.('abort', onAbort); fn(); };
        const waiter = { grant: () => {
          if (settled) return false;
          active += 1;
          finish(() => resolve(once(release)));
          return true;
        } };
        const drop = (error) => {
          if (settled) return;
          const index = waiters.indexOf(waiter);
          if (index >= 0) waiters.splice(index, 1);
          finish(() => reject(error));
        };
        const onAbort = () => drop(boundedError('context_dev_cancelled', 'Context.dev request cancelled'));
        const timer = setTimeout(() => drop(boundedError('context_dev_queue_timeout', 'Context.dev concurrency slot not available in time')),
          Math.max(0, Number(queueTimeoutMs) || 0));
        signal?.addEventListener?.('abort', onAbort, { once: true });
        waiters.push(waiter);
      });
    },
  };
}
const limiter = createLimiter();

/** Markdown headings / links / emphasis are kept: the deterministic parsers read plain sentences either way. */
function scrapeTitle(data) {
  return data?.metadata?.title
    ? String(data.metadata.title).replace(/\s+/g, ' ').trim()
    : null;
}

/**
 * Read one page (HTML or PDF) as main-content Markdown.
 * @returns {{ url: string, title: string|null, text: string, status: number, creditsUsed: number|null, cacheStatus: string|null }}
 */
async function scrapePage(url, {
  signal,
  timeoutMs = 7000,
  maxAgeMs = 24 * 60 * 60 * 1000,
  pdfMaxPages = 12,
  queueTimeoutMs,
  env,
  http,
} = {}) {
  const data = await contextDevRequest('POST', '/web/scrape', {
    signal, timeoutMs, env, http, ...(queueTimeoutMs != null ? { queueTimeoutMs } : {}),
    body: {
      url,
      formats: { markdown: true },
      maxAgeMs,
      sharedParams: {
        mainContentOnly: true,
        parsers: { pdf: { startPage: 1, endPage: pdfMaxPages, ocr: 'auto' } },
      },
    },
  });
  if (!data?.markdown?.success || typeof data.markdown.data !== 'string') {
    throw boundedError('context_dev_scrape_failed', 'Context.dev returned no page content', {
      upstreamCode: data?.markdown?.error_code || null,
    });
  }
  return {
    url: data.url || url,
    title: scrapeTitle(data),
    text: data.markdown.data,
    status: 200,
    creditsUsed: creditsFrom(data),
    cacheStatus: data?.cache_metadata?.status || null,
  };
}

/**
 * Structured extraction against a JSON Schema. Used by the audit script to
 * cross-check the deterministic parsers — NOT by the live evidence path: a
 * model-extracted value is not an official-text fact (trailie-architecture.md).
 */
async function extractJson(url, schema, { instructions, signal, timeoutMs = 30000, maxAgeMs = 24 * 60 * 60 * 1000, env, http } = {}) {
  const data = await contextDevRequest('POST', '/web/scrape', {
    signal, timeoutMs, env, http,
    body: {
      url,
      formats: { json: true },
      jsonParams: { schema, ...(instructions ? { instructions } : {}) },
      maxAgeMs,
    },
  });
  if (!data?.json?.success) {
    throw boundedError('context_dev_extract_failed', 'Context.dev extraction failed', { upstreamCode: data?.json?.error_code || null });
  }
  return { data: data.json.data, truncated: data.json.isTruncated === true, creditsUsed: creditsFrom(data) };
}

/**
 * Web search with optional per-result highlight passages.
 * @returns {{ results: Array<{url,title,description,relevance,highlights:string[]}>, creditsUsed: number|null }}
 */
async function searchWeb({
  query,
  numResults = 5,
  includeDomains,
  excludeDomains,
  freshness,
  highlights = true,
  highlightMaxCharacters = 600,
  country = 'us',
} = {}, { signal, timeoutMs = 7000, env, http } = {}) {
  const data = await contextDevRequest('POST', '/web/search', {
    signal, timeoutMs, env, http,
    body: {
      query,
      numResults,
      country,
      ...(includeDomains?.length ? { includeDomains } : {}),
      ...(excludeDomains?.length ? { excludeDomains } : {}),
      ...(freshness ? { freshness } : {}),
      ...(highlights ? { highlightsOptions: { enabled: true, maxCharacters: highlightMaxCharacters } } : {}),
    },
  });
  const results = (Array.isArray(data?.results) ? data.results : []).map((result) => ({
    url: result?.url || null,
    title: result?.title || null,
    description: result?.description || '',
    relevance: result?.relevance || null,
    highlights: Array.isArray(result?.highlights?.highlights) ? result.highlights.highlights : [],
  })).filter((result) => result.url);
  return { results, creditsUsed: creditsFrom(data) };
}

// ── Monitors (used by the setup script, never on a Trailie turn) ────────────

function createMonitor(body, opts = {}) {
  return contextDevRequest('POST', '/monitors', { ...opts, body, timeoutMs: opts.timeoutMs || 30000 });
}

function listMonitors(query = {}, opts = {}) {
  return contextDevRequest('GET', '/monitors', { ...opts, query, timeoutMs: opts.timeoutMs || 30000 });
}

function updateMonitor(monitorId, body, opts = {}) {
  return contextDevRequest('PATCH', `/monitors/${encodeURIComponent(monitorId)}`, { ...opts, body, timeoutMs: opts.timeoutMs || 30000 });
}

function deleteMonitor(monitorId, opts = {}) {
  return contextDevRequest('DELETE', `/monitors/${encodeURIComponent(monitorId)}`, { ...opts, timeoutMs: opts.timeoutMs || 30000 });
}

function getMonitorLimits(opts = {}) {
  return contextDevRequest('GET', '/monitors/limits', { ...opts, timeoutMs: opts.timeoutMs || 30000 });
}

module.exports = {
  contextDevLimiterState: () => limiter.state(),
  createLimiter,
  DEFAULT_BASE_URL,
  NOT_CONFIGURED,
  isContextDevConfigured,
  contextDevRequest,
  scrapePage,
  extractJson,
  searchWeb,
  createMonitor,
  listMonitors,
  updateMonitor,
  deleteMonitor,
  getMonitorLimits,
};

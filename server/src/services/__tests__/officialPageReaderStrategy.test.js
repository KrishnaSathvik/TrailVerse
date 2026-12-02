'use strict';

/**
 * Official-page reader strategy (2026-12-01 Context.dev concurrency defect):
 * shared Context.dev slot limit with a queue deadline, direct-first HTML with
 * Context.dev for PDFs, honest truncation, and reader/fallback provenance.
 * No network: axios and the Context.dev transport are mocked.
 */
const axios = require('axios');
const client = require('../contextDev/contextDevClient');
const { createDirectOfficialPageEvidenceProvider, readerWithFallback, routedReader, fallbackReason, DIRECT_TEXT_LIMIT }
  = require('../providers/directOfficialPageEvidenceProvider');

const ON = { CONTEXT_DEV_API_KEY: 'test-key' };
const NOW = new Date('2026-12-01T12:00:00.000Z');
const PAGE = 'https://www.nps.gov/glac/planyourvisit/directions.htm';
const PDF = 'https://www.nps.gov/yose/planyourvisit/upload/guide.pdf';
const tick = () => new Promise((resolve) => setImmediate(resolve));

function deferredHttp() {
  const pending = [];
  return {
    pending,
    request() { return new Promise((resolve) => pending.push(() => resolve({ data: { markdown: { success: true, data: 'ok' } } }))); },
  };
}

describe('shared Context.dev limiter', () => {
  test('one slot: a second call waits, then runs when the first finishes', async () => {
    const http = deferredHttp();
    const first = client.contextDevRequest('POST', '/web/scrape', { env: ON, http, queueTimeoutMs: 1000 });
    const second = client.contextDevRequest('POST', '/web/scrape', { env: ON, http, queueTimeoutMs: 1000 });
    await tick();
    expect(http.pending).toHaveLength(1);
    expect(client.contextDevLimiterState()).toEqual({ active: 1, queued: 1 });
    http.pending[0]();
    await first;
    await tick();
    expect(http.pending).toHaveLength(2);
    http.pending[1]();
    await second;
    expect(client.contextDevLimiterState()).toEqual({ active: 0, queued: 0 });
  });

  test('a waiter gives up at its queue deadline instead of drawing a 429', async () => {
    const http = deferredHttp();
    const first = client.contextDevRequest('POST', '/web/scrape', { env: ON, http, queueTimeoutMs: 1000 });
    await expect(client.contextDevRequest('POST', '/web/scrape', { env: ON, http, queueTimeoutMs: 20 }))
      .rejects.toMatchObject({ code: 'context_dev_queue_timeout' });
    expect(http.pending).toHaveLength(1);
    http.pending[0]();
    await first;
    expect(client.contextDevLimiterState()).toEqual({ active: 0, queued: 0 });
  });

  test('cancellation removes a waiter; a failed request releases its slot', async () => {
    const http = deferredHttp();
    const first = client.contextDevRequest('POST', '/x', { env: ON, http });
    const abort = new AbortController();
    const waiting = client.contextDevRequest('POST', '/x', { env: ON, http, signal: abort.signal });
    abort.abort();
    await expect(waiting).rejects.toMatchObject({ code: 'context_dev_cancelled' });
    http.pending[0]();
    await first;
    const failing = { request: async () => { throw Object.assign(new Error('boom'), { response: { status: 500 } }); } };
    await expect(client.contextDevRequest('POST', '/x', { env: ON, http: failing })).rejects.toThrow('boom');
    expect(client.contextDevLimiterState()).toEqual({ active: 0, queued: 0 });
  });

  test('the slot count follows CONTEXT_DEV_MAX_CONCURRENCY', async () => {
    const http = deferredHttp();
    const env = { ...ON, CONTEXT_DEV_MAX_CONCURRENCY: '2' };
    const calls = [1, 2, 3].map(() => client.contextDevRequest('POST', '/x', { env, http, queueTimeoutMs: 1000 }));
    await tick();
    expect(http.pending).toHaveLength(2);
    http.pending[0](); http.pending[1]();
    await tick(); await tick();
    expect(http.pending).toHaveLength(3);
    http.pending[2]();
    await Promise.all(calls);
  });
});

describe('reader routing and fallback provenance', () => {
  const page = (reader) => async (url) => ({ url, title: 't', text: `${reader} text`, status: 200, reader,
    pageRead: { reader, truncated: false, textChars: 10, keptChars: 10 } });
  const failing = (error) => async () => { throw error; };

  test('HTML goes direct first; Context.dev is not called when direct succeeds', async () => {
    const contextDev = { name: 'context_dev', fetchPage: jest.fn(page('context_dev')) };
    const read = await routedReader({ name: 'direct', fetchPage: page('direct') }, contextDev).fetchPage(PAGE);
    expect(read.pageRead).toEqual({ reader: 'direct', truncated: false, textChars: 10, keptChars: 10 });
    expect(contextDev.fetchPage).not.toHaveBeenCalled();
  });

  test('a direct failure falls back to Context.dev and says why', async () => {
    const read = await routedReader(
      { name: 'direct', fetchPage: failing(Object.assign(new Error('forbidden'), { response: { status: 403 } })) },
      { name: 'context_dev', fetchPage: page('context_dev') },
    ).fetchPage(PAGE);
    expect(read.pageRead).toMatchObject({ reader: 'context_dev', fallbackFrom: 'direct', fallbackReason: 'http_403' });
  });

  test('PDFs go to Context.dev first; a queue timeout falls back and is recorded', async () => {
    const direct = { name: 'direct', fetchPage: jest.fn(page('direct')) };
    const cd = { name: 'context_dev', fetchPage: jest.fn(page('context_dev')) };
    expect((await routedReader(direct, cd).fetchPage(PDF)).pageRead.reader).toBe('context_dev');
    expect(direct.fetchPage).not.toHaveBeenCalled();
    const queued = { name: 'context_dev', fetchPage: failing(Object.assign(new Error('q'), { code: 'context_dev_queue_timeout' })) };
    expect((await routedReader(direct, queued).fetchPage(PDF)).pageRead).toMatchObject({ reader: 'direct', fallbackFrom: 'context_dev', fallbackReason: 'queue_timeout' });
  });

  test('fallback reasons use a small fixed vocabulary', () => {
    expect(fallbackReason({ response: { status: 429 } })).toBe('rate_limited');
    expect(fallbackReason({ code: 'context_dev_queue_timeout' })).toBe('queue_timeout');
    expect(fallbackReason({ code: 'ECONNABORTED' })).toBe('timeout');
    expect(fallbackReason({ code: 'official_page_unreadable_pdf' })).toBe('pdf_unreadable');
    expect(fallbackReason({ response: { status: 502 } })).toBe('http_502');
    expect(fallbackReason({ code: client.NOT_CONFIGURED })).toBe('not_configured');
    expect(fallbackReason(new Error('?'))).toBe('error');
  });

  test('cancellation and the test tripwire still propagate', async () => {
    const fallback = { fetchPage: jest.fn() };
    await expect(readerWithFallback({ fetchPage: failing(Object.assign(new Error('x'), { code: 'live_provider_forbidden_in_test' })) }, fallback)
      .fetchPage(PAGE)).rejects.toMatchObject({ code: 'live_provider_forbidden_in_test' });
    expect(fallback.fetchPage).not.toHaveBeenCalled();
  });
});

describe('direct reader honesty', () => {
  let saved;
  beforeEach(() => { saved = process.env.TRAILIE_TEST_PROVIDER_MODE; delete process.env.TRAILIE_TEST_PROVIDER_MODE; });
  afterEach(() => { if (saved === undefined) delete process.env.TRAILIE_TEST_PROVIDER_MODE; else process.env.TRAILIE_TEST_PROVIDER_MODE = saved; jest.restoreAllMocks(); });

  const provider = () => createDirectOfficialPageEvidenceProvider({ stageRaw: async () => ({ rawPayloadHash: 'h' }), now: () => NOW });
  const requirement = { requirementId: 'r', topic: 'vehicle_restrictions', evidenceTypes: ['fact'],
    entity: { entityId: 'nps:park:glac', displayName: 'Glacier National Park' }, webScope: { sourceUrl: PAGE } };

  test('keeps up to 40k chars, so a rule deep in the page reaches the extractor, and records truncation', async () => {
    const body = `<html><title>Directions - Glacier National Park</title><body>${'<p>Travel information about the park.</p>'.repeat(400)}`
      + '<p>Vehicles and vehicle combinations longer than 21 feet (including bumpers) or wider than 8 feet (including mirrors) are prohibited between Avalanche Creek and Rising Sun.</p>'
      + `${'<p>More text.</p>'.repeat(5000)}</body></html>`;
    jest.spyOn(axios, 'get').mockResolvedValue({ status: 200, data: body, headers: { 'content-type': 'text/html' }, request: { res: { responseUrl: PAGE } } });
    const p = provider();
    const request = p.buildRequest(requirement);
    const fetched = await p.fetch(request);
    const [row] = p.normalize(fetched.raw, request, fetched.metadata);
    expect(fetched.raw.text.length).toBe(DIRECT_TEXT_LIMIT);
    expect(row.claim.normalizedValue.pageRead).toMatchObject({ reader: 'direct', truncated: true, keptChars: DIRECT_TEXT_LIMIT });
    expect(row.claim.normalizedValue.pageRead.textChars).toBeGreaterThan(DIRECT_TEXT_LIMIT);
    expect(row.claim.normalizedValue.operationalFacts).toEqual([
      expect.objectContaining({ type: 'vehicle_dimension', dimension: { kind: 'length', maxLengthFeet: 21 } }),
    ]);
    expect(row.claim.text.length).toBeLessThanOrEqual(4000);
  });

  test('a short page is marked complete (not truncated)', async () => {
    jest.spyOn(axios, 'get').mockResolvedValue({ status: 200, data: '<title>Glacier National Park</title><p>Glacier National Park road info.</p>', headers: { 'content-type': 'text/html' } });
    const fetched = await provider().fetch(provider().buildRequest(requirement));
    expect(fetched.raw.pageRead).toMatchObject({ reader: 'direct', truncated: false });
  });

  test('PDF bytes are refused, never turned into page text', async () => {
    jest.spyOn(axios, 'get').mockResolvedValue({ status: 200, data: '%PDF-1.7 binary', headers: { 'content-type': 'application/pdf' } });
    await expect(provider().fetch(provider().buildRequest(requirement))).rejects.toMatchObject({ code: 'official_page_unreadable_pdf' });
  });
});

describe('provider failures and telemetry', () => {
  test('when both readers fail the read fails: no page is invented', async () => {
    const fail = (name, status) => ({ name, fetchPage: async () => { throw Object.assign(new Error(name), { response: { status } }); } });
    await expect(routedReader(fail('direct', 503), fail('context_dev', 429)).fetchPage(PAGE)).rejects.toThrow('context_dev');
    await expect(routedReader(fail('direct', 503), fail('context_dev', 429)).fetchPage(PDF)).rejects.toThrow('direct');
  });

  test('a Context.dev 429 or timeout falls back with that reason', async () => {
    const direct = { name: 'direct', fetchPage: async (url) => ({ url, text: 'd', reader: 'axios', pageRead: { reader: 'direct', truncated: false, textChars: 1, keptChars: 1 } }) };
    for (const [error, reason] of [[{ response: { status: 429 } }, 'rate_limited'], [{ code: 'ECONNABORTED' }, 'timeout']]) {
      const cd = { name: 'context_dev', fetchPage: async () => { throw Object.assign(new Error('x'), error); } };
      expect((await routedReader(direct, cd).fetchPage(PDF)).pageRead).toMatchObject({ reader: 'direct', fallbackReason: reason });
    }
  });

  test('reader provenance (reader, truncation, fallback) reaches research telemetry, without page text', async () => {
    const { createSimpleTravelTools } = require('../trailieTravelData');
    const pageRead = { reader: 'direct', truncated: true, textChars: 52000, keptChars: 40000, fallbackFrom: 'context_dev', fallbackReason: 'queue_timeout' };
    const broker = { dispatchEphemeral: jest.fn(async ({ requirement }) => {
      const providers = requirement.preferredProviders || [];
      if (providers.includes('brave')) {
        // Discovery surfaces an official page; the direct reader then follows it.
        return { status: 'fulfilled', providerAttemptCount: 1, normalizedCandidates: [{ topic: requirement.topic, entityId: 'nps:park:test', observedAt: NOW.toISOString(),
          claim: { identity: `search:${PAGE}`, text: 'Directions', normalizedValue: { url: PAGE, title: 'Directions' } },
          source: { provider: 'brave', sourceClass: 'official_owner', url: PAGE } }] };
      }
      if (!providers.includes('direct_official_page')) return { status: 'unsupported', reasonCode: 'provider_not_configured', normalizedCandidates: [] };
      return { status: 'fulfilled', providerAttemptCount: 1, normalizedCandidates: [{ topic: requirement.topic, entityId: 'nps:park:test', observedAt: NOW.toISOString(),
        claim: { identity: 'official-page:x', text: 'Long official page text', normalizedValue: { sourceUrl: PAGE, title: 'Directions', pageRead } },
        source: { provider: 'direct_official_page', sourceClass: 'official_owner', url: PAGE } }] };
    }) };
    const tools = createSimpleTravelTools({ broker, now: () => NOW, reserveDiscovery: false,
      destinationResolver: async () => ({ entityId: 'nps:park:test', displayName: 'Test Park' }) });
    const result = await tools.execute('read_travel', { destination: 'Test Park', question: 'Current closures', topics: ['alerts_closures'] },
      { requestId: 'pr', userMessage: 'Vehicle size limits', snapshot: { planningState: {} } });
    tools.dispose('pr');
    const outcomes = result.providerOutcomes.filter((o) => o.provider === 'direct_official_page' && o.pageReads);
    expect(outcomes.length).toBeGreaterThan(0);
    expect(outcomes[0].pageReads).toEqual([{ reader: 'direct', truncated: true, fallbackFrom: 'context_dev', fallbackReason: 'queue_timeout' }]);
    expect(JSON.stringify(result.providerOutcomes)).not.toContain('Long official page text');
  });
});

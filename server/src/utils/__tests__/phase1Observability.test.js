'use strict';

const express = require('express');
const request = require('supertest');
const mcpBypass = require('../../middleware/mcpBypass');
const { requestContext, getRequestContext, validCorrelationId } = require('../requestContext');
const { deploymentInfo } = require('../deploymentInfo');
const { resolveRequestDeadlineMs, getGenerationBudgetConfig } = require('../../config/trailieRequestBudget');
const { createTurnReporter, classifyTurnOutcome, summarizeTurn } = require('../../services/trailieTurnObservability');

const KEY = 'test-only-mcp-key-abcdefghijkl';

function app() {
  const a = express();
  a.use(mcpBypass);
  a.use(requestContext);
  a.use('/api/mcp', require('../../routes/mcpTrust'));
  a.get('/ctx', (req, res) => res.json(getRequestContext()));
  return a;
}

beforeEach(() => { process.env.MCP_BYPASS_KEY = KEY; });
afterAll(() => { delete process.env.MCP_BYPASS_KEY; });

describe('request context', () => {
  test('validates correlation ids strictly', () => {
    expect(validCorrelationId('mcp-1234567890')).toBe('mcp-1234567890');
    for (const bad of ['short', 'has space 12345', 'x'.repeat(129), '<script>alert(1)</script>', null, 42]) {
      expect(validCorrelationId(bad)).toBeNull();
    }
  });

  test('AsyncLocalStorage carries id and verified source into handlers', async () => {
    const trusted = await request(app()).get('/ctx').set('X-TrailVerse-MCP-Key', KEY)
      .set('X-TrailVerse-Correlation-Id', 'mcp-abcdef123456');
    expect(trusted.body).toEqual({ correlationId: 'mcp-abcdef123456', source: 'mcp' });
    const web = await request(app()).get('/ctx').set('X-TrailVerse-Correlation-Id', 'mcp-abcdef123456');
    expect(web.body.source).toBe('web');
    expect(web.body.correlationId).toMatch(/^api-[0-9a-f-]{36}$/);
  });
});

describe('MCP key verification endpoint', () => {
  test('reports a match only when the presented key matches, and never returns key material', async () => {
    const match = await request(app()).get('/api/mcp/trust').set('X-TrailVerse-MCP-Key', KEY);
    expect(match.body).toEqual({ trusted: true, source: 'mcp' });
    const mismatch = await request(app()).get('/api/mcp/trust').set('X-TrailVerse-MCP-Key', KEY + 'x');
    expect(mismatch.body).toEqual({ trusted: false, source: 'web' });
    const none = await request(app()).get('/api/mcp/trust');
    expect(none.body).toEqual({ trusted: false, source: 'web' });
    expect(match.headers['cache-control']).toBe('no-store');
    for (const res of [match, mismatch, none]) expect(res.text).not.toContain(KEY.slice(0, 8));
  });

  test('a backend with no key configured never reports trust', async () => {
    delete process.env.MCP_BYPASS_KEY;
    const res = await request(app()).get('/api/mcp/trust').set('X-TrailVerse-MCP-Key', '');
    expect(res.body.trusted).toBe(false);
  });
});

describe('deployment info', () => {
  test('reports Render commit and branch, and unknown rather than arbitrary values', () => {
    const info = deploymentInfo({ env: { RENDER_GIT_COMMIT: '6d3a81172032f2307250505ff0be577d8dff4d9b', RENDER_GIT_BRANCH: 'master' } });
    expect(info).toMatchObject({ service: 'trailverse-api', commit: '6d3a81172032f2307250505ff0be577d8dff4d9b', branch: 'master', builtAt: 'unknown' });
    const hostile = deploymentInfo({ env: { RENDER_GIT_COMMIT: 'postgres://user:pass@host', APP_BUILD_BRANCH: 'a b;rm', APP_BUILD_TIME: 'nope' } });
    expect(hostile).toMatchObject({ commit: 'unknown', branch: 'unknown', builtAt: 'unknown' });
  });
});

describe('deadline resolution', () => {
  test('off unless configured; MCP header honored only for trusted MCP and clamped', () => {
    expect(resolveRequestDeadlineMs({ headers: {} }, {})).toBeNull();
    expect(resolveRequestDeadlineMs({ headers: { 'x-trailverse-request-budget-ms': '90000' } }, {})).toBeNull();
    expect(resolveRequestDeadlineMs({ isTrustedMcp: true, headers: { 'x-trailverse-request-budget-ms': '90000' } }, {})).toBe(90000);
    expect(resolveRequestDeadlineMs({ isTrustedMcp: true, headers: { 'x-trailverse-request-budget-ms': '10' } }, {})).toBe(5000);
    expect(resolveRequestDeadlineMs({ isTrustedMcp: true, headers: { 'x-trailverse-request-budget-ms': '99999999' } }, {})).toBe(600000);
    expect(resolveRequestDeadlineMs({ headers: {} }, { TRAILIE_REQUEST_DEADLINE_MS: '120000' })).toBe(120000);
  });

  test('generation budget defaults are all off', () => {
    const cfg = getGenerationBudgetConfig({});
    expect(cfg.enabled).toBe(false);
    expect(cfg.globalDailyUsd).toBe(0);
    expect(cfg.maxModelCallsPerTurn).toBe(4);
    expect(Object.values(cfg.perSource).every(p => p.dailyUsd === 0 && p.maxConcurrent === 0 && p.maxTurnsPerWindow === 0)).toBe(true);
  });
});

describe('turn telemetry', () => {
  test('outcome classes keep refusals, cancellations and timeouts apart from failures', () => {
    expect(classifyTurnOutcome({ httpStatus: 200 })).toBe('success');
    expect(classifyTurnOutcome({ httpStatus: 422, code: 'mutation_rejected' })).toBe('model_failure');
    expect(classifyTurnOutcome({ httpStatus: 400, code: 'invalid_message' })).toBe('validation_failure');
    expect(classifyTurnOutcome({ httpStatus: 429, code: 'guest_turn_allowance_exhausted' })).toBe('rate_limited');
    expect(classifyTurnOutcome({ httpStatus: 503, code: 'persistence_failed' })).toBe('upstream_dependency_failure');
    expect(classifyTurnOutcome({ httpStatus: 504, code: 'request_deadline_exceeded', deadlineHit: true })).toBe('timeout');
    expect(classifyTurnOutcome({ httpStatus: 499, cancelled: true })).toBe('cancellation');
  });

  test('summary omits traveler content and ids', () => {
    const summary = summarizeTurn({ route: 'chat-anonymous', responseId: 'r-1', httpStatus: 200, startedAt: Date.now(),
      telemetry: { modelCalls: 2, costStatus: 'priced', modelCostUsd: 0.04, calls: [{ usage: { inputTokens: 5, outputTokens: 2 }, latencyMs: 1200.4 }] } });
    expect(summary).toMatchObject({ outcome: 'success', modelCalls: 2, costRecordedUsd: 0.04, costBasis: 'recorded' });
    expect(summary.timings.modelLatencyMs).toEqual([1200]);
  });

  test('PostHog delivery failure and rejection never throw', async () => {
    const lines = [];
    const warn = jest.fn();
    const rejecting = createTurnReporter({ log: l => lines.push(l), env: { POSTHOG_PROJECT_TOKEN: 't' }, warn,
      fetchImpl: async () => ({ ok: false, status: 401 }) });
    await expect(rejecting({ event: 'trailie_turn_completed', at: new Date().toISOString(), source: 'mcp' })).resolves.toBe(false);
    const throwing = createTurnReporter({ log: () => {}, env: { POSTHOG_PROJECT_TOKEN: 't' }, warn: () => {},
      fetchImpl: async () => { throw new Error('network down'); } });
    await expect(throwing({ event: 'trailie_turn_completed', at: new Date().toISOString() })).resolves.toBe(false);
    const off = createTurnReporter({ log: l => lines.push(l), env: {}, fetchImpl: jest.fn() });
    await expect(off({ event: 'e', at: 'x' })).resolves.toBe(false);
    expect(lines.every(l => l.startsWith('[Trailie turn] '))).toBe(true);
  });

  test('PostHog payload uses the turn event, a source-level distinct id and no person profile', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: true }));
    const report = createTurnReporter({ log: () => {}, env: { POSTHOG_PROJECT_TOKEN: 'phc_test', POSTHOG_HOST: 'https://us.i.posthog.com/' }, fetchImpl });
    await report({ event: 'trailie_turn_completed', at: '2026-12-15T00:00:00.000Z', source: 'mcp', outcome: 'success' });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://us.i.posthog.com/capture/');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ event: 'trailie_turn_completed', distinct_id: 'trailie-mcp',
      properties: { source: 'mcp', outcome: 'success', $process_person_profile: false } });
  });
});

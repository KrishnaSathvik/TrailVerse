'use strict';

// Phase 1 (observability, deadline, cancellation, generation budget) on the
// shared planner route, without MongoDB: the guest ledger, guest store and
// session model are replaced by in-memory stand-ins. Model calls are mocks.

const express = require('express');
const http = require('http');
const request = require('supertest');

const mockGuestTurn = { fail: jest.fn(async () => ({})), settle: jest.fn(async () => ({})) };
jest.mock('../../services/guestTurnScope', () => {
  const actual = jest.requireActual('../../services/guestTurnScope');
  return { ...actual, openGuestTurn: jest.fn(async () => ({ admitted: true, ...mockGuestTurn,
    quota: { completedGuestTurns: 0, remainingAllowance: 5 } })) };
});
jest.mock('../../services/trailieSimpleGuestStore', () => ({
  createSimpleGuestStore: () => ({
    load: async () => ({}),
    commit: async () => ({ ok: true, quota: { completedGuestTurns: 1, remainingAllowance: 4 } }),
  }),
}));

const mcpBypass = require('../../middleware/mcpBypass');
const { requestContext } = require('../../utils/requestContext');
const { createModelFirstRouter } = require('../modelFirstTrailie');
const { createGenerationBudget, REFUSAL } = require('../../services/trailieGenerationBudget');
const { getGenerationBudgetConfig } = require('../../config/trailieRequestBudget');
const { GUEST_TURN_FAILURE_CODES } = require('../../services/guestTurnScope');

const KEY = 'test-only-mcp-key-0123456789';
const answer = text => ({ completionStatus: 'completed', outputText: text, toolCalls: [], provider: 'openai',
  model: 'gpt-6.1-sol', costStatus: 'priced', costUsd: 0.01, usage: { inputTokens: 1000, outputTokens: 200 } });

function build({ model, budget = null, resolveDeadlineMs, reports = [] } = {}) {
  const fakeClient = { timeout: 180000, responses: { create: jest.fn(async () => ({ usage: { input_tokens: 10, output_tokens: 5 } })) } };
  const dependencies = jest.fn(({ wrapClient = c => c } = {}) => {
    const client = wrapClient(fakeClient);
    return {
      model: async (args) => model(args, client),
      verifyMemory: async () => ({ status: 'unavailable', receipt: null }),
      travelTools: { definitions: [], execute: jest.fn() },
    };
  });
  const router = createModelFirstRouter({
    dependencies, observe: () => {}, recordTurn: async () => {}, recordMutationOutcome: async () => {},
    AnonymousSession: { findOrCreateSession: async () => ({}) },
    fairUse: { costMonitor: { recordTurnSpend: async () => {} } },
    budget, ...(resolveDeadlineMs ? { resolveDeadlineMs } : {}),
    reportTurn: summary => { reports.push(summary); return Promise.resolve(true); },
  });
  const app = express();
  app.use(express.json());
  app.use(mcpBypass);
  app.use(requestContext);
  app.use('/api/ai', router);
  return { app, reports, fakeClient, dependencies };
}

const waitFor = async (predicate, tries = 200) => {
  for (let i = 0; i < tries; i += 1) { if (predicate()) return true; await new Promise(r => setTimeout(r, 10)); }
  return false;
};

beforeEach(() => {
  process.env.TRAILIE_RUNTIME = 'model_first';
  process.env.MCP_BYPASS_KEY = KEY;
  mockGuestTurn.fail.mockClear();
  mockGuestTurn.settle.mockClear();
});
afterAll(() => { delete process.env.MCP_BYPASS_KEY; });

test('trusted MCP correlation id flows to the response header and the turn summary', async () => {
  const { app, reports } = build({ model: async () => answer('Here is your plan.') });
  const res = await request(app).post('/api/ai/plan-itinerary')
    .set('X-TrailVerse-MCP-Key', KEY).set('X-TrailVerse-Correlation-Id', 'mcp-0123456789abcdef')
    .send({ messages: [{ role: 'user', content: 'Plan 2 days in Zion' }], metadata: { formData: { travelMonth: 'May' } } });
  expect(res.status).toBe(200);
  expect(res.headers['x-correlation-id']).toBe('mcp-0123456789abcdef');
  expect(await waitFor(() => reports.length === 1)).toBe(true);
  expect(reports[0]).toMatchObject({ event: 'trailie_turn_completed', correlationId: 'mcp-0123456789abcdef',
    source: 'mcp', audience: 'mcp', route: 'plan-itinerary', outcome: 'success', httpStatus: 200,
    planningMode: 'month', modelCalls: 1, cancelled: false, timedOut: false, retries: 0 });
  expect(reports[0].tokens).toEqual({ input: 1000, output: 200, cached: 0, reasoning: 0 });
  expect(JSON.stringify(reports[0])).not.toMatch(/Zion|Plan 2 days/);
});

test('a website caller cannot choose the correlation id or claim the MCP source', async () => {
  const { app, reports } = build({ model: async () => answer('Hi') });
  const res = await request(app).post('/api/ai/plan-itinerary')
    .set('X-TrailVerse-Correlation-Id', 'mcp-spoofed-0000000000').set('X-TrailVerse-MCP-Key', 'wrong-key')
    .send({ message: 'Plan 1 day in Acadia' });
  expect(res.status).toBe(200);
  expect(res.headers['x-correlation-id']).toMatch(/^api-/);
  await waitFor(() => reports.length === 1);
  expect(reports[0]).toMatchObject({ source: 'web', audience: 'web_guest' });
});

test('request deadline cancels the model call, returns a specific timeout and records the stage', async () => {
  let observedSignal = null;
  const model = ({ signal }) => new Promise((resolve, reject) => {
    observedSignal = signal;
    signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
  });
  const { app, reports } = build({ model, resolveDeadlineMs: () => 50 });
  const res = await request(app).post('/api/ai/plan-itinerary').set('X-TrailVerse-MCP-Key', KEY)
    .send({ message: 'Plan 3 days in Yellowstone' });
  expect(res.status).toBe(504);
  expect(res.body).toMatchObject({ success: false, code: 'request_deadline_exceeded' });
  expect(res.body.error).toMatch(/took too long/);
  expect(observedSignal.aborted).toBe(true);
  expect(mockGuestTurn.fail).toHaveBeenCalledWith(GUEST_TURN_FAILURE_CODES.PROVIDER_TIMEOUT);
  await waitFor(() => reports.length === 1);
  expect(reports[0]).toMatchObject({ outcome: 'timeout', timedOut: true, deadlineMs: 50, lastStage: 'understanding_request' });
});

test('no deadline is applied unless configured (default website behavior)', async () => {
  const { app, reports } = build({ model: async () => { await new Promise(r => setTimeout(r, 80)); return answer('ok'); } });
  const res = await request(app).post('/api/ai/plan-itinerary').send({ message: 'Plan 1 day in Zion' });
  expect(res.status).toBe(200);
  await waitFor(() => reports.length === 1);
  expect(reports[0]).toMatchObject({ deadlineMs: null, timedOut: false, outcome: 'success' });
});

test('client disconnect cancels downstream work and settles the budget, with no deadline set', async () => {
  let observedSignal = null;
  const settled = jest.fn(async () => ({ usd: 0, basis: 'recorded' }));
  const budget = { admitTurn: async () => ({ admitted: true, turn: { guardClient: c => c, settle: settled, stoppedCode: null } }) };
  const model = ({ signal }) => new Promise((resolve, reject) => {
    observedSignal = signal;
    signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
  });
  const { app, reports } = build({ model, budget });
  const server = http.createServer(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    const { port } = server.address();
    const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: '/api/ai/plan-itinerary',
      headers: { 'Content-Type': 'application/json' } });
    req.on('error', () => {});
    req.end(JSON.stringify({ message: 'Plan 2 days in Glacier' }));
    expect(await waitFor(() => observedSignal !== null)).toBe(true);
    req.destroy();
    expect(await waitFor(() => observedSignal.aborted)).toBe(true);
    expect(await waitFor(() => settled.mock.calls.length === 1)).toBe(true);
    expect(await waitFor(() => reports.length === 1)).toBe(true);
    expect(reports[0]).toMatchObject({ cancelled: true, timedOut: false, outcome: 'cancellation' });
    expect(mockGuestTurn.fail).toHaveBeenCalledWith(GUEST_TURN_FAILURE_CODES.CLIENT_DISCONNECTED);
  } finally {
    await new Promise(r => server.close(r));
  }
});

test('a budget refusal answers before any paid call and does not count the guest turn', async () => {
  const model = jest.fn(async () => answer('never'));
  const budget = { admitTurn: async () => ({ admitted: false, status: 429, code: REFUSAL.DAILY,
    message: 'Trailie has reached its planning capacity for today. Park search and details still work.' }) };
  const { app, reports, dependencies } = build({ model, budget });
  const res = await request(app).post('/api/ai/plan-itinerary').set('X-TrailVerse-MCP-Key', KEY)
    .send({ message: 'Plan 3 days in Zion' });
  expect(res.status).toBe(429);
  expect(res.body).toMatchObject({ code: REFUSAL.DAILY, retryable: true });
  expect(model).not.toHaveBeenCalled();
  expect(dependencies).not.toHaveBeenCalled();
  expect(mockGuestTurn.fail).toHaveBeenCalledWith(GUEST_TURN_FAILURE_CODES.PREFLIGHT_BLOCKED);
  await waitFor(() => reports.length === 1);
  expect(reports[0]).toMatchObject({ outcome: 'rate_limited', code: REFUSAL.DAILY, source: 'mcp' });
});

test('the shared guard stops a paid call past the per-turn limit, MCP traffic included', async () => {
  const budget = createGenerationBudget({ config: () => getGenerationBudgetConfig({
    TRAILIE_GENERATION_BUDGET_ENABLED: 'true', TRAILIE_MAX_MODEL_CALLS_PER_TURN: '1' }) });
  // The mocked planner tries two paid calls in one turn.
  const model = async (args, client) => {
    await client.responses.create({}, { signal: args.signal });
    await client.responses.create({}, { signal: args.signal });
    return answer('two calls');
  };
  const { app, reports, fakeClient } = build({ model, budget });
  const res = await request(app).post('/api/ai/plan-itinerary').set('X-TrailVerse-MCP-Key', KEY)
    .send({ message: 'Plan 3 days in Zion' });
  expect(fakeClient.responses.create).toHaveBeenCalledTimes(1);
  expect(res.status).toBe(429);
  expect(res.body.code).toBe(REFUSAL.TURN_CALLS);
  await waitFor(() => reports.length === 1);
  expect(reports[0]).toMatchObject({ outcome: 'rate_limited', code: REFUSAL.TURN_CALLS });
});

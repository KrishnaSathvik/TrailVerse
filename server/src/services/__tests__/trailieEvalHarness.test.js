'use strict';

/**
 * Guards for the evaluation harness in scripts/trailie-eval. No model calls:
 * these test planning, estimates, budget gating, record privacy, scenario
 * hygiene, and that evaluation material never leaks into the runtime.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const { SCENARIOS } = require('../../../scripts/trailie-eval/scenarios');
const { CRITERIA } = require('../../../scripts/trailie-eval/rubric');
const H = require('../../../scripts/trailie-eval/harness');

const SERVER_ROOT = path.resolve(__dirname, '../../..');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (entry.name !== '__tests__') walk(full, out); } else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

describe('scenarios', () => {
  test('six Reddit cases and ten unfamiliar ones, unique ids', () => {
    expect(SCENARIOS.filter((s) => s.source === 'reddit')).toHaveLength(6);
    expect(SCENARIOS.filter((s) => s.source === 'generalization')).toHaveLength(10);
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(16);
  });

  test('every scenario has traveler turns and decision-focus questions, never an expected answer', () => {
    for (const s of SCENARIOS) {
      expect(s.turns.length).toBeGreaterThan(0);
      expect(s.decisionFocus.length).toBeGreaterThanOrEqual(3);
      for (const q of s.decisionFocus) expect(q.trim().endsWith('?')).toBe(true);
      for (const key of Object.keys(s)) expect(key).not.toMatch(/expect|answer|golden|reference/i);
    }
  });

  test('MCP coverage is explicit: args when overlapping, a reason when not', () => {
    for (const s of SCENARIOS) {
      if (s.mcp) {
        expect(typeof s.mcp.park_code).toBe('string');
        expect(s.mcp.number_of_days).toBeLessThanOrEqual(14);
      } else {
        expect(typeof s.mcpReason).toBe('string');
      }
    }
    expect(SCENARIOS.filter((s) => s.mcp).length).toBeGreaterThanOrEqual(8);
  });

  test('covers the required decision shapes', () => {
    const kinds = new Set(SCENARIOS.map((s) => s.kind));
    for (const kind of ['day_feasibility', 'short_factual', 'comparison', 'multi_turn_switch', 'seasonal_uncertainty', 'availability_uncertainty']) {
      expect(kinds.has(kind)).toBe(true);
    }
    expect(SCENARIOS.some((s) => s.turns.length > 1)).toBe(true);
  });
});

describe('rubric', () => {
  test('covers the agreed criteria with three anchored levels each', () => {
    expect(CRITERIA.map((c) => c.id)).toEqual(['grounding', 'feasibility', 'intent', 'alternatives', 'uncertainty', 'length', 'verification']);
    for (const c of CRITERIA) expect(c.levels).toHaveLength(3);
  });
});

describe('runtime isolation', () => {
  test('no runtime module imports the evaluation harness', () => {
    const offenders = walk(path.join(SERVER_ROOT, 'src'))
      .filter((file) => /trailie-eval/.test(fs.readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });

  test('rubric and decision-focus text do not appear in the active Trailie policy', () => {
    const policy = fs.readFileSync(path.join(SERVER_ROOT, 'src/prompts/trailieModelFirstPolicy.js'), 'utf8');
    for (const c of CRITERIA) for (const level of c.levels) expect(policy).not.toContain(level);
    for (const s of SCENARIOS) for (const q of s.decisionFocus) expect(policy).not.toContain(q);
  });
});

describe('planning and cost', () => {
  test('MCP runs exist only for overlapping scenarios', () => {
    const runs = H.planRuns(SCENARIOS);
    expect(runs.filter((r) => r.surface === 'web')).toHaveLength(16);
    expect(runs.filter((r) => r.surface === 'mcp')).toHaveLength(SCENARIOS.filter((s) => s.mcp).length);
    expect(H.planRuns(SCENARIOS, { surfaces: ['web'], only: ['gen-short-factual'] })).toEqual([
      { scenarioId: 'gen-short-factual', surface: 'web', variant: 'current', turns: 1 },
    ]);
  });

  test('a full single-variant run is estimated inside the approved cap', () => {
    const estimate = H.estimateCost(H.planRuns(SCENARIOS));
    expect(estimate.usdMax).toBeLessThanOrEqual(H.HARD_BUDGET_CAP_USD);
    expect(estimate.modelCallsMax).toBe(estimate.turns * 3);
  });

  test('live budget must be explicit and within $10', () => {
    expect(() => H.resolveBudget(undefined)).toThrow('budget_required');
    expect(() => H.resolveBudget('0')).toThrow('budget_required');
    expect(() => H.resolveBudget('25')).toThrow('budget_over_cap');
    expect(H.resolveBudget('10')).toBe(10);
  });
});

describe('records', () => {
  const telemetry = {
    responseId: 'r1', terminalStatus: 'complete', modelCalls: 2, toolCalls: 1, corrections: 0, modelCostUsd: 0.11, latencyMs: 9000,
    tools: [{
      name: 'read_travel', requestedTopics: ['alerts_closures'], status: 'ok',
      requestedGoal: 'my private trip with my sister', namedEntities: ['Olympic'], constraints: { budget: 'secret' },
      providerOutcomes: [{ provider: 'nps', topic: 'alerts_closures', status: 'ok', reasonCode: null, durationMs: 300 }],
      fulfilledFacts: [{ evidenceId: 'e1', topic: 'alerts_closures' }],
    }],
  };

  test('telemetry keeps tools, providers and cost but drops free text and entities', () => {
    const summary = H.summarizeTelemetry(telemetry);
    expect(summary.tools[0]).toEqual({
      name: 'read_travel', topics: ['alerts_closures'], status: 'ok',
      providers: [{ provider: 'nps', topic: 'alerts_closures', status: 'ok', reasonCode: null, durationMs: 300 }], evidenceCount: 1, routeLegs: null,
    });
    expect(JSON.stringify(summary)).not.toMatch(/sister|secret|Olympic/);
  });

  test('result rows never include anonymous ids and summaries aggregate per surface', () => {
    const row = H.resultRow({ scenarioId: 's', surface: 'web', variant: 'v', turnIndex: 0, prompt: 'p', httpStatus: 200,
      body: { anonymousId: 'guest_x', content: 'Answer', hasItinerary: true }, telemetry, wallMs: 1200 });
    expect(JSON.stringify(row)).not.toContain('guest_x');
    const summary = H.summarize([row, { ...row, surface: 'mcp', httpStatus: 500, hasItinerary: false }]);
    expect(summary.bySurface.web).toMatchObject({ turns: 1, errors: 0, turnsWithResearch: 1, turnsWithItinerary: 1, turnsWithLegs: 0, legsMeasured: 0 });
    const withLegs = H.resultRow({ scenarioId: 's', surface: 'web', variant: 'v', turnIndex: 0, prompt: 'p', httpStatus: 200, body: {},
      telemetry: { ...telemetry, tools: [{ ...telemetry.tools[0], routeLegs: { requested: 3, measured: 2, unresolved: 1, notMeasured: 0 } }] }, wallMs: 1 });
    expect(H.summarize([withLegs]).bySurface.web).toMatchObject({ turnsWithLegs: 1, legsMeasured: 2, legsUnknown: 1 });
    expect(summary.bySurface.mcp.errors).toBe(1);
    expect(H.scoringSheet([row], SCENARIOS.map((s) => ({ ...s, id: 's' })).slice(0, 1))).toMatch(/\| Factual grounding \|/);
  });
});

describe('MCP request bridge', () => {
  const python = spawnSync('python3', ['-c', 'import pydantic'], { encoding: 'utf8' });
  const maybe = python.status === 0 ? test : test.skip;

  maybe('uses the production plan_trip builders (turn 1 args + words, later turns as revisions)', () => {
    const { buildMcpRequest } = require('../../../scripts/trailie-eval/run-trailie-eval');
    const switchCase = SCENARIOS.find((s) => s.id === 'gen-destination-switch');
    const first = buildMcpRequest(switchCase, 0, switchCase.turns[0]);
    expect(first.parkCode).toBe('zion');
    expect(first.message).toContain('Zion National Park');
    expect(first.message).toContain(switchCase.turns[0]);
    expect(first.formData).toMatchObject({ days: 3, travelMonth: 'April', adults: 2 });
    const second = buildMcpRequest(switchCase, 1, switchCase.turns[1]);
    expect(second.message).toBe(switchCase.turns[1]);
  });
});

describe('runner mechanics (no spend, no backend)', () => {
  const runner = require('../../../scripts/trailie-eval/run-trailie-eval');

  test('the spending guard reserves per call, settles to real usage, and stops at the cap', async () => {
    const { Responses } = require('openai/resources/responses/responses');
    const Chat = require('openai/resources/chat/completions').Completions;
    const Claude = require('@anthropic-ai/sdk/resources/messages').Messages;
    const saved = [Responses.prototype.create, Chat.prototype.create, Claude.prototype.create];
    Responses.prototype.create = async () => ({ usage: { input_tokens: 10000, output_tokens: 2000, input_tokens_details: { cached_tokens: 0 } } });
    try {
      const meter = runner.meterModelCalls(0.15);
      const body = { model: 'gpt-6.1-sol', max_output_tokens: 10000, input: 'x' };
      await Responses.prototype.create.call({}, body);
      // settled to actual: 10k in @ $2/M + 2k out @ $10/M = $0.04
      expect(meter.calls).toBe(1);
      expect(meter.reservedOrSpent).toBeCloseTo(0.04, 3);
      // each reservation is ~$0.105 (10k max output at $10/M); after two settled calls ($0.08) the third would exceed $0.15
      await Responses.prototype.create.call({}, body);
      await expect(Responses.prototype.create.call({}, body)).rejects.toThrow('eval_budget_exhausted');
      expect(meter.stopReason).toBe('eval_budget_exhausted');
      await expect(Chat.prototype.create.call({}, {})).rejects.toThrow('unexpected_dispatch');
      await expect(Responses.prototype.create.call({}, { ...body, model: 'not-a-model' })).rejects.toThrow('unpriced_model');
    } finally {
      [Responses.prototype.create, Chat.prototype.create, Claude.prototype.create] = saved;
    }
  });

  test('runtime telemetry is captured by responseId and other logs pass through quietly', () => {
    const capture = runner.captureTelemetry();
    try {
      console.info('[Trailie model_first]', JSON.stringify({ responseId: 'r9', tools: [], modelCalls: 2 }));
      console.info('[Trailie model_first]', JSON.stringify({ responseId: 'r9', event: 'content_published' }));
      expect(capture.byResponse.get('r9')).toMatchObject({ modelCalls: 2 });
    } finally {
      capture.restore();
    }
  });

  test('a failed turn skips the rest of that scenario; other scenarios continue', async () => {
    const scenarios = [{ id: 'a', turns: ['1', '2'] }, { id: 'b', turns: ['1'] }];
    const runs = [{ scenarioId: 'a', surface: 'web', variant: 'v', turns: 2 }, { scenarioId: 'b', surface: 'web', variant: 'v', turns: 1 }];
    const send = async ({ run }) => (run.scenarioId === 'a'
      ? { httpStatus: 503, body: { content: '' }, telemetry: null, wallMs: 5 }
      : { httpStatus: 200, body: { content: 'ok' }, telemetry: null, wallMs: 5 });
    const result = await runner.executeRuns({ runs, scenarios, send });
    expect(result.complete).toBe(true);
    expect(result.rows.map((r) => `${r.scenarioId}:${r.turnIndex}:${r.httpStatus}`)).toEqual(['a:0:503', 'b:0:200']);
  });

  test('budget exhaustion stops the whole run cleanly and keeps partial results', async () => {
    const scenarios = [{ id: 'a', turns: ['1'] }, { id: 'b', turns: ['1'] }, { id: 'c', turns: ['1'] }];
    const runs = scenarios.map((s) => ({ scenarioId: s.id, surface: 'web', variant: 'v', turns: 1 }));
    let n = 0;
    const send = async () => { n += 1; if (n === 2) throw new Error('eval_budget_exhausted'); return { httpStatus: 200, body: { content: 'ok' }, wallMs: 1 }; };
    const result = await runner.executeRuns({ runs, scenarios, send });
    expect(result).toMatchObject({ complete: false, stoppedReason: 'eval_budget_exhausted' });
    expect(result.rows).toHaveLength(2);
    expect(result.rows[1].error).toBe('eval_budget_exhausted');
    expect(n).toBe(2);
  });

  test('an existing mongod is only accepted on loopback, with a fresh random database', () => {
    expect(runner.resolveMongoUri(null)).toBeNull();
    expect(runner.resolveMongoUri('mongodb://127.0.0.1:27017/app')).toMatch(/^mongodb:\/\/127\.0\.0\.1:27017\/trailie_eval_[0-9a-f]{12}$/);
    expect(() => runner.resolveMongoUri('mongodb+srv://cluster.example.net/prod')).toThrow('mongo_uri_not_local');
    expect(() => runner.resolveMongoUri('mongodb://db.internal:27017/')).toThrow('mongo_uri_not_local');
  });
});

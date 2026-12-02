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
  test('future 2027 trips are the focus; historical cases are a small re-dated regression set', () => {
    const future = SCENARIOS.filter((s) => s.source === 'future');
    const regression = SCENARIOS.filter((s) => s.source === 'regression');
    expect(future.length).toBeGreaterThanOrEqual(12);
    expect(regression.length).toBeLessThanOrEqual(4);
    expect(future.length + regression.length).toBe(SCENARIOS.length);
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length);
  });

  test('every trip is dated in 2027 or later — no past dates as of Dec 2026', () => {
    for (const s of SCENARIOS) {
      const text = s.turns.join(' ');
      const years = [...text.matchAll(/\b(20\d\d)\b/g)].map((m) => Number(m[1]));
      expect(years.length).toBeGreaterThan(0);
      for (const year of years) expect(year).toBeGreaterThanOrEqual(2027);
      for (const date of [s.mcp?.start_date, s.mcp?.travel_month].filter(Boolean)) expect(date >= '2027').toBe(true);
    }
  });

  test('covers several parks, seasons and travel modes', () => {
    const parks = new Set(SCENARIOS.map((s) => s.id.split('-')[0]).filter((p) => p !== 'reg'));
    expect(parks.size).toBeGreaterThanOrEqual(7);
    const months = new Set(SCENARIOS.flatMap((s) => [...s.turns.join(' ').matchAll(/\b(January|March|April|May|June|July|August|September|October|November)\b/g)].map((m) => m[1])));
    expect(months.size).toBeGreaterThanOrEqual(8);
    expect(SCENARIOS.some((s) => /no car|without a car/i.test(s.turns.join(' ')))).toBe(true);
    expect(SCENARIOS.some((s) => /wheelchair/i.test(s.turns.join(' ')))).toBe(true);
  });

  test('travel-time relevance is a grader label on every scenario, with both values present', () => {
    for (const s of SCENARIOS) expect(typeof s.travelTimeRelevant).toBe('boolean');
    expect(SCENARIOS.filter((s) => s.travelTimeRelevant).length).toBeGreaterThan(3);
    expect(SCENARIOS.filter((s) => !s.travelTimeRelevant).length).toBeGreaterThan(3);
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
    for (const kind of ['day_feasibility', 'short_factual', 'comparison', 'multi_turn_switch', 'seasonal_uncertainty', 'availability_uncertainty', 'multi_destination', 'safety', 'accessibility']) {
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
    expect(runs.filter((r) => r.surface === 'web')).toHaveLength(SCENARIOS.length);
    expect(runs.filter((r) => r.surface === 'mcp')).toHaveLength(SCENARIOS.filter((s) => s.mcp).length);
    expect(H.planRuns(SCENARIOS, { surfaces: ['web'], only: ['glac-2027-07-short-factual'] })).toEqual([
      { scenarioId: 'glac-2027-07-short-factual', surface: 'web', variant: 'current', turns: 1 },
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
    expect(summary.mutationOutcome).toBeNull();
  });

  test('a rejected plan keeps its validator issue codes (codes only) for diagnosis', () => {
    const summary = H.summarizeTelemetry({ ...telemetry, terminalStatus: 'mutation_rejected', mutationOutcome: {
      mutationStatus: 'rejected', mutationIssues: ['day_over_capacity', { code: 'unverified_place', detail: 'Hurricane Ridge' }],
      correctionAttempted: true, correctionIssues: ['day_over_capacity'],
    } });
    expect(summary.mutationOutcome).toEqual({ status: 'rejected', issues: ['day_over_capacity', 'unverified_place'], correctionIssues: ['day_over_capacity'], guidanceLinksRemoved: 0 });
    expect(JSON.stringify(summary)).not.toContain('Hurricane Ridge');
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
    const switchCase = SCENARIOS.find((s) => s.id === 'zion-to-bryce-2027-04-switch');
    const first = buildMcpRequest(switchCase, 0, switchCase.turns[0]);
    expect(first.parkCode).toBe('zion');
    expect(first.message).toContain('Zion National Park');
    expect(first.message).toContain(switchCase.turns[0]);
    expect(first.formData).toMatchObject({ days: 3, startDate: '2027-04-19', adults: 2 });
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
    expect(result.rows.map((r) => `${r.scenarioId}:${r.turnIndex}:${r.httpStatus}`)).toEqual(['a:0:503', 'b:0:200']);
    // The run continued, but it is not complete.
    expect(result).toMatchObject({ complete: false, stoppedReason: null, failedTurns: 1, failedBySurface: { web: 1 }, incompleteReason: 'turn_failures' });
  });

  test('every MCP turn failing (e.g. request builder missing) is never reported as complete', async () => {
    const scenarios = [{ id: 'a', turns: ['1'] }, { id: 'b', turns: ['1'] }];
    const runs = [
      { scenarioId: 'a', surface: 'web', variant: 'v', turns: 1 }, { scenarioId: 'a', surface: 'mcp', variant: 'v', turns: 1 },
      { scenarioId: 'b', surface: 'mcp', variant: 'v', turns: 1 },
    ];
    const send = async ({ run }) => {
      if (run.surface === 'mcp') throw new Error("mcp_request_build_failed: ModuleNotFoundError: No module named 'mcp'");
      return { httpStatus: 200, body: { content: 'ok' }, wallMs: 1 };
    };
    const result = await runner.executeRuns({ runs, scenarios, send });
    expect(result).toMatchObject({ complete: false, failedTurns: 2, failedBySurface: { mcp: 2 }, incompleteReason: 'all_turns_failed:mcp' });
  });

  test('a fully successful run is complete', () => {
    expect(runner.completeness([{ surface: 'web', httpStatus: 200 }, { surface: 'mcp', httpStatus: 200 }]))
      .toEqual({ complete: true, stoppedReason: null, failedTurns: 0 });
  });

  test('arguments split at the first "=" only, so URIs with query strings survive', () => {
    expect(runner.parseArgs(['--mongo-uri=mongodb://127.0.0.1:27118/?replicaSet=trailie_eval', '--live', '--budget-usd=6', 'positional']))
      .toEqual({ 'mongo-uri': 'mongodb://127.0.0.1:27118/?replicaSet=trailie_eval', live: true, 'budget-usd': '6' });
  });

  test('the MCP preflight fails before any spend when the Python builder cannot run', () => {
    const saved = process.env.TRAILIE_EVAL_PYTHON;
    process.env.TRAILIE_EVAL_PYTHON = '/nonexistent/python3';
    try {
      const scenarios = [{ id: 'a', turns: ['hi'], mcp: { park_code: 'yose' } }];
      expect(() => runner.preflightMcp([{ scenarioId: 'a', surface: 'mcp' }], scenarios)).toThrow('mcp_preflight_failed');
      expect(() => runner.preflightMcp([{ scenarioId: 'a', surface: 'web' }], scenarios)).not.toThrow();
    } finally {
      if (saved === undefined) delete process.env.TRAILIE_EVAL_PYTHON; else process.env.TRAILIE_EVAL_PYTHON = saved;
    }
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

describe('before/after comparison', () => {
  const runner = require('../../../scripts/trailie-eval/run-trailie-eval');
  const { compare } = require('../../../scripts/trailie-eval/compare-runs');

  test('the harness can load Trailie from another checkout (same scenarios, rubric and .env)', () => {
    const req = runner.requireFrom(SERVER_ROOT);
    expect(typeof req.resolve('./src/app')).toBe('string');
    expect(req.resolve('openai/resources/responses/responses')).toBe(require.resolve('openai/resources/responses/responses'));
  });

  const row = (scenarioId, content, legs) => H.resultRow({ scenarioId, surface: 'web', variant: 'v', turnIndex: 0, prompt: 'p', httpStatus: 200,
    body: { content, hasItinerary: true, itinerary: { days: [{ stops: [{}, {}], travelEdges: [{ status: 'verified' }, { status: 'unverified' }] }] } },
    telemetry: { tools: [{ name: 'read_travel', routeLegs: legs }] }, wallMs: 1000 });
  const run = (dir, rows) => ({ dir, rows, summary: { complete: true, spendUsd: 1, modelCalls: 2, codeVersion: { commit: dir } } });

  test('blind sheet hides which run is which; the key maps it back; metrics stay numeric', () => {
    const a = run('cd19435', [row('yell-2027-07-family-pacing', 'ANSWER ONE', null), row('grca-2027-08-heat-safety', 'ANSWER THREE', null)]);
    const b = run('02e68e9', [row('yell-2027-07-family-pacing', 'ANSWER TWO', { requested: 3, measured: 3, unresolved: 0, notMeasured: 0 }), row('grca-2027-08-heat-safety', 'ANSWER FOUR', null)]);
    let flip = 0;
    const result = compare(a, b, { random: () => (flip++ % 2) });
    expect(result.sheet).not.toMatch(/cd19435|02e68e9|baseline|after-legs/i);
    expect(result.sheet).toContain('ANSWER ONE');
    expect(result.sheet).toContain('ANSWER TWO');
    expect(result.blindKey['grca-2027-08-heat-safety|web|0']).toEqual({ X: 'A', Y: 'B' }); // keys are sorted: grca draws first
    expect(result.blindKey['yell-2027-07-family-pacing|web|0']).toEqual({ X: 'B', Y: 'A' });
    expect(result.metrics.B.legsByRelevance.web).toEqual({ relevant: { turns: 1, withLegs: 1 }, notRelevant: { turns: 1, withLegs: 0 } });
    expect(result.metrics.A.perScenario['yell-2027-07-family-pacing|web']).toMatchObject({ stopsPerDay: [2], verifiedTransfers: 1 });
  });

  test('runs from a different scenario set are refused', () => {
    const a = run('x', [row('gen-destination-switch', 'old', null)]);
    expect(() => compare(a, run('y', []))).toThrow('scenario_mismatch');
  });
});

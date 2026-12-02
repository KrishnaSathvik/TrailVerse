'use strict';

/**
 * Trailie decision-quality evaluation: website (guest chat route) vs MCP
 * (plan_trip's real request builder → /api/ai/plan-itinerary), same backend.
 *
 * DEFAULT IS A DRY RUN: prints the run plan and a cost estimate, dispatches
 * nothing. A paid run needs BOTH `--live` and `--budget-usd=<n>` (n ≤ 10), and
 * is metered per model call against that cap (reserve-then-settle).
 *
 *   node scripts/trailie-eval/run-trailie-eval.js                # plan + estimate
 *   node scripts/trailie-eval/run-trailie-eval.js --surfaces=web --only=gen-short-factual
 *   node scripts/trailie-eval/run-trailie-eval.js --live --budget-usd=10 --variant=baseline
 *   ... --server-root=/path/to/other/checkout/server  (run THIS harness — same scenarios,
 *       rubric and provider .env — against another commit's Trailie, e.g. the baseline)
 *   ... --mongo-uri=mongodb://127.0.0.1:27017/  (use an existing DISPOSABLE local mongod
 *       instead of downloading one; loopback only, a fresh random database is used)
 *
 * Failures: a non-200 turn is recorded and the rest of that scenario is skipped
 * (later turns depend on it); other scenarios continue. Budget exhaustion or a
 * provider credit error stops the run cleanly: results so far are kept and
 * summary.json says complete:false with the reason. Nothing is retried.
 *
 * Runs in-process against an in-memory MongoDB, never the configured app DB,
 * and never in production. Output (outside the repo by default):
 *   results.jsonl  one row per turn (content, tools, outcome, latency, cost)
 *   summary.json   per-surface latency/cost/research/itinerary counts
 *   scoring.md     grading sheet (rubric.js) — graded by people, not the runtime
 * No user identifiers are recorded; scenarios are synthetic/paraphrased.
 */

const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { createRequire } = require('module');

const HARNESS_SERVER = path.resolve(__dirname, '../..');

/** Require modules from the Trailie checkout under test (default: this one). */
function requireFrom(serverRoot) {
  return createRequire(path.join(serverRoot, 'package.json'));
}

const { SCENARIOS } = require('./scenarios');
const H = require('./harness');

function parseArgs(argv) {
  const args = {};
  for (const raw of argv) {
    if (!raw.startsWith('--')) continue;
    // Split at the FIRST '=' only: values such as a Mongo URI query string contain '='.
    const body = raw.slice(2);
    const eq = body.indexOf('=');
    if (eq === -1) args[body] = true;
    else args[body.slice(0, eq)] = body.slice(eq + 1);
  }
  return args;
}

function list(value) {
  return typeof value === 'string' ? value.split(',').map((v) => v.trim()).filter(Boolean) : null;
}

function buildMcpRequest(scenario, turnIndex, prompt) {
  // Turn 1: plan_trip args + the traveler's own words. Later turns: revision_request.
  const args = turnIndex === 0
    ? { ...scenario.mcp, message: prompt }
    : { park_code: scenario.mcp.park_code, revision_request: prompt };
  const parkLabel = args.park_label || null;
  delete args.park_label;
  const result = spawnSync(process.env.TRAILIE_EVAL_PYTHON || 'python3', [path.resolve(__dirname, '../../../mcp-server/scripts/eval_build_plan_trip_request.py')], {
    input: JSON.stringify({ args, park_label: parkLabel }), encoding: 'utf8', timeout: 20000,
  });
  if (result.status !== 0) throw new Error(`mcp_request_build_failed: ${(result.stderr || '').split('\n').filter(Boolean).pop()}`);
  return JSON.parse(result.stdout);
}

function meterModelCalls(cap, appRequire = require) {
  // Prices always come from the harness checkout, so both runs are metered identically.
  const { resolveModelPrice } = require('../../src/config/trailiePricingRegistry');
  const meter = { reservedOrSpent: 0, calls: 0, cap };
  const Responses = appRequire('openai/resources/responses/responses').Responses;
  const create = Responses.prototype.create;
  Responses.prototype.create = async function metered(body, ...rest) {
    const price = resolveModelPrice({ provider: 'openai', model: body.model, at: new Date() });
    if (!price) throw new Error(`unpriced_model:${body.model}`);
    const reserve = ((Buffer.byteLength(JSON.stringify(body)) + 2048) * price.inputPerMillion * 1.25
      + (body.max_output_tokens || 10000) * price.outputPerMillion) / 1e6;
    if (meter.reservedOrSpent + reserve > cap) { meter.stopReason = 'eval_budget_exhausted'; throw new Error('eval_budget_exhausted'); }
    meter.reservedOrSpent += reserve;
    meter.calls += 1;
    const settle = (usage) => {
      if (!usage) return;
      const cached = usage.input_tokens_details?.cached_tokens || 0;
      const actual = ((usage.input_tokens - cached) * price.inputPerMillion + cached * (price.cacheReadPerMillion ?? price.inputPerMillion)
        + usage.output_tokens * price.outputPerMillion) / 1e6;
      meter.reservedOrSpent -= reserve - actual;
    };
    let result;
    try {
      result = await create.call(this, body, ...rest);
    } catch (error) {
      if (error?.code === 'insufficient_quota' || error?.type === 'insufficient_quota') meter.stopReason = 'insufficient_quota';
      meter.reservedOrSpent -= reserve;
      throw error;
    }
    if (result?.[Symbol.asyncIterator]) {
      return (async function* stream() {
        let usage;
        try { for await (const event of result) { if (event.response?.usage) usage = event.response.usage; yield event; } } finally { settle(usage); }
      })();
    }
    settle(result.usage);
    return result;
  };
  for (const blocked of [
    ['@anthropic-ai/sdk/resources/messages', 'Messages'],
    ['openai/resources/chat/completions', 'Completions'],
  ]) {
    appRequire(blocked[0])[blocked[1]].prototype.create = async () => { throw new Error('unexpected_dispatch'); };
  }
  return meter;
}

/** Collect runtime telemetry events (tools, model calls, cost) by responseId. */
function captureTelemetry() {
  const byResponse = new Map();
  const original = console.info;
  console.info = (...parts) => {
    if (parts[0] === '[Trailie model_first]' && typeof parts[1] === 'string') {
      try {
        const event = JSON.parse(parts[1]);
        if (event?.responseId && Array.isArray(event.tools)) byResponse.set(event.responseId, event);
        return;
      } catch { /* fall through */ }
    }
    if (process.env.TRAILIE_EVAL_VERBOSE) original(...parts);
  };
  return { byResponse, restore: () => { console.info = original; } };
}

/** Loopback-only, disposable database for an existing mongod. */
function resolveMongoUri(raw) {
  if (!raw) return null;
  const url = new URL(raw);
  if (url.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
    throw new Error('mongo_uri_not_local: the eval only uses a disposable loopback mongod');
  }
  url.pathname = `/trailie_eval_${crypto.randomBytes(6).toString('hex')}`;
  return url.toString();
}

const STOP_ERRORS = new Set(['eval_budget_exhausted', 'credit_balance_exhausted', 'insufficient_quota']);

/**
 * Run every planned turn with an injectable `send`, so failure and partial-run
 * handling is testable without a backend or spend.
 */
async function executeRuns({ runs, scenarios, send, onRow = () => {} }) {
  const byId = new Map(scenarios.map((s) => [s.id, s]));
  const rows = [];
  for (const run of runs) {
    const scenario = byId.get(run.scenarioId);
    const state = { anonymousId: crypto.randomUUID(), messages: [] };
    for (const [turnIndex, prompt] of scenario.turns.entries()) {
      let outcome;
      try {
        outcome = await send({ run, scenario, turnIndex, prompt, state });
      } catch (error) {
        const code = error.code || error.message;
        const row = { ...H.resultRow({ scenarioId: run.scenarioId, surface: run.surface, variant: run.variant, turnIndex, prompt,
          httpStatus: null, body: null, telemetry: null, wallMs: null }), error: code };
        rows.push(row);
        onRow(row);
        if (STOP_ERRORS.has(error.message) || STOP_ERRORS.has(error.code)) return { rows, complete: false, stoppedReason: code };
        break;
      }
      const row = H.resultRow({ scenarioId: run.scenarioId, surface: run.surface, variant: run.variant, turnIndex, prompt, ...outcome });
      rows.push(row);
      onRow(row);
      if (outcome.httpStatus !== 200) break;
    }
  }
  return { rows, ...completeness(rows) };
}

/**
 * A run is complete only when every planned turn returned 200. Failed turns do not
 * stop the run, but they make it incomplete; failures are counted per surface so
 * "every MCP turn failed" can never read as a finished run.
 */
function completeness(rows) {
  const failed = rows.filter((r) => r.httpStatus !== 200);
  if (!failed.length) return { complete: true, stoppedReason: null, failedTurns: 0 };
  const failedBySurface = {};
  for (const r of failed) failedBySurface[r.surface] = (failedBySurface[r.surface] || 0) + 1;
  const allFailed = Object.keys(failedBySurface).filter((s) => rows.filter((r) => r.surface === s).every((r) => r.httpStatus !== 200));
  return { complete: false, stoppedReason: null, failedTurns: failed.length, failedBySurface,
    incompleteReason: allFailed.length ? `all_turns_failed:${allFailed.join(',')}` : 'turn_failures' };
}

/** Fail before any spend if the MCP request builder cannot run (e.g. the `mcp` Python package is missing). */
function preflightMcp(runs, scenarios) {
  const run = runs.find((r) => r.surface === 'mcp');
  if (!run) return;
  const scenario = scenarios.find((s) => s.id === run.scenarioId);
  try { buildMcpRequest(scenario, 0, scenario.turns[0]); } catch (error) {
    throw new Error(`mcp_preflight_failed: ${error.message} — install mcp-server/requirements.txt into a venv and put it first on PATH (or set TRAILIE_EVAL_PYTHON)`);
  }
}

async function live({ runs, scenarios, cap, outDir, mongoUri, serverRoot = HARNESS_SERVER }) {
  const appRequire = requireFrom(serverRoot);
  // One provider configuration for every run: the harness checkout's .env.
  require('dotenv').config({ path: path.join(HARNESS_SERVER, '.env') });
  process.chdir(serverRoot);
  if (process.env.NODE_ENV === 'production') throw new Error('local_only');
  process.env.NODE_ENV = 'development';
  process.env.TRAILIE_REVIEW_WORKER_ENABLED = 'false';
  process.env.TRAILIE_REVIEW_ENQUEUE_ENABLED = 'false';
  const meter = meterModelCalls(cap, appRequire);
  const telemetry = captureTelemetry();
  const mongoose = appRequire('mongoose');
  let mongo = null;
  let uri = mongoUri;
  if (!uri) {
    const { MongoMemoryReplSet } = appRequire('mongodb-memory-server');
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1', name: 'trailie_eval' } });
    uri = mongo.getUri();
  }
  process.env.MONGODB_URI = uri;
  let server;
  let result;
  try {
    // Bounded: a bad URI must fail loudly, not leave a pending promise that drains the event loop.
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
    appRequire('./src/config/anonymousChatLimits').ANONYMOUS_USER_MESSAGE_LIMIT = 100;
    const loaded = appRequire('./src/app');
    server = loaded.server;
    const request = appRequire('supertest');
    const send = async ({ run, scenario, turnIndex, prompt, state }) => {
      let route;
      let payload;
      if (run.surface === 'web') {
        state.messages.push({ role: 'user', content: prompt });
        route = '/api/ai/chat-anonymous';
        payload = { anonymousId: state.anonymousId, clientTurnId: crypto.randomUUID(), messages: state.messages, metadata: {} };
      } else {
        const built = buildMcpRequest(scenario, turnIndex, prompt);
        state.messages.push({ role: 'user', content: built.message });
        route = '/api/ai/plan-itinerary';
        payload = { anonymousId: state.anonymousId, messages: state.messages, provider: 'auto',
          metadata: { skipUserContext: true, source: 'mcp', parkCode: built.parkCode || undefined, formData: built.formData } };
      }
      const started = Date.now();
      const res = await request(loaded.app).post(route).set('User-Agent', 'TrailieEval/1').send(payload).timeout({ deadline: 240000 });
      if (meter.stopReason) throw new Error(meter.stopReason);
      const body = res.body?.data || res.body;
      state.anonymousId = body?.anonymousId || state.anonymousId;
      if (body?.content) state.messages.push({ role: 'assistant', content: body.content });
      return { httpStatus: res.status, body, telemetry: telemetry.byResponse.get(body?.responseId), wallMs: Date.now() - started };
    };
    result = await executeRuns({ runs, scenarios, send, onRow: (row) => {
      fs.appendFileSync(path.join(outDir, 'results.jsonl'), `${JSON.stringify(row)}\n`);
      process.stdout.write(`${row.scenarioId} ${row.surface} t${row.turnIndex + 1}: ${row.httpStatus ?? row.error} ${row.responseStatus || ''} ${row.wallMs ?? '-'}ms $${meter.reservedOrSpent.toFixed(3)}\n`);
    } });
  } finally {
    telemetry.restore();
    server?.close();
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.disconnect();
    await mongo?.stop();
  }
  return { ...result, meter };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const surfaces = list(args.surfaces) || H.SURFACES;
  const only = list(args.only);
  const variant = typeof args.variant === 'string' ? args.variant : 'current';
  const runs = H.planRuns(SCENARIOS, { surfaces, only, variant });
  const estimate = H.estimateCost(runs);
  const skippedMcp = SCENARIOS.filter((s) => !s.mcp && (!only || only.includes(s.id)))
    .map((s) => ({ id: s.id, reason: s.mcpReason }));
  console.log(JSON.stringify({ mode: args.live ? 'live' : 'dry_run', variant, surfaces, runs, estimate, skippedMcp }, null, 2));
  if (!args.live) {
    console.log('\nDry run only — nothing dispatched. Re-run with --live --budget-usd=<n≤10> after approval.');
    return;
  }
  const cap = H.resolveBudget(args['budget-usd']);
  preflightMcp(runs, SCENARIOS);
  const outDir = typeof args.out === 'string' ? args.out : fs.mkdtempSync(path.join(os.tmpdir(), `trailie-eval-${variant}-`));
  fs.mkdirSync(outDir, { recursive: true });
  const mongoUri = resolveMongoUri(typeof args['mongo-uri'] === 'string' ? args['mongo-uri'] : null);
  const serverRoot = typeof args['server-root'] === 'string' ? path.resolve(args['server-root']) : HARNESS_SERVER;
  const gitAt = (cwd, gitArgs) => spawnSync('git', gitArgs, { cwd, encoding: 'utf8' }).stdout.trim() || null;
  const { rows, meter, complete, stoppedReason, failedTurns, failedBySurface, incompleteReason } = await live({ runs, scenarios: SCENARIOS, cap, outDir, mongoUri, serverRoot });
  // The Trailie code under test and the harness/scenarios used, recorded separately.
  const commit = gitAt(serverRoot, ['rev-parse', 'HEAD']);
  const dirty = Boolean(gitAt(serverRoot, ['status', '--porcelain']));
  const harnessCommit = gitAt(HARNESS_SERVER, ['rev-parse', 'HEAD']);
  const summary = { ...H.summarize(rows, SCENARIOS), codeVersion: { commit, dirty, harnessCommit, serverRoot }, complete, stoppedReason,
    failedTurns, ...(failedBySurface ? { failedBySurface, incompleteReason } : {}), plannedRuns: runs.length,
    spendUsd: +meter.reservedOrSpent.toFixed(4), modelCalls: meter.calls, cap };
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));
  fs.writeFileSync(path.join(outDir, 'scoring.md'), H.scoringSheet(rows, SCENARIOS));
  console.log(JSON.stringify(summary, null, 2));
  console.log(`\nWrote ${outDir}/results.jsonl, summary.json, scoring.md`);
}

if (require.main === module) {
  // Non-zero unless main() resolves: if a pending promise ever lets the event loop
  // drain (e.g. a hung DB connect), the process must not report success.
  process.exitCode = 1;
  process.on('beforeExit', () => console.error('EVAL_FAILED event loop drained before the run finished'));
  main().then(() => process.exit(0)).catch((error) => {
    console.error('EVAL_FAILED', error.message);
    process.exit(1);
  });
}

module.exports = { parseArgs, buildMcpRequest, meterModelCalls, captureTelemetry, executeRuns, completeness, preflightMcp, resolveMongoUri, requireFrom };

'use strict';

// Offline tests for the shared generation budget. A small in-memory stand-in
// implements exactly the Mongo operations the service uses (conditional
// $expr upserts, $inc, conditional status flips), each applied atomically,
// so concurrent admissions can be exercised without a database.

const { createGenerationBudget, REFUSAL, worstCaseCallUsd, usageCostUsd } = require('../trailieGenerationBudget');
const { getGenerationBudgetConfig } = require('../../config/trailieRequestBudget');

function fieldValue(doc, ref) {
  return typeof ref === 'string' && ref.startsWith('$') ? (doc[ref.slice(1)] || 0) : ref;
}
function evalExpr(doc, expr) {
  if (expr.$add) return expr.$add.reduce((sum, part) => sum + fieldValue(doc, part), 0);
  if (expr.$lte) return evalExpr(doc, expr.$lte[0]) <= expr.$lte[1];
  throw new Error('unsupported expr');
}
function matches(doc, filter) {
  return Object.entries(filter).every(([key, value]) => {
    if (key === '$expr') return evalExpr(doc, value);
    if (value && typeof value === 'object' && value.$lte instanceof Date) return doc[key] <= value.$lte;
    return doc[key] === value;
  });
}
function applyUpdate(doc, update, inserting) {
  for (const [k, v] of Object.entries(update.$inc || {})) doc[k] = (doc[k] || 0) + v;
  for (const [k, v] of Object.entries(update.$set || {})) doc[k] = v;
  if (inserting) for (const [k, v] of Object.entries(update.$setOnInsert || {})) doc[k] = v;
}
function fakeModel() {
  const docs = new Map();
  const tick = () => new Promise(r => setImmediate(r));
  return {
    docs,
    failNext: null,
    async findOneAndUpdate(filter, update, opts = {}) {
      await tick();
      if (this.failNext) { const e = this.failNext; this.failNext = null; throw e; }
      const doc = docs.get(filter._id);
      if (doc && matches(doc, filter)) { applyUpdate(doc, update, false); return { ...doc }; }
      if (!opts.upsert) return null;
      if (doc) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
      const created = { _id: filter._id, spentUsd: 0, reservedUsd: 0, count: 0 };
      applyUpdate(created, update, true);
      docs.set(filter._id, created);
      return { ...created };
    },
    async updateOne(filter, update) { await tick(); const doc = docs.get(filter._id); if (doc) applyUpdate(doc, update, false); },
    findById(id) { return { lean: async () => (docs.has(id) ? { ...docs.get(id) } : null) }; },
    find(filter) {
      return { limit: () => ({ lean: async () => [...docs.values()].filter(d => matches(d, filter)).map(d => ({ ...d })) }) };
    },
    async create(doc) { await tick(); docs.set(doc._id, { ...doc }); return doc; },
  };
}
function fakeLeases(max = Infinity) {
  let active = 0;
  return {
    get active() { return active; },
    async acquire({ maxActivePerUser }) {
      if (active >= Math.min(max, maxActivePerUser)) return { admitted: false, code: 'busy' };
      active += 1; let released = false;
      return { admitted: true, lease: { release: async () => { if (!released) { released = true; active -= 1; } } } };
    },
  };
}
const env = extra => getGenerationBudgetConfig({ TRAILIE_GENERATION_BUDGET_ENABLED: 'true', ...extra });
const NOW = Date.parse('2026-12-15T12:00:00Z');

function setup(extraEnv = {}, { leases = fakeLeases(), clock = { t: NOW } } = {}) {
  const BudgetModel = fakeModel();
  const ReservationModel = fakeModel();
  const budget = createGenerationBudget({ config: () => env(extraEnv), BudgetModel, ReservationModel, leases,
    now: () => clock.t, log: () => {} });
  return { budget, BudgetModel, ReservationModel, leases, clock };
}

test('disabled by default: every turn is admitted and nothing is stored', async () => {
  const BudgetModel = fakeModel();
  const budget = createGenerationBudget({ config: () => getGenerationBudgetConfig({}), BudgetModel, ReservationModel: fakeModel(), leases: fakeLeases(0) });
  const admitted = await budget.admitTurn({ source: 'mcp' });
  expect(admitted.admitted).toBe(true);
  expect(admitted.turn.enforcing).toBe(false);
  expect(BudgetModel.docs.size).toBe(0);
});

test('worst-case and usage pricing use the repo price registry', () => {
  const cfg = env({});
  // 40k input at $2/M + 10k output at $10/M
  expect(worstCaseCallUsd(cfg, NOW)).toBeCloseTo(0.18, 6);
  expect(usageCostUsd({ input_tokens: 10000, output_tokens: 2000 }, NOW)).toBeCloseTo(0.04, 6);
});

test('concurrent admissions never exceed the daily cap (atomic reservation)', async () => {
  // Each turn reserves 4 calls x $0.18 = $0.72; a $2.00 cap fits exactly two.
  const { budget, BudgetModel } = setup({ TRAILIE_DAILY_BUDGET_USD_MCP: '2' });
  const results = await Promise.all(Array.from({ length: 6 }, () => budget.admitTurn({ source: 'mcp' })));
  expect(results.filter(r => r.admitted)).toHaveLength(2);
  expect(results.filter(r => !r.admitted).every(r => r.code === REFUSAL.DAILY && r.status === 429)).toBe(true);
  const day = BudgetModel.docs.get('day:2026-12-15:mcp');
  expect(day.reservedUsd).toBeCloseTo(1.44, 6);
});

test('settle reconciles the reservation to the recorded cost and frees the cap', async () => {
  const { budget, BudgetModel, ReservationModel } = setup({ TRAILIE_DAILY_BUDGET_USD: '1' });
  const first = await budget.admitTurn({ source: 'web_guest' });
  expect(first.admitted).toBe(true);
  expect((await budget.admitTurn({ source: 'web_guest' })).admitted).toBe(false); // 0.72 + 0.72 > 1
  const charge = await first.turn.settle({ telemetry: { costStatus: 'priced', modelCostUsd: 0.05, calls: [] } });
  expect(charge).toEqual({ usd: 0.05, basis: 'recorded' });
  const day = BudgetModel.docs.get('day:2026-12-15:global');
  expect(day.reservedUsd).toBeCloseTo(0, 6);
  expect(day.spentUsd).toBeCloseTo(0.05, 6);
  expect([...ReservationModel.docs.values()][0].status).toBe('settled');
  expect((await budget.admitTurn({ source: 'web_guest' })).admitted).toBe(true);
  // Settling twice never double-charges.
  await first.turn.settle({ telemetry: { costStatus: 'priced', modelCostUsd: 0.05, calls: [] } });
  expect(BudgetModel.docs.get('day:2026-12-15:global').spentUsd).toBeCloseTo(0.05, 6);
});

test('unknown cost is charged at the worst case, never under-charged', async () => {
  const { budget, BudgetModel } = setup({ TRAILIE_DAILY_BUDGET_USD_MCP: '5' });
  const { turn } = await budget.admitTurn({ source: 'mcp' });
  const client = turn.guardClient({ responses: { create: () => new Promise(() => {}) } });
  client.responses.create({ stream: true }); // usage never observed
  const charge = await turn.settle({ telemetry: { costStatus: 'unknown', modelCostUsd: null, calls: [{}] } });
  expect(charge.basis).toBe('estimate');
  expect(charge.usd).toBeCloseTo(0.18, 6);
  expect(BudgetModel.docs.get('day:2026-12-15:mcp').spentUsd).toBeCloseTo(0.18, 6);
});

test('a crashed turn is swept after its TTL and charged at its reserved amount', async () => {
  const clock = { t: NOW };
  const { budget, BudgetModel, ReservationModel } = setup({ TRAILIE_DAILY_BUDGET_USD_MCP: '1',
    TRAILIE_BUDGET_RESERVATION_TTL_MS: '60000' }, { clock });
  expect((await budget.admitTurn({ source: 'mcp' })).admitted).toBe(true); // never settled: "crash"
  clock.t += 61000;
  const next = await budget.admitTurn({ source: 'mcp' });
  // Sweep converted 0.72 reserved into 0.72 spent; another 0.72 does not fit in $1.
  expect(next.admitted).toBe(false);
  const day = BudgetModel.docs.get('day:2026-12-15:mcp');
  expect(day.spentUsd).toBeCloseTo(0.72, 6);
  expect(day.reservedUsd).toBeCloseTo(0, 6);
  expect([...ReservationModel.docs.values()].map(r => r.status)).toEqual(['expired']);
});

test('per-source concurrency uses leases and is released on settle', async () => {
  const leases = fakeLeases();
  const { budget } = setup({ TRAILIE_MAX_CONCURRENT_MCP: '1' }, { leases });
  const a = await budget.admitTurn({ source: 'mcp' });
  const b = await budget.admitTurn({ source: 'mcp' });
  expect(a.admitted).toBe(true);
  expect(b).toMatchObject({ admitted: false, status: 429, code: REFUSAL.CAPACITY });
  await a.turn.settle({});
  expect(leases.active).toBe(0);
  expect((await budget.admitTurn({ source: 'mcp' })).admitted).toBe(true);
});

test('turn window limits admitted turns per source', async () => {
  const { budget } = setup({ TRAILIE_MAX_TURNS_PER_WINDOW_MCP: '2', TRAILIE_TURN_WINDOW_SECONDS: '600' });
  const results = await Promise.all([1, 2, 3].map(() => budget.admitTurn({ source: 'mcp' })));
  expect(results.filter(r => r.admitted)).toHaveLength(2);
  const refused = results.find(r => !r.admitted);
  expect(refused.code).toBe(REFUSAL.RATE);
  expect(refused.retryAfterSeconds).toBeGreaterThan(0);
});

test('MCP and website sources have separate limits', async () => {
  const { budget } = setup({ TRAILIE_MAX_TURNS_PER_WINDOW_MCP: '1' });
  expect((await budget.admitTurn({ source: 'mcp' })).admitted).toBe(true);
  expect((await budget.admitTurn({ source: 'mcp' })).admitted).toBe(false);
  expect((await budget.admitTurn({ source: 'web_guest' })).admitted).toBe(true);
});

test('the client guard stops paid calls past the per-turn call limit', async () => {
  const { budget } = setup({ TRAILIE_MAX_MODEL_CALLS_PER_TURN: '2' });
  const { turn } = await budget.admitTurn({ source: 'mcp' });
  const create = jest.fn(async () => ({ usage: { input_tokens: 1000, output_tokens: 100 } }));
  const client = turn.guardClient({ timeout: 180000, responses: { create } });
  expect(client.timeout).toBe(180000);
  await client.responses.create({});
  await client.responses.create({});
  expect(() => client.responses.create({})).toThrow(expect.objectContaining({ code: REFUSAL.TURN_CALLS }));
  expect(create).toHaveBeenCalledTimes(2);
  expect(turn.stoppedCode).toBe(REFUSAL.TURN_CALLS);
});

test('the client guard enforces the per-turn cost ceiling before a call', async () => {
  const { budget } = setup({ TRAILIE_MAX_TURN_COST_USD: '0.3' });
  const { turn } = await budget.admitTurn({ source: 'web_user' });
  const client = turn.guardClient({ responses: { create: async () => ({ usage: { input_tokens: 1000, output_tokens: 100 } }) } });
  await client.responses.create({}); // worst case 0.18 <= 0.3, actual ~0.003
  await new Promise(r => setImmediate(r));
  await client.responses.create({}); // known 0.003 + 0.18 <= 0.3
  // A third call would be checked against two unpriced/priced calls; force an unpriced stream.
  client.responses.create({ stream: true });
  expect(() => client.responses.create({ stream: true })).toThrow(expect.objectContaining({ code: REFUSAL.TURN_COST }));
});

test('store failure fails closed by default and open when configured', async () => {
  const closed = setup({ TRAILIE_DAILY_BUDGET_USD: '5' });
  closed.BudgetModel.failNext = Object.assign(new Error('down'), { code: 'ECONNREFUSED' });
  expect(await closed.budget.admitTurn({ source: 'mcp' })).toMatchObject({ admitted: false, status: 503, code: REFUSAL.UNAVAILABLE });

  const open = setup({ TRAILIE_DAILY_BUDGET_USD: '5', TRAILIE_GENERATION_BUDGET_FAIL_MODE: 'open' });
  open.BudgetModel.failNext = Object.assign(new Error('down'), { code: 'ECONNREFUSED' });
  const admitted = await open.budget.admitTurn({ source: 'mcp' });
  expect(admitted.admitted).toBe(true);
});

test('a refused daily reservation rolls back the global hold and frees the lease', async () => {
  const leases = fakeLeases();
  const { budget, BudgetModel } = setup({ TRAILIE_DAILY_BUDGET_USD: '10', TRAILIE_DAILY_BUDGET_USD_MCP: '0.5',
    TRAILIE_MAX_CONCURRENT_MCP: '3' }, { leases });
  const refused = await budget.admitTurn({ source: 'mcp' }); // 0.72 > 0.5 per-source cap
  expect(refused).toMatchObject({ admitted: false, code: REFUSAL.DAILY });
  expect(BudgetModel.docs.get('day:2026-12-15:global').reservedUsd).toBeCloseTo(0, 6);
  expect(leases.active).toBe(0);
});

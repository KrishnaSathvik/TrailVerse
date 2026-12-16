'use strict';

/**
 * Shared generation-budget enforcement for Trailie's paid model calls.
 *
 * Applies at the layer that actually starts paid work: one admission per
 * planner turn (website or MCP), and a guard around the OpenAI Responses
 * client that every model call in that turn goes through (planner rounds,
 * correction round and memory check alike).
 *
 * Disabled by default (TRAILIE_GENERATION_BUDGET_ENABLED). When disabled the
 * turn is still counted and costed for observability, and nothing is refused.
 *
 * When enabled, admission does, in order:
 *   1. concurrency per source: Mongo leases (services/trailieGenerationLeases),
 *      TTL-renewed, so a crashed instance frees its slot;
 *   2. admitted turns per window per source: one atomic conditional counter;
 *   3. daily USD reservation, global and per source: one atomic conditional
 *      counter per scope, worst case for the turn, settled to the recorded
 *      cost when the turn ends. A reservation left by a crash is swept after
 *      its TTL and charged at its reserved amount (conservative).
 * A store failure refuses the turn unless failMode is 'open'.
 *
 * Trusted MCP traffic bypasses the Express IP rate limit and the guest turn
 * allowance, but it does NOT bypass this budget: it is admitted as source
 * 'mcp' under its own configured limits.
 */

const { randomUUID } = require('crypto');
const { getGenerationBudgetConfig } = require('../config/trailieRequestBudget');
const { resolveModelPrice } = require('../config/trailiePricingRegistry');

const MAX_OUTPUT_TOKENS_PER_CALL = 10000; // trailieSimpleModel's maxOutputTokens
const MODEL = { provider: 'openai', model: 'gpt-6.1-sol' };

const REFUSAL = Object.freeze({
  CAPACITY: 'trailie_capacity_busy',
  RATE: 'trailie_turn_rate_limited',
  DAILY: 'trailie_daily_budget_exhausted',
  UNAVAILABLE: 'trailie_budget_unavailable',
  TURN_CALLS: 'trailie_turn_model_call_limit',
  TURN_COST: 'trailie_turn_cost_limit',
});

const REFUSAL_MESSAGES = Object.freeze({
  [REFUSAL.CAPACITY]: 'Trailie is planning several trips right now. Please try again in a minute.',
  [REFUSAL.RATE]: 'Trailie has had a lot of planning requests in a short time. Please try again in a few minutes.',
  [REFUSAL.DAILY]: 'Trailie has reached its planning capacity for today. Park search and details still work.',
  [REFUSAL.UNAVAILABLE]: 'Trailie could not confirm planning capacity right now. Please try again shortly.',
  [REFUSAL.TURN_CALLS]: 'Trailie stopped before finishing this plan to stay within its limits. Your saved trip was not changed.',
  [REFUSAL.TURN_COST]: 'Trailie stopped before finishing this plan to stay within its limits. Your saved trip was not changed.',
});

const round6 = n => Math.round(n * 1e6) / 1e6;

function worstCaseCallUsd(cfg, at) {
  const price = resolveModelPrice({ ...MODEL, at });
  if (!price) return null;
  return round6(cfg.estimatedInputTokensPerCall * price.inputPerMillion / 1e6
    + MAX_OUTPUT_TOKENS_PER_CALL * price.outputPerMillion / 1e6);
}

function usageCostUsd(usage, at) {
  const price = resolveModelPrice({ ...MODEL, at });
  if (!price || !usage) return null;
  const input = Number(usage.input_tokens ?? usage.inputTokens);
  const output = Number(usage.output_tokens ?? usage.outputTokens);
  if (!Number.isFinite(input) || !Number.isFinite(output)) return null;
  const cached = Number(usage.input_tokens_details?.cached_tokens ?? usage.cachedTokens ?? 0) || 0;
  const billable = price.inputIncludesCachedTokens ? Math.max(0, input - cached) : input;
  return round6(billable * price.inputPerMillion / 1e6 + cached * price.cacheReadPerMillion / 1e6
    + output * price.outputPerMillion / 1e6);
}

const dayKey = (at, scope) => `day:${new Date(at).toISOString().slice(0, 10)}:${scope}`;

function createGenerationBudget({
  config = () => getGenerationBudgetConfig(),
  BudgetModel = null,
  ReservationModel = null,
  leases = null,
  now = () => Date.now(),
  log = (...args) => console.warn(...args),
} = {}) {
  const budgetModel = () => BudgetModel || require('../models/TrailieGenerationBudget');
  const reservationModel = () => ReservationModel || require('../models/TrailieGenerationReservation');
  let leaseService = leases;
  const leaseApi = () => leaseService || (leaseService = require('./trailieGenerationLeases').createGenerationLeaseService());

  // Atomic "add amount if the result stays within cap". A missing document is
  // created by the upsert; an existing document that would exceed the cap
  // fails the filter, and the upsert then collides on _id (E11000) = refused.
  async function holdWithinCap(key, kind, field, amount, cap, expiresAt) {
    if (amount > cap) return false;
    const sumExpr = kind === 'day' ? { $add: ['$spentUsd', '$reservedUsd', amount] } : { $add: ['$count', amount] };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await budgetModel().findOneAndUpdate(
          { _id: key, $expr: { $lte: [sumExpr, cap] } },
          { $inc: { [field]: amount }, $setOnInsert: { kind, createdAt: new Date(now()), expiresAt } },
          { upsert: true, returnDocument: 'after', lean: true },
        );
        return true;
      } catch (error) {
        if (error?.code !== 11000) throw error;
        // Two first writers can race on a brand-new key; the loser retries once.
        const existing = await budgetModel().findById(key).lean();
        if (!existing) continue;
        return false;
      }
    }
    return false;
  }

  async function adjust(key, inc) {
    await budgetModel().updateOne({ _id: key }, { $inc: inc });
  }

  async function sweepExpired(at) {
    const stale = await reservationModel().find({ status: 'active', expiresAt: { $lte: new Date(at) } }).limit(20).lean();
    for (const row of stale) {
      // Conditional status flip: only the instance that flips it adjusts counters.
      const flipped = await reservationModel().findOneAndUpdate(
        { _id: row._id, status: 'active' }, { $set: { status: 'expired', chargedUsd: null } }, { returnDocument: 'after', lean: true });
      if (!flipped) continue;
      for (const hold of flipped.holds) await adjust(hold.key, { reservedUsd: -hold.amountUsd, spentUsd: hold.amountUsd });
      log('[Trailie budget] expired reservation charged at its reserved amount', { reservation: row._id });
    }
  }

  function openTurn({ cfg, enforcing, source, reservation = null, lease = null }) {
    const at = now();
    const perCallUsd = worstCaseCallUsd(cfg, at);
    const state = { calls: 0, knownCostUsd: 0, unpricedCalls: 0, stoppedCode: null, settled: false };

    function checkBeforeCall() {
      if (!enforcing) return;
      if (state.calls >= cfg.maxModelCallsPerTurn) {
        state.stoppedCode = REFUSAL.TURN_CALLS;
      } else if (cfg.maxTurnCostUsd > 0 && perCallUsd != null
        && state.knownCostUsd + (state.unpricedCalls + 1) * perCallUsd > cfg.maxTurnCostUsd) {
        state.stoppedCode = REFUSAL.TURN_COST;
      }
      if (state.stoppedCode) {
        throw Object.assign(new Error('Trailie generation budget reached'), { code: state.stoppedCode });
      }
    }

    function guardClient(client) {
      if (!client?.responses?.create) return client;
      const original = client.responses.create.bind(client.responses);
      const responses = Object.create(client.responses);
      responses.create = (body, options) => {
        checkBeforeCall();
        state.calls += 1;
        const pending = original(body, options);
        if (body?.stream) {
          state.unpricedCalls += 1; // streamed usage is reconciled from turn telemetry
        } else if (pending && typeof pending.then === 'function') {
          state.unpricedCalls += 1;
          pending.then((raw) => {
            const cost = usageCostUsd(raw?.usage, at);
            if (cost != null) { state.unpricedCalls -= 1; state.knownCostUsd += cost; }
          }, () => {});
        }
        return pending;
      };
      return new Proxy(client, { get: (target, prop) => (prop === 'responses' ? responses : Reflect.get(target, prop)) });
    }

    // Recorded cost when every call was priced; otherwise known cost plus the
    // worst case for each unpriced call (never under-charges the budget).
    function chargeFor(telemetry) {
      const recorded = telemetry?.costStatus === 'priced' && Number.isFinite(telemetry?.modelCostUsd)
        ? telemetry.modelCostUsd : null;
      const verifyCalls = Math.max(0, state.calls - (telemetry?.calls?.length || 0));
      if (recorded != null && verifyCalls === 0) return { usd: round6(recorded), basis: 'recorded' };
      if (recorded != null && perCallUsd != null) return { usd: round6(recorded + verifyCalls * perCallUsd), basis: 'recorded_plus_estimate' };
      if (perCallUsd == null) return { usd: null, basis: 'unknown' };
      return { usd: round6(state.knownCostUsd + state.unpricedCalls * perCallUsd), basis: 'estimate' };
    }

    async function settle({ telemetry = null } = {}) {
      if (state.settled) return chargeFor(telemetry);
      state.settled = true;
      const charge = chargeFor(telemetry);
      try {
        if (reservation) {
          const flipped = await reservationModel().findOneAndUpdate(
            { _id: reservation._id, status: 'active' },
            { $set: { status: 'settled', chargedUsd: charge.usd } }, { returnDocument: 'after', lean: true });
          if (flipped) {
            for (const hold of flipped.holds) {
              // Actual recorded spend, which can exceed the reservation if the
              // input estimate was low; unknown cost is charged at the hold.
              const spent = charge.usd == null ? hold.amountUsd : charge.usd;
              await adjust(hold.key, { reservedUsd: -hold.amountUsd, spentUsd: spent });
            }
          }
        }
      } catch (error) {
        log('[Trailie budget] settle failed; reservation will expire and be charged in full', { code: error?.code || 'settle_failed' });
      } finally {
        await lease?.release().catch(() => {});
      }
      return charge;
    }

    return {
      source, enforcing, guardClient, settle,
      get modelCalls() { return state.calls; },
      get stoppedCode() { return state.stoppedCode; },
      get reservedUsd() { return reservation ? reservation.holds.reduce((s, h) => s + h.amountUsd, 0) : 0; },
    };
  }

  /**
   * Returns { admitted: true, turn } or { admitted: false, status, code,
   * message, retryAfterSeconds? }. `turn.settle()` must run in a finally.
   */
  async function admitTurn({ source }) {
    const cfg = config();
    if (!cfg.enabled) return { admitted: true, turn: openTurn({ cfg, enforcing: false, source }) };
    const policy = cfg.perSource[source] || cfg.perSource.web_guest;
    const at = now();
    let lease = null;
    const applied = [];
    try {
      if (policy.maxConcurrent > 0) {
        const acquired = await leaseApi().acquire({ principal: `budget:${source}`, conversationKey: null,
          route: 'trailie_generation', maxActivePerUser: policy.maxConcurrent,
          ttlMs: 60000, maxHoldMs: cfg.reservationTtlMs });
        if (!acquired.admitted) return refuse(429, REFUSAL.CAPACITY, 30);
        lease = acquired.lease;
      }
      if (policy.maxTurnsPerWindow > 0) {
        const windowMs = cfg.windowSeconds * 1000;
        const windowStart = Math.floor(at / windowMs) * windowMs;
        const ok = await holdWithinCap(`win:${source}:${windowStart}`, 'window', 'count', 1,
          policy.maxTurnsPerWindow, new Date(windowStart + 2 * windowMs));
        if (!ok) {
          await lease?.release().catch(() => {});
          return refuse(429, REFUSAL.RATE, Math.max(1, Math.ceil((windowStart + windowMs - at) / 1000)));
        }
      }
      const perCallUsd = worstCaseCallUsd(cfg, at);
      const turnUsd = perCallUsd == null ? null : round6(perCallUsd * cfg.maxModelCallsPerTurn);
      const scopes = [];
      if (cfg.globalDailyUsd > 0) scopes.push({ key: dayKey(at, 'global'), cap: cfg.globalDailyUsd });
      if (policy.dailyUsd > 0) scopes.push({ key: dayKey(at, source), cap: policy.dailyUsd });
      if (scopes.length && turnUsd == null) throw Object.assign(new Error('No model price'), { code: 'price_unknown' });
      const dayExpires = new Date(at + 3 * 86400000);
      // Only daily caps hold reservations, so only they need crash recovery.
      if (scopes.length) await sweepExpired(at);
      for (const scope of scopes) {
        const ok = await holdWithinCap(scope.key, 'day', 'reservedUsd', turnUsd, scope.cap, dayExpires);
        if (!ok) {
          for (const done of applied) await adjust(done.key, { reservedUsd: -done.amountUsd }).catch(() => {});
          await lease?.release().catch(() => {});
          return refuse(429, REFUSAL.DAILY, null);
        }
        applied.push({ key: scope.key, amountUsd: turnUsd });
      }
      let reservation = null;
      if (applied.length) {
        reservation = { _id: randomUUID(), source, status: 'active', holds: applied, createdAt: new Date(at),
          expiresAt: new Date(at + cfg.reservationTtlMs), purgeAt: new Date(at + 7 * 86400000) };
        await reservationModel().create(reservation);
      }
      return { admitted: true, turn: openTurn({ cfg, enforcing: true, source, reservation, lease }) };
    } catch (error) {
      for (const done of applied) await adjust(done.key, { reservedUsd: -done.amountUsd }).catch(() => {});
      await lease?.release().catch(() => {});
      log('[Trailie budget] store unavailable', { code: error?.code || 'budget_store_error', failMode: cfg.failMode });
      if (cfg.failMode === 'open') return { admitted: true, turn: openTurn({ cfg, enforcing: true, source }) };
      return refuse(503, REFUSAL.UNAVAILABLE, 30);
    }
  }

  function refuse(status, code, retryAfterSeconds) {
    return { admitted: false, status, code, message: REFUSAL_MESSAGES[code], retryAfterSeconds };
  }

  return { admitTurn };
}

module.exports = {
  createGenerationBudget,
  REFUSAL,
  REFUSAL_MESSAGES,
  worstCaseCallUsd,
  usageCostUsd,
  MAX_OUTPUT_TOKENS_PER_CALL,
};

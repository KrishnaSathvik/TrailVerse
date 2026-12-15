'use strict';

/**
 * Request deadline and generation-budget settings for the shared Trailie
 * planner. EVERY control here is OFF unless explicitly configured, so the
 * website and MCP behave exactly as before this module existed.
 *
 * Deadline
 *   TRAILIE_REQUEST_DEADLINE_MS   Overall wall-clock budget for every Trailie
 *                                 turn (website and MCP). 0/unset = none.
 *   X-TrailVerse-Request-Budget-Ms
 *                                 Per-request budget the MCP server may send.
 *                                 Honored ONLY when the request verified the
 *                                 MCP key; clamped to [5 s, 10 min]. The MCP
 *                                 server sends it only when its own
 *                                 MCP_PLAN_TRIP_BUDGET_MS is set.
 *
 * Generation budget (shared model-invocation layer)
 *   TRAILIE_GENERATION_BUDGET_ENABLED   'true' to enforce. Default off: turns
 *                                       are still costed and logged.
 *   TRAILIE_GENERATION_BUDGET_FAIL_MODE 'closed' (default) refuses paid work
 *                                       when the budget store is unavailable;
 *                                       'open' admits and logs.
 *   TRAILIE_DAILY_BUDGET_USD            Global UTC-day ceiling. 0 = none.
 *   TRAILIE_DAILY_BUDGET_USD_<SOURCE>   Per-source ceiling (MCP, WEB_GUEST,
 *                                       WEB_USER, INTERNAL). 0 = none.
 *   TRAILIE_MAX_CONCURRENT_<SOURCE>     Concurrent generations. 0 = none.
 *   TRAILIE_MAX_TURNS_PER_WINDOW_<SOURCE> Admitted turns per window. 0 = none.
 *   TRAILIE_TURN_WINDOW_SECONDS         Window length, default 600.
 *   TRAILIE_MAX_MODEL_CALLS_PER_TURN    Paid model calls per turn (planner
 *                                       rounds + memory check). Default 4,
 *                                       today's maximum, so no behavior change.
 *   TRAILIE_MAX_TURN_COST_USD           Per-turn ceiling. 0 = none.
 *   TRAILIE_ESTIMATED_INPUT_TOKENS_PER_CALL  Reservation estimate, default 40000.
 *   TRAILIE_BUDGET_RESERVATION_TTL_MS   Crash-recovery horizon, default 15 min.
 */

const SOURCES = Object.freeze(['mcp', 'web_guest', 'web_user', 'internal']);
const MCP_BUDGET_HEADER = 'x-trailverse-request-budget-ms';
const MIN_MCP_BUDGET_MS = 5000;
const MAX_MCP_BUDGET_MS = 600000;

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function resolveRequestDeadlineMs(req, env = process.env) {
  if (req?.isTrustedMcp === true) {
    const raw = req.headers?.[MCP_BUDGET_HEADER];
    const requested = Number(raw);
    if (raw !== undefined && Number.isFinite(requested) && requested > 0) {
      return Math.min(MAX_MCP_BUDGET_MS, Math.max(MIN_MCP_BUDGET_MS, Math.round(requested)));
    }
  }
  const global = num(env.TRAILIE_REQUEST_DEADLINE_MS);
  return global > 0 ? Math.round(global) : null;
}

function getGenerationBudgetConfig(env = process.env) {
  const perSource = {};
  for (const source of SOURCES) {
    const key = source.toUpperCase();
    perSource[source] = {
      dailyUsd: num(env[`TRAILIE_DAILY_BUDGET_USD_${key}`]),
      maxConcurrent: Math.floor(num(env[`TRAILIE_MAX_CONCURRENT_${key}`])),
      maxTurnsPerWindow: Math.floor(num(env[`TRAILIE_MAX_TURNS_PER_WINDOW_${key}`])),
    };
  }
  return {
    enabled: env.TRAILIE_GENERATION_BUDGET_ENABLED === 'true',
    failMode: env.TRAILIE_GENERATION_BUDGET_FAIL_MODE === 'open' ? 'open' : 'closed',
    globalDailyUsd: num(env.TRAILIE_DAILY_BUDGET_USD),
    perSource,
    windowSeconds: Math.max(1, Math.floor(num(env.TRAILIE_TURN_WINDOW_SECONDS, 600)) || 600),
    maxModelCallsPerTurn: Math.max(1, Math.floor(num(env.TRAILIE_MAX_MODEL_CALLS_PER_TURN, 4)) || 4),
    maxTurnCostUsd: num(env.TRAILIE_MAX_TURN_COST_USD),
    estimatedInputTokensPerCall: Math.max(1, Math.floor(num(env.TRAILIE_ESTIMATED_INPUT_TOKENS_PER_CALL, 40000)) || 40000),
    reservationTtlMs: Math.max(60000, Math.floor(num(env.TRAILIE_BUDGET_RESERVATION_TTL_MS, 900000)) || 900000),
  };
}

module.exports = {
  SOURCES,
  MCP_BUDGET_HEADER,
  MIN_MCP_BUDGET_MS,
  MAX_MCP_BUDGET_MS,
  resolveRequestDeadlineMs,
  getGenerationBudgetConfig,
};

'use strict';

/**
 * One sanitized summary per Trailie planner turn, for website and MCP alike.
 *
 * Written twice from the same object:
 *  - a structured log line, `[Trailie turn] {...}` (the source of truth for
 *    failed requests; PostHog is best effort);
 *  - an optional PostHog event `trailie_turn_completed` when
 *    POSTHOG_PROJECT_TOKEN is set.
 *
 * The MCP server emits `mcp_tool_completed` per tool call. A planner turn is
 * counted here, once, with source 'mcp' or 'web'; join the two by
 * correlationId rather than adding them, so nothing is double counted.
 *
 * Never contains prompts, traveler text, itineraries, user ids, anonymous
 * ids, IPs, tokens or raw provider errors.
 */

const { getRequestContext } = require('../utils/requestContext');
const { deploymentInfo } = require('../utils/deploymentInfo');

const SAFE = /^[A-Za-z0-9_.:-]{1,80}$/;
const safe = value => (typeof value === 'string' && SAFE.test(value) ? value : null);

const OUTCOME_BY_CODE = Object.freeze({
  invalid_message: 'validation_failure',
  invalid_metadata: 'validation_failure',
  invalid_edit_scope: 'validation_failure',
  invalid_trip_id: 'validation_failure',
  explicit_trip_selection_required: 'validation_failure',
  guest_trip_access_denied: 'validation_failure',
  trip_unavailable: 'validation_failure',
  request_deadline_exceeded: 'timeout',
  responses_timeout: 'timeout',
  persistence_failed: 'upstream_dependency_failure',
  model_first_unavailable: 'internal_error',
  cancelled: 'cancellation',
  model_failed: 'model_failure',
  model_incomplete: 'model_failure',
  invalid_tool_batch: 'model_failure',
  invalid_tool_calls: 'model_failure',
  mutation_rejected: 'model_failure',
  conflict: 'conflict',
});

function classifyTurnOutcome({ httpStatus, code, cancelled, deadlineHit, budgetCode }) {
  if (budgetCode) return 'rate_limited';
  if (deadlineHit) return 'timeout';
  if (cancelled) return 'cancellation';
  if (!code && httpStatus >= 200 && httpStatus < 300) return 'success';
  if (httpStatus === 429) return 'rate_limited';
  if (httpStatus === 409 && /busy|in_progress|concurrent|generation/.test(code || '')) return 'rate_limited';
  if (code && OUTCOME_BY_CODE[code]) return OUTCOME_BY_CODE[code];
  if (code && /timeout/.test(code)) return 'timeout';
  if (httpStatus >= 500) return 'internal_error';
  if (httpStatus >= 400) return 'validation_failure';
  return 'success';
}

function planningMode(formData) {
  if (!formData || typeof formData !== 'object') return 'not_in_form';
  if (formData.startDate) return 'exact_dates';
  if (formData.travelMonth) return 'month';
  return 'undated_form';
}

function summarizeTurn({ route, responseId, httpStatus, code = null, cancelled = false, deadlineHit = false,
  deadlineMs = null, lastStage = null, budgetCode = null, telemetry = null, charge = null,
  formData = null, startedAt, signedIn = false } = {}) {
  const ctx = getRequestContext();
  const calls = Array.isArray(telemetry?.calls) ? telemetry.calls : [];
  const tokens = calls.reduce((acc, call) => {
    const u = call?.usage || {};
    acc.input += Number(u.inputTokens) || 0;
    acc.output += Number(u.outputTokens) || 0;
    acc.cached += Number(u.cachedTokens ?? u.cachedInputTokens ?? u.cacheReadInputTokens) || 0;
    acc.reasoning += Number(u.reasoningTokens) || 0;
    return acc;
  }, { input: 0, output: 0, cached: 0, reasoning: 0 });
  const source = ctx.source || 'web';
  const deployment = deploymentInfo({ service: 'trailverse-api' });
  return {
    event: 'trailie_turn_completed',
    at: new Date().toISOString(),
    correlationId: ctx.correlationId || null,
    responseId: safe(responseId),
    service: deployment.service,
    version: deployment.commit,
    source,
    audience: source === 'mcp' ? 'mcp' : (signedIn ? 'web_user' : 'web_guest'),
    route: safe(route),
    outcome: classifyTurnOutcome({ httpStatus, code, cancelled, deadlineHit, budgetCode }),
    httpStatus: Number.isInteger(httpStatus) ? httpStatus : null,
    code: safe(budgetCode || code),
    planningMode: planningMode(formData),
    durationMs: Number.isFinite(startedAt) ? Date.now() - startedAt : null,
    lastStage: safe(lastStage),
    deadlineMs: Number.isFinite(deadlineMs) ? deadlineMs : null,
    cancelled: cancelled === true,
    timedOut: deadlineHit === true,
    modelCalls: Number.isInteger(telemetry?.modelCalls) ? telemetry.modelCalls : calls.length,
    providerAttempts: Number.isInteger(telemetry?.providerAttempts) ? telemetry.providerAttempts : null,
    retries: 0, // the planner's OpenAI client runs with maxRetries: 0
    corrections: Number.isInteger(telemetry?.corrections) ? telemetry.corrections : null,
    validationIssues: Array.isArray(telemetry?.mutationIssues) ? telemetry.mutationIssues.filter(i => SAFE.test(i)).slice(0, 10) : [],
    modelFailureCode: safe(telemetry?.failure?.code),
    tokens,
    costRecordedUsd: telemetry?.costStatus === 'priced' && Number.isFinite(telemetry?.modelCostUsd) ? telemetry.modelCostUsd : null,
    costChargedUsd: Number.isFinite(charge?.usd) ? charge.usd : null,
    costBasis: safe(charge?.basis) || (telemetry?.costStatus === 'priced' ? 'recorded' : 'unknown'),
    timings: {
      travelDataMs: telemetry?.timings?.travelDataMs ?? null,
      finalSynthesisMs: telemetry?.timings?.finalSynthesisMs ?? null,
      validationMs: telemetry?.timings?.validationMs ?? null,
      persistenceMs: telemetry?.timings?.persistenceMs ?? null,
      modelLatencyMs: calls.map(c => (Number.isFinite(c?.latencyMs) ? Math.round(c.latencyMs) : null)),
    },
  };
}

let lastCaptureWarning = 0;

function createTurnReporter({
  log = line => console.info(line),
  fetchImpl = (...args) => globalThis.fetch(...args),
  env = process.env,
  warn = (...args) => console.warn(...args),
} = {}) {
  return function report(summary) {
    try { log(`[Trailie turn] ${JSON.stringify(summary)}`); } catch { /* logging never fails a turn */ }
    const token = env.POSTHOG_PROJECT_TOKEN;
    if (!token) return Promise.resolve(false);
    const host = String(env.POSTHOG_HOST || 'https://us.i.posthog.com').replace(/\/+$/, '');
    const { event, at, ...properties } = summary;
    const body = JSON.stringify({ api_key: token, event, timestamp: at,
      distinct_id: `trailie-${summary.source || 'web'}`, properties: { ...properties, $process_person_profile: false } });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    timer.unref?.();
    return Promise.resolve()
      .then(() => fetchImpl(`${host}/capture/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: controller.signal }))
      .then((res) => {
        if (res && res.ok === false && Date.now() - lastCaptureWarning > 60000) {
          lastCaptureWarning = Date.now();
          warn('[Trailie turn] PostHog capture rejected', { status: res.status });
        }
        return Boolean(res?.ok);
      })
      .catch((error) => {
        if (Date.now() - lastCaptureWarning > 60000) {
          lastCaptureWarning = Date.now();
          warn('[Trailie turn] PostHog capture failed', { code: error?.name || 'capture_failed' });
        }
        return false;
      })
      .finally(() => clearTimeout(timer));
  };
}

module.exports = { summarizeTurn, classifyTurnOutcome, planningMode, createTurnReporter };

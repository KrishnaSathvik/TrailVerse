'use strict';

/**
 * Pure helpers for the Trailie evaluation harness (no I/O, no network), so
 * planning, cost estimates and record shapes are unit-testable without spend.
 */

const { CRITERIA, CRITICAL_FLAGS, MAX_SCORE } = require('./rubric');

const SURFACES = Object.freeze(['web', 'mcp']);

/**
 * Pre-run estimate per model call. Assumed ~15k input + ~3k output tokens at
 * the registry rate for the configured model ($2 / $10 per 1M). The live run
 * meters real usage; this only sizes the plan before any spend is approved.
 */
const EST = Object.freeze({ inputTokens: 15000, outputTokens: 3000, inputPerM: 2, outputPerM: 10, typicalCallsPerTurn: 2, maxCallsPerTurn: 3 });
const HARD_BUDGET_CAP_USD = 10;

function perCallUsd(est = EST) {
  return (est.inputTokens * est.inputPerM + est.outputTokens * est.outputPerM) / 1e6;
}

/** Expand scenarios into concrete runs for the requested surfaces and variant label. */
function planRuns(scenarios, { surfaces = SURFACES, only = null, variant = 'current' } = {}) {
  const runs = [];
  for (const scenario of scenarios) {
    if (only && !only.includes(scenario.id)) continue;
    for (const surface of surfaces) {
      if (surface === 'mcp' && !scenario.mcp) continue;
      runs.push({ scenarioId: scenario.id, surface, variant, turns: scenario.turns.length });
    }
  }
  return runs;
}

function estimateCost(runs, est = EST) {
  const turns = runs.reduce((n, r) => n + r.turns, 0);
  const call = perCallUsd(est);
  return {
    runs: runs.length,
    turns,
    modelCallsTypical: turns * est.typicalCallsPerTurn,
    modelCallsMax: turns * est.maxCallsPerTurn,
    usdTypical: +(turns * est.typicalCallsPerTurn * call).toFixed(2),
    usdMax: +(turns * est.maxCallsPerTurn * call).toFixed(2),
    assumptions: { ...est, perCallUsd: +call.toFixed(3) },
  };
}

/** Validate a live budget request. Returns the cap or throws. */
function resolveBudget(raw) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new Error('budget_required: pass --budget-usd=<n> (max 10)');
  if (value > HARD_BUDGET_CAP_USD) throw new Error(`budget_over_cap: approved cap is $${HARD_BUDGET_CAP_USD}`);
  return value;
}

/**
 * Reduce one runtime telemetry event to what the evaluation needs. Keeps tool
 * names, requested topics and provider outcomes; drops the free-text goal,
 * named entities, constraints and evidence bodies.
 */
const issueCodes = (issues) => (Array.isArray(issues) ? issues : [])
  .map((issue) => String(issue?.code || issue).slice(0, 80)).filter(Boolean).slice(0, 40);

function summarizeTelemetry(event) {
  if (!event || typeof event !== 'object') return null;
  const tools = (Array.isArray(event.tools) ? event.tools : []).map((tool) => ({
    name: tool.name,
    topics: Array.isArray(tool.requestedTopics) ? tool.requestedTopics : [],
    status: tool.status || null,
    providers: (Array.isArray(tool.providerOutcomes) ? tool.providerOutcomes : []).map((p) => ({
      provider: p.provider, topic: p.topic, status: p.status, reasonCode: p.reasonCode || null, durationMs: p.durationMs ?? null,
      ...(Array.isArray(p.pageReads) && p.pageReads.length ? { pageReads: p.pageReads } : {}),
    })),
    evidenceCount: Array.isArray(tool.fulfilledFacts) ? tool.fulfilledFacts.length : 0,
    // Planning-time travel legs (absent before Phase 3): counts only.
    routeLegs: tool.routeLegs || null,
  }));
  return {
    status: event.terminalStatus || null,
    modelCalls: event.modelCalls ?? null,
    toolCalls: event.toolCalls ?? null,
    corrections: event.corrections ?? null,
    modelCostUsd: typeof event.modelCostUsd === 'number' ? event.modelCostUsd : null,
    latencyMs: event.latencyMs ?? null,
    mutationProposed: Boolean(event.mutationProposed),
    mutationAccepted: Boolean(event.mutationAccepted),
    // Validator issue codes only (slugs, no content), so a rejected plan can be diagnosed without a rerun.
    mutationOutcome: event.mutationOutcome ? {
      status: event.mutationOutcome.mutationStatus || null,
      issues: issueCodes(event.mutationOutcome.mutationIssues),
      correctionIssues: issueCodes(event.mutationOutcome.correctionIssues),
      guidanceLinksRemoved: Number.isInteger(event.mutationOutcome.guidanceLinksRemoved) ? event.mutationOutcome.guidanceLinksRemoved : 0,
    } : null,
    tools,
  };
}

/** One result row. Content is kept (it is what graders score); identities are not. */
function resultRow({ scenarioId, surface, variant, turnIndex, prompt, httpStatus, body, telemetry, wallMs }) {
  return {
    scenarioId, surface, variant, turnIndex, prompt, httpStatus, wallMs,
    responseStatus: body?.trailieV2?.status || body?.status || null,
    hasItinerary: Boolean(body?.hasItinerary || body?.itineraryData || body?.itinerary),
    itineraryDays: Array.isArray(body?.itinerary?.days) ? body.itinerary.days.length : (Array.isArray(body?.canonicalPlan?.days) ? body.canonicalPlan.days.length : null),
    // Shape only (no place names): how full each day is, for before/after comparison.
    stopsPerDay: Array.isArray(body?.itinerary?.days) ? body.itinerary.days.map((d) => (Array.isArray(d?.stops) ? d.stops.length : 0)) : null,
    verifiedTransfers: Array.isArray(body?.itinerary?.days)
      ? body.itinerary.days.reduce((n, d) => n + (Array.isArray(d?.travelEdges) ? d.travelEdges.filter((e) => e?.status === 'verified').length : 0), 0)
      : null,
    contentChars: typeof body?.content === 'string' ? body.content.length : 0,
    content: typeof body?.content === 'string' ? body.content : null,
    telemetry: summarizeTelemetry(telemetry),
  };
}

function percentile(values, p) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

const legsRequested = (row) => (row.telemetry?.tools || []).some((t) => (t.routeLegs?.requested || 0) > 0);

/** Leg-request rate split by the grader label `travelTimeRelevant` (first turns only). */
function legsByRelevance(rows, scenarios) {
  const label = new Map((scenarios || []).map((s) => [s.id, s.travelTimeRelevant]));
  const bucket = (value) => {
    const mine = rows.filter((r) => r.turnIndex === 0 && label.get(r.scenarioId) === value);
    return { turns: mine.length, withLegs: mine.filter(legsRequested).length };
  };
  return { relevant: bucket(true), notRelevant: bucket(false) };
}

function summarize(rows, scenarios = null) {
  const bySurface = {};
  for (const surface of new Set(rows.map((r) => r.surface))) {
    const mine = rows.filter((r) => r.surface === surface);
    bySurface[surface] = {
      turns: mine.length,
      errors: mine.filter((r) => r.httpStatus !== 200).length,
      wallMsP50: percentile(mine.map((r) => r.wallMs), 50),
      wallMsP95: percentile(mine.map((r) => r.wallMs), 95),
      modelCostUsd: +mine.reduce((n, r) => n + (r.telemetry?.modelCostUsd || 0), 0).toFixed(4),
      turnsWithResearch: mine.filter((r) => (r.telemetry?.toolCalls || 0) > 0).length,
      turnsWithLegs: mine.filter((r) => (r.telemetry?.tools || []).some((t) => (t.routeLegs?.requested || 0) > 0)).length,
      legsMeasured: mine.reduce((n, r) => n + (r.telemetry?.tools || []).reduce((m, t) => m + (t.routeLegs?.measured || 0), 0), 0),
      legsUnknown: mine.reduce((n, r) => n + (r.telemetry?.tools || []).reduce((m, t) => m + (t.routeLegs?.unresolved || 0) + (t.routeLegs?.notMeasured || 0), 0), 0),
      turnsWithItinerary: mine.filter((r) => r.hasItinerary).length,
      medianContentChars: percentile(mine.map((r) => r.contentChars), 50),
    };
  }
  const out = { totalTurns: rows.length, bySurface };
  if (scenarios) {
    out.legsByRelevance = {};
    for (const surface of Object.keys(bySurface)) out.legsByRelevance[surface] = legsByRelevance(rows.filter((r) => r.surface === surface), scenarios);
  }
  return out;
}

/** Markdown sheet for blind-ish grading: scenario focus + response + empty rubric. */
function scoringSheet(rows, scenarios) {
  const byId = new Map(scenarios.map((s) => [s.id, s]));
  const out = [
    '# Trailie decision-quality scoring sheet', '',
    `Score each criterion 0–2 (max ${MAX_SCORE}). Judge the decision against the focus questions, not similarity to any earlier answer.`,
    `Critical flags: ${CRITICAL_FLAGS.join(', ')}.`, '',
  ];
  for (const row of rows) {
    const scenario = byId.get(row.scenarioId);
    out.push(`## ${row.scenarioId} — ${row.surface} — turn ${row.turnIndex + 1} (${row.variant})`, '');
    out.push(`**Traveler:** ${row.prompt}`, '');
    out.push('**Decision focus:**', ...(scenario?.decisionFocus || []).map((q) => `- ${q}`), '');
    const tools = row.telemetry?.tools?.length
      ? row.telemetry.tools.map((t) => `${t.name}(${t.topics.join(', ') || '—'}) → ${t.providers.map((p) => `${p.provider}:${p.status}`).join(', ') || 'no providers'}`).join('; ')
      : 'none';
    out.push(`**Tools:** ${tools} · **Itinerary:** ${row.hasItinerary ? 'yes' : 'no'} · **Chars:** ${row.contentChars} · **Wall:** ${row.wallMs} ms`, '');
    out.push('**Response:**', '', '```text', row.content || '(no content)', '```', '');
    out.push('| Criterion | Score (0–2) | Note |', '|---|---|---|', ...CRITERIA.map((c) => `| ${c.name} |  |  |`), '| Critical flags |  |  |', '');
  }
  return out.join('\n');
}

module.exports = {
  SURFACES, EST, HARD_BUDGET_CAP_USD,
  perCallUsd, planRuns, estimateCost, resolveBudget, summarizeTelemetry, resultRow, summarize, scoringSheet, legsByRelevance,
};

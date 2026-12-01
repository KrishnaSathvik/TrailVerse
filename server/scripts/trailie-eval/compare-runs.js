'use strict';

/**
 * Pair two evaluation runs (e.g. baseline cd19435 vs after-legs 02e68e9) that
 * used the SAME scenarios, rubric and provider configuration.
 *
 *   node scripts/trailie-eval/compare-runs.js <runA dir> <runB dir> <out dir>
 *
 * Writes:
 *   blind-sheet.md  per scenario/surface/turn: both responses labelled X/Y in a
 *                   random order, the decision-focus questions and an empty
 *                   rubric per response — graders don't see which run is which
 *   blind-key.json  X/Y → run mapping (open only after grading)
 *   metrics.json    non-judgement numbers per run: legs requested (relevant vs
 *                   not), stops per day, verified transfers, research use,
 *                   latency, cost, errors, completeness
 *
 * No model calls. Quality conclusions come only from graded sheets.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SCENARIOS } = require('./scenarios');
const { CRITERIA, CRITICAL_FLAGS } = require('./rubric');
const H = require('./harness');

function readRun(dir) {
  const rows = fs.readFileSync(path.join(dir, 'results.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const summary = JSON.parse(fs.readFileSync(path.join(dir, 'summary.json'), 'utf8'));
  return { dir, rows, summary };
}

const key = (r) => `${r.scenarioId}|${r.surface}|${r.turnIndex}`;

function compare(a, b, { random = crypto.randomInt } = {}) {
  const scenarioIds = new Set(SCENARIOS.map((s) => s.id));
  for (const run of [a, b]) {
    const unknown = run.rows.filter((r) => !scenarioIds.has(r.scenarioId));
    if (unknown.length) throw new Error(`scenario_mismatch: ${run.dir} has rows for scenarios not in this harness`);
  }
  const byA = new Map(a.rows.map((r) => [key(r), r]));
  const byB = new Map(b.rows.map((r) => [key(r), r]));
  const keys = [...new Set([...byA.keys(), ...byB.keys()])].sort();
  const focus = new Map(SCENARIOS.map((s) => [s.id, s]));
  const blindKey = {};
  const sheet = ['# Blind comparison sheet', '',
    'Each item shows two responses, X and Y, in random order. Score both with the rubric (0–2 per criterion), then pick which decision is better and why.',
    `Critical flags: ${CRITICAL_FLAGS.join(', ')}.`, ''];
  for (const k of keys) {
    const ra = byA.get(k); const rb = byB.get(k);
    const swap = random(2) === 1;
    const [x, y] = swap ? [rb, ra] : [ra, rb];
    blindKey[k] = { X: swap ? 'B' : 'A', Y: swap ? 'A' : 'B' };
    const [scenarioId, surface, turn] = k.split('|');
    const s = focus.get(scenarioId);
    sheet.push(`## ${scenarioId} — ${surface} — turn ${Number(turn) + 1}`, '', `**Traveler:** ${(x || y).prompt}`, '',
      '**Decision focus:**', ...(s?.decisionFocus || []).map((q) => `- ${q}`), '');
    for (const [labelName, row] of [['X', x], ['Y', y]]) {
      sheet.push(`### Response ${labelName}`, '', '```text', row?.content || (row ? `(no content; ${row.error || row.httpStatus})` : '(missing in this run)'), '```', '',
        '| Criterion | Score (0–2) | Note |', '|---|---|---|', ...CRITERIA.map((c) => `| ${c.name} |  |  |`), '| Critical flags |  |  |', '');
    }
    sheet.push('**Better decision:** X / Y / tie — why:', '', '---', '');
  }
  const metrics = (run) => ({
    codeVersion: run.summary.codeVersion || null,
    complete: run.summary.complete ?? null,
    stoppedReason: run.summary.stoppedReason ?? null,
    spendUsd: run.summary.spendUsd ?? null,
    modelCalls: run.summary.modelCalls ?? null,
    bySurface: H.summarize(run.rows, SCENARIOS).bySurface,
    legsByRelevance: H.summarize(run.rows, SCENARIOS).legsByRelevance,
    perScenario: Object.fromEntries(run.rows.filter((r) => r.turnIndex === 0).map((r) => [`${r.scenarioId}|${r.surface}`, {
      stopsPerDay: r.stopsPerDay, verifiedTransfers: r.verifiedTransfers, hasItinerary: r.hasItinerary,
      contentChars: r.contentChars, wallMs: r.wallMs,
      legs: (r.telemetry?.tools || []).map((t) => t.routeLegs).find(Boolean) || null,
    }])),
  });
  return { sheet: sheet.join('\n'), blindKey, metrics: { A: metrics(a), B: metrics(b), missingInA: keys.filter((k) => !byA.has(k)), missingInB: keys.filter((k) => !byB.has(k)) } };
}

if (require.main === module) {
  const [dirA, dirB, out] = process.argv.slice(2);
  if (!dirA || !dirB || !out) {
    console.error('usage: compare-runs.js <runA dir> <runB dir> <out dir>');
    process.exit(1);
  }
  const result = compare(readRun(dirA), readRun(dirB));
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'blind-sheet.md'), result.sheet);
  fs.writeFileSync(path.join(out, 'blind-key.json'), JSON.stringify(result.blindKey, null, 2));
  fs.writeFileSync(path.join(out, 'metrics.json'), JSON.stringify(result.metrics, null, 2));
  console.log(`Wrote ${out}/blind-sheet.md, blind-key.json (open after grading), metrics.json`);
}

module.exports = { compare, readRun };

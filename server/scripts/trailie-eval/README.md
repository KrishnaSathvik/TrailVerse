# Trailie decision-quality evaluation

Compares Trailie's decisions on the **website** (guest chat route) and through **MCP** (`plan_trip`'s production request builder → `/api/ai/plan-itinerary`). Both surfaces run against the same in-process backend.

It scores **decisions, not wording.** Scenarios carry neutral `decisionFocus` questions, never expected answers. The six Reddit cases are regression probes, not targets.

| File | Purpose |
|---|---|
| `scenarios.js` | 6 Reddit + 10 unfamiliar scenarios (feasible-as-is, genuinely overloaded, short factual, comparison/no itinerary, destination switch, seasonal uncertainty, heat safety, accessibility, multi-park family, permits) |
| `rubric.js` | 7 criteria × 0–2: grounding, feasibility, intent, alternatives, uncertainty, length, verification; plus critical flags |
| `harness.js` | Pure helpers: run plan, cost estimate, budget gate, telemetry summary, result rows, scoring sheet |
| `run-trailie-eval.js` | CLI (dry run by default) |
| `../../../mcp-server/scripts/eval_build_plan_trip_request.py` | Builds the exact MCP request with the production `build_plan_trip_message` / `build_plan_trip_form_data` |

## Rules

- **Evaluation only.** `src/` must never import this folder, and rubric or focus text must never enter Trailie's policy. `src/services/__tests__/trailieEvalHarness.test.js` enforces both.
- **No spend without approval.** A paid run needs `--live --budget-usd=<n>` with n ≤ 10. Every model call is metered against the cap (reserve, then settle).
- **Local only.** In-memory MongoDB; refuses `NODE_ENV=production`.
- **Minimal data.** Output goes to the OS temp dir by default. Rows keep the response text (that is what gets graded) and tool, provider and outcome metadata. They drop anonymous ids, the model's free-text research goal, named entities and evidence bodies.

## Usage

```bash
node scripts/trailie-eval/run-trailie-eval.js                     # plan + estimate, no dispatch
node scripts/trailie-eval/run-trailie-eval.js --surfaces=web --only=gen-short-factual
node scripts/trailie-eval/run-trailie-eval.js --live --budget-usd=6 --variant=baseline    # after approval
node scripts/trailie-eval/run-trailie-eval.js --live --budget-usd=6 --mongo-uri=mongodb://127.0.0.1:27017/   # existing disposable mongod
```

Failure handling:
- A non-200 turn is recorded and the rest of that scenario is skipped; other scenarios continue.
- Budget exhaustion or provider-credit exhaustion stops the run. Partial results are kept, and `summary.json` reports `complete: false` with `stoppedReason`.
- Nothing is retried.
- `--mongo-uri` accepts loopback addresses only. It uses a fresh random database and drops it at the end.

Outputs: `results.jsonl`, `summary.json` (per surface: latency p50/p95, cost, turns with research or an itinerary, median length) and `scoring.md` (grading sheet).

Current estimate for one full variant: 26 runs / 28 turns ≈ $3.4 typical, $5.0 max.
- Assumes ~15k input + ~3k output tokens per model call, 2–3 calls per turn.
- A baseline-vs-after comparison is two variants, so each needs its own approval within the cap.

## Requires

- `OPENAI_API_KEY` for a live run.
- `mongodb-memory-server` able to download its binary (blocked in some sandboxes), **or** a disposable local `mongod` passed with `--mongo-uri`.
- The research provider keys production uses (NPS, Google Maps, Brave/Tavily/Serper, RIDB, weather). Without them the baseline does not represent production.
- `python3` with `pydantic` for the MCP surface.

## Documented MCP coverage gaps

These are recorded, not worked around:
- Non-itinerary questions (advice, availability, single facts, comparisons) go through the MCP host model plus REST tools, not the shared planner.
- `plan_trip` caps trips at 14 days.
- Fixed: `build_plan_trip_message` used to write "for 1 adult" whenever `adults` was missing (the field defaulted to 1). It also produced fragments like "…Olympic National Park. in November." Unknown party size and trip length now stay unstated.

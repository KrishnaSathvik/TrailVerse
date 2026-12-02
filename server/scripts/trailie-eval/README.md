# Trailie decision-quality evaluation

Compares Trailie's decisions on the **website** (guest chat route) and through **MCP** (`plan_trip`'s production request builder → `/api/ai/plan-itinerary`). Both surfaces run against the same in-process backend.

It scores **decisions, not wording.** Scenarios carry neutral `decisionFocus` questions, never expected answers. The six Reddit cases are regression probes, not targets.

| File | Purpose |
|---|---|
| `scenarios.js` | 14 trips dated in **2027** across 8+ parks and seasons, plus 4 re-dated historical regression cases. Covers no-car transit, seasonal roads, family pacing, multi-park routing, seasonal services, access uncertainty, heat safety, preference fit, an overloaded day, a plan that already works, a short factual question, a destination switch, accessibility and a comparison. Each carries a grader-only `travelTimeRelevant` label |
| `rubric.js` | 7 criteria × 0–2: grounding, feasibility, intent, alternatives, uncertainty, length, verification; plus critical flags |
| `harness.js` | Pure helpers: run plan, cost estimate, budget gate, telemetry summary, result rows, scoring sheet |
| `run-trailie-eval.js` | CLI (dry run by default). `--server-root` runs this harness against another checkout's Trailie |
| `compare-runs.js` | Pairs two runs into a blind X/Y grading sheet, a separate key, and numeric metrics |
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
- `complete` is true only when every planned turn returned 200. Otherwise `summary.json` has `complete: false`, `failedTurns`, `failedBySurface` and `incompleteReason`. That reason is `turn_failures`, or `all_turns_failed:<surface>` when a whole surface failed.
- The process exits non-zero unless the run finishes. This includes a hung database connect: connects time out after 15 s.
- Rejected itineraries keep the validator's issue codes (`telemetry.mutationOutcome`), so a 422 can be diagnosed without a rerun.
- `--mongo-uri` accepts loopback addresses only. Arguments split at the first `=`, so a query string such as `?replicaSet=…` is kept intact. It uses a fresh random database and drops it at the end.

Outputs: `results.jsonl`, `summary.json` (per surface: latency p50/p95, cost, turns with research or an itinerary, median length) and `scoring.md` (grading sheet).

Current estimate for one full run: 30 runs / 32 turns, about $3.84 typical and $5.76 maximum. That fits the approved $6 cap, which is enforced per model call.
- Assumes ~15k input + ~3k output tokens per model call, 2–3 calls per turn.
- A before/after comparison is two runs, and each needs its own approval.

## Requires

- `OPENAI_API_KEY` for a live run.
- `mongodb-memory-server` able to download its binary (blocked in some sandboxes), **or** a disposable local `mongod` passed with `--mongo-uri`.
- The research provider keys production uses (NPS, Google Maps, Brave/Tavily/Serper, RIDB, weather). Without them the baseline does not represent production.
- **For the MCP surface:** a Python with the full `mcp-server/requirements.txt` installed. `pydantic` alone is not enough: the request builder imports `server.plan_trip_service`, which imports the `mcp` SDK. Without it every MCP turn fails with `ModuleNotFoundError: No module named 'mcp'`. The runner now refuses to start (`mcp_preflight_failed`) before any spend.
  ```bash
  python3 -m venv /tmp/trailie-mcp-venv && /tmp/trailie-mcp-venv/bin/pip install -r ../mcp-server/requirements.txt
  export TRAILIE_EVAL_PYTHON=/tmp/trailie-mcp-venv/bin/python   # or put the venv's bin first on PATH
  ```

## Documented MCP coverage gaps

These are recorded, not worked around:
- Non-itinerary questions (advice, availability, single facts, comparisons) go through the MCP host model plus REST tools, not the shared planner.
- `plan_trip` caps trips at 14 days.
- Fixed: `build_plan_trip_message` used to write "for 1 adult" whenever `adults` was missing (the field defaulted to 1). It also produced fragments like "…Olympic National Park. in November." Unknown party size and trip length now stay unstated.

## Before/after comparison (same questions, same rubric, same providers)

Always run **this** harness (branch head) so both runs use identical scenarios, rubric and `.env`. Point it at the code under test with `--server-root`.

```bash
REPO=$(git rev-parse --show-toplevel)
git worktree add "$REPO/../trailverse-baseline" cd19435
(cd "$REPO/../trailverse-baseline/server" && npm ci)
cd "$REPO/server" && npm ci
node scripts/trailie-eval/run-trailie-eval.js --server-root="$REPO/../trailverse-baseline/server"          # dry run
node scripts/trailie-eval/run-trailie-eval.js --live --budget-usd=6 --variant=baseline \
  --server-root="$REPO/../trailverse-baseline/server" --out="$REPO/../trailie-eval-baseline"            # approved
# only after separate approval:
node scripts/trailie-eval/run-trailie-eval.js --live --budget-usd=6 --variant=after-legs --out="$REPO/../trailie-eval-after-legs"
node scripts/trailie-eval/compare-runs.js "$REPO/../trailie-eval-baseline" "$REPO/../trailie-eval-after-legs" "$REPO/../trailie-eval-compare"
```

- `summary.json` records the Trailie commit under test and the harness commit separately.
- Grade `blind-sheet.md` before opening `blind-key.json`.

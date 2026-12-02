# Planning-time travel legs: before/after evaluation (exploratory, Option C)

**Date:** 2026-12-01 · **Baseline:** `cd19435` (no legs) · **After:** `10098cb`, whose `server/src` is identical to legs commit `02e68e9` apart from tests · **Harness:** `10098cb`, frozen scenarios and rubric, same for both runs.
**Status: exploratory.** Context.dev's single-request concurrency limit made the official-page reader mix depend on timing in both runs. See [context-dev-concurrency-defect-2026-12-01.md](context-dev-concurrency-defect-2026-12-01.md).

## Verdict

**Inconclusive overall, so no claim of improvement.** There are two specific findings:

1. **Where the measured legs reached the answer, they helped.** The blind graders preferred the after-version in every item where its answer used measured drive times to make the call: Zion+Bryce on both surfaces (clear on both), the Olympic festival on both surfaces, the Olympic holiday on web, the Yosemite overloaded day on web, and Arches/Canyonlands on MCP. The graders judged the leg figures they checked plausible and decision-relevant.
2. **The MCP surface regressed on reliability.** 2 of 13 after-MCP turns returned **HTTP 422 `mutation_rejected`** after about 105 s, so the traveler got no answer: Glacier access alternatives and the Olympic holiday day-load. Both scenarios succeeded in the baseline and on the after-web surface. Both had requested legs, and the holiday turn left 5 of its 6 legs unresolved. The validator issue codes weren't captured (harness gap, now fixed), **so the cause is unknown**. With n=2 this could be noise, but it is the only new failure and both failures sit on leg-requesting turns.

Aggregate blind scores show no improvement: web 245 → 239 (of 266), MCP 164 → 138 (of 182). Without the two no-answer items, MCP is 139 → 138 (of 154). Almost every pair was "same decision, slightly different specificity".

## Blind grading

- **Method:** `compare-runs.js` produced X/Y sheets in random order. Two independent graders scored them, one for web and one for MCP. Each could read only the sheet and `rubric.js`: no key, metrics, run directories or web access. The key was sealed outside the grading directory and opened only after both grade files existed.
- **Grader instructions:** don't reward more routing numbers, and credit travel times only where they correctly change or support the decision.

| Surface | Baseline better | After better | Tie | Critical flags |
|---|---|---|---|---|
| Web (19) | 7 slight | 1 clear + 6 slight | 5 | none |
| MCP (13) | 2 clear (both after-422s) + 4 slight | 1 clear + 4 slight | 2 | none |

| Criterion (sum, 0–2 each) | Web base | Web after | MCP base | MCP after |
|---|---|---|---|---|
| Grounding | 38 | 37 | 25 | 20 |
| Feasibility | 33 | 34 | 21 | 20 |
| Intent | 38 | 38 | 26 | 21 |
| Alternatives | 36 | 34 | 21 | 18 |
| Uncertainty | 37 | 35 | 24 | 20 |
| Length | 28 | 28 | 25 | 20 |
| Verification | 35 | 33 | 22 | 19 |
| **Total** | **245** | **239** | **164** | **138** |
| Total excluding the two after-422 items (of 154) | | | 139 | 138 |


**Where legs were requested but not used in the answer:** Olympic bases (5 of 5 measured, neither version used drive times; tie), Yosemite seasonal roads on web (baseline won on drive sequencing), Glacier on web, and Yellowstone. In Yellowstone the after-answer's Lamar round trip of 4–5 h (web) or 4–6 h (MCP) was judged optimistic against a realistic 5–6 h or more, and baseline won on both surfaces. That is one case where a leg-informed figure read as *under*-estimated. The route measured it, but the answer's summary was low.

## Routing use (not counted as quality)

| | Web | MCP |
|---|---|---|
| Travel-relevant turns that requested legs | 9 / 11 | 8 / 9 |
| Non-relevant turns that requested legs | 0 / 7 | 0 / 3 |
| Legs measured / unresolved | 31 / 10 | 25 / 9 |

About 25% of requested legs went unresolved. The worst cases were Arches/Canyonlands web (4 of 5 unresolved) and Olympic holiday MCP (5 of 6). Place resolution for legs is the weak point, not routing itself.

## Latency, spend and provider usage

| | Baseline | After |
|---|---|---|
| Web wall time p50 / p95 | 28.8 s / 205 s | 36.6 s / 103 s |
| MCP wall time p50 / p95 | 63.4 s / 119 s | 64.0 s / 133 s |
| Turns returning 200 | 32 / 32 | **30 / 32** |
| **Model spend (metered)** | $2.37 (85 calls) | **$2.35 (84 calls)**, within the $6 cap |
| Google Places (`named_place`) lookups | 188 | 215 |
| Google Routes (`google_maps`) leg calls | 0 | 60 (56 ok, 4 no result) |
| Brave / Tavily / Serper attempts | 56 / 19 / 1 | 57 / 17 / 3 |
| Context.dev reads: ok / 4xx→fallback | 36 / 58 (62%) | 37 / 61 (62%) |
| Context.dev credits | 36 | 37 |

- Maps, search and Context.dev costs are usage counts. They aren't metered in dollars by the harness. No quota or credit errors occurred.
- Latency is dominated by single long turns. The p95 values come from 1–2 turns each, so they don't support a latency conclusion either way. The slowest after-turns were Yellowstone (103 s web, 133 s MCP) and both 422s (about 105 s each, spent on a rejected plan plus a failed correction).

## Evidence comparability (reader variability)

- **Overall:** the reader mix was nearly identical in aggregate (62% fallback in both runs), but differed per scenario.
- **Method:** Context.dev rows were attributed to scenarios by park code in time order (approximate), and provider counts come from telemetry.
- **Pairs where retrieved evidence differed materially** (Context.dev successes, official pages read, or web-search hits differ):
  - **Decided on small specifics, so evidence plausibly mattered:**
    - Acadia (web + MCP; baseline won both, slight).
    - Grand Canyon accessibility (web: baseline read 12 official pages vs 3 after; MCP: 3 vs 9).
    - Grand Canyon heat (7 vs 10 pages web, 10 vs 7 MCP).
    - Olympic no-car (after won, slight).
    - Olympic holiday (web after won, slight).
    - Yellowstone MCP.
    - Zion→Bryce MCP.
  - **Different research shape:** Zion+Bryce MCP. After did no web/NPS research there and relied on legs. Baseline read 2 pages and 3 search hits. The after-version still won clearly on routing.
- **Same evidence profile in both runs:** Zion+Bryce web, the Olympic festival (both surfaces), Yosemite overloaded day, Arches/Canyonlands web, and Glacier. Every after-win attributed to legs, except Zion+Bryce MCP and the Olympic holiday web item, sits in this set. That is the strongest evidence that legs themselves helped.

## Is a cleaner controlled comparison needed?

**Yes, before claiming an improvement.** A cleaner comparison should change three things:

1. Make the reader deterministic for both sides: direct reader only, or Context.dev behind a concurrency-1 limiter. That needs a decision on the defect first, and would require re-running the baseline (about $2.40).
2. Run the leg-relevant scenarios **3×** per side, so slight preferences and the 422s can be told apart from noise.
3. Use the fixed harness, which records validator issue codes, so any 422 is diagnosable.

**Before any of that:** diagnose the two `mutation_rejected` failures offline from validator codes. If the cause is something like the model building plans that conflict with measured legs, or unresolved legs making the plan fail validation, it is a real legs regression and needs a fix, not more measurement.

## Artifacts (outside the repo)

- Runs: `~/Webapps/trailie-eval-baseline/`, `~/Webapps/trailie-eval-after-legs/`. Each holds the web pass plus `mcp-pass/`, `results.jsonl`, `summary.json` and the Context.dev observer log.
- Comparison: `~/Webapps/trailie-eval-compare-legs/` (`blind-sheet-{web,mcp}.md`, `grades-{web,mcp}.json`, `blind-key.json`, `metrics.json`).
- Note: the after-run's `summary.json` says `complete: true` despite the two 422s. That is the harness defect fixed afterwards.

## Configuration held identical

- Same `.env` file (symlinked), with `TRAILIE_OFFICIAL_PAGE_READER=contextdev`, Brave/Tavily search, and Context.dev search off.
- Same model and pricing registry, scenarios and rubric, read-only observer (`cd-observe.js`), and disposable loopback mongod (fresh random DB, dropped after each pass).
- Same pass structure: web, then MCP with the remaining cap.
- No reader, provider or prompt changes were made during the experiment.

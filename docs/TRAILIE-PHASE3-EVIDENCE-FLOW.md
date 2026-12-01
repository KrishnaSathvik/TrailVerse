# Trailie Phase 3 — planning-time travel evidence (investigation and proposal)

Status:
- **§3 (`legs`) implemented** on `claude/keen-edison-ubmful` after commit `cd19435`.
- Not changed: policy text, lookup budget, model-call limit, correction round, Context.dev, itinerary editing.
- **Baseline = commit `cd19435`** (before `legs`). Run it there; see §5.

## 1. How a feasibility decision is made today (verified in code)

```text
traveler message
  → model call 1 (policy + saved context)
      ├─ answers directly, or
      ├─ proposes a trip update, or
      └─ makes ONE read_travel call ──► research()                   trailieTravelData.js:455-531
                                         facts, named places, coordinates
                                         NO routes: "Transfer routing is finalized
                                         against the proposed stop order" (:528-529)
  → model call 2: writes the itinerary AND the advice ("drop X", "this works")
      └─ propose_trip_update ──► finalizeProposal()                   trailieTravelData.js:631-694
                                  grounds new stops, measures routes for the
                                  proposed stop order (routes(), :351, :690)
                              ──► validateSimpleMutation()             trailieSimpleGuard.js:149-485
                                  attaches drivingTimeFromPreviousMin (:401, :420)
                                  rejects only day_exceeds_24_hours / daily_drive_limit_exceeded
  → accepted → persisted → measured times shown on the itinerary
  (correction round, only on rejection: feedback carries issues and durationFindings, not route times)
```

## 2. Root cause

**Measured travel time arrives after the decision.** The model decides what fits, what to cut, and what to say about feasibility in call 2, using only general knowledge of distances. Google-measured times are computed in `finalizeProposal` and used only to:
1. reject days longer than 24 hours or over a traveler's daily driving cap, and
2. label the saved itinerary.

A day the model trimmed too cautiously is never re-examined. The prose recommendation ("skip Devil's Punchbowl") is never checked against the times it implies.

This is a **data-flow (tool-contract) problem**, not a policy problem.

Contributing factors:
- **Misleading tool description.** `read_travel` says "The backend resolves sources, coordinates **and dependent routes**" (`trailieTravelData.js:28`). The model can reasonably believe routes are already accounted for. They aren't during research.
- **`travelMode` is accepted by `read_travel` but unused in research.** It only influences the mode chosen later at finalization (`:682`).
- **Policy text leans toward removal under uncertainty** (`trailieModelFirstPolicy.js:40`, `:55`). Per the agreed order, this is left alone until the evidence-flow fix is measured.

## 3. Proposed change (smallest)

**Let the model ask for travel times between named places inside the same `read_travel` call it already makes.**

1. **New optional `legs` argument** on `read_travel`: `[{ from, to }]`, at most 6, place names. The schema description says to use it when travel time between specific places affects the decision. The model decides; nothing is automatic.
2. **In `research()`:**
   - Ground the leg endpoints through the existing `resolveNamedPlaces` + `groundCoordinates`, the same path as `places`.
   - Call the existing `routes()` for each leg. Mode comes from `travelMode`, otherwise the existing `transferRouteMode(planningState.transportation)`.
3. **Return measured results in `modelContext.travelTimes`:** `[{ from, to, mode, minutes, status: 'measured' | 'unresolved' }]`. Unresolved legs stay unknown, consistent with the existing "unknown is not negative" note.
4. **Correct the tool description.** Times are measured only for requested legs; stop-to-stop routes for the saved itinerary are still measured after a proposal.

Why this is minimal and safe:
- **No new engine.** It reuses `resolveNamedPlaces`, `groundCoordinates` and `routes()` unchanged.
- **No double cost.** The measured route evidence stays in the request session. `routes()` already skips a pair with existing evidence for the same origin, destination and mode (`:355-356`), so finalization reuses it and the guard validates against the same measurement.
- **No lookup-budget change.** Legs ride in the one existing `read_travel` call.
- **Not mandatory.** No `legs`, no routing calls. Simple factual questions are unaffected.
- **Bounded.** At most 6 legs, run in parallel inside the existing research phase timeout; each leg is one Google routing request with cost tracked by the existing provider accounting.
- **Parity.** MCP `plan_trip` → `/api/ai/plan-itinerary` → the same runtime and tools, so web and MCP get it together with no adapter change.
- **Nothing downstream changes.** Itinerary creation, `finalizeProposal`, the guard, persistence and manual editing are untouched. The manual-edit drive-time loss is Phase 4.
- **No policy rewrite.** If the baseline shows the model never uses `legs` when it should, one neutral capability sentence can be considered afterwards, measured separately.

Tests to add with the change (no live calls):
- legs → one route request per leg
- legs over the cap → rejected as invalid
- unresolved endpoint → `status: 'unresolved'`, no route call
- finalization reuses leg evidence (zero extra route calls for the same pair and mode)
- no legs → zero route calls
- tool-schema fixture and One-Brain contract updates
- MCP passthrough unchanged

Limit to know: this covers places the model can name when it makes its one research call. That includes every traveler-named stop, which is all six Reddit day-feasibility cases. Stops the model discovers *during* research cannot be timed before deciding without a second lookup (§4).

## 3a. What was implemented

Files:
- `server/src/services/trailieTravelData.js`
- `server/src/services/trailieSimpleRuntime.js` (telemetry only)
- `server/scripts/trailie-eval/harness.js` and `run-trailie-eval.js` (leg counts, code version)
- Tests: `server/src/services/__tests__/trailiePlanningTimeLegs.test.js` (new); schema-key test updated in `trailieSimpleRuntime.test.js`

What changed:
- **Schema.** `read_travel.legs`: optional, `[{from, to}]`, `maxItems` = the configured limit. The limit is `createSimpleTravelTools({ maxRouteLegs })`, 0–6, default 6. The description mentions no providers (an existing invariant test).
- **Validation.**
  - Malformed legs, or more than 24 entries → `invalid_legs`.
  - Duplicates (case/spacing-insensitive) and place-to-itself legs are dropped.
  - Legs beyond the limit are returned as `not_measured / leg_limit_reached`.
- **Grounding.** Leg endpoints join the existing requested-place batch: `resolveNamedPlaces` → `groundCoordinates`.
- **Measuring.**
  - Uses the existing `routes()`.
  - The mode comes from the existing `transferRouteMode(planningState.transportation, { requestedMode: travelMode })`, the same function finalization uses.
  - No usable mode (car-free, no alternative requested) → `unresolved / no_usable_travel_mode`, and no routing request.
- **Model context.** `travelTimes[]`:
  - measured: `minutes`, `miles`, `mode`, `evidenceId`, provider, `observedAt`
  - or `unresolved` with a reason: `place_unresolved`, `location_unknown`, `route_unavailable`, `no_usable_travel_mode`
  - or `not_measured`
  - plus a note that unknown is not zero.

  This is the `function_call_output` the model reads **before** it proposes.
- **Reuse.** `routes()` now skips a pair only when a still-usable (unexpired) measurement exists for the same origin, destination and mode (`measuredRoute`). Finalization therefore reuses a planning-time measurement only when inputs are equivalent and it has not expired: route evidence is currently valid for 30 minutes. A different mode or the reverse direction is measured separately.
- **Validation unchanged.** A missing measurement still produces an `unverified` edge with `durationSeconds: null`, never zero (asserted).
- **Description.** It no longer claims "dependent routes"; it says times are measured only for listed legs.
- **Telemetry.** Per research call: `routeLegs` counts plus statuses and modes only, no place names. The harness summarizes `turnsWithLegs`, `legsMeasured` and `legsUnknown`, and records the git commit.
- **Parity.** All five Trailie routes, including MCP's `/plan-itinerary`, share one handler and one `createSimpleTravelTools()`. A test asserts this.

Evidence the model gets times before deciding:
- `trailiePlanningTimeLegs.test.js` › "the model sees measured travel times before it proposes". It reads the second model call's input and finds the measured leg.
- The same test shows exactly one routing request for the whole turn, because finalization reused it.

Routing usage and latency:
- One routing request per *new* measured leg (at most 6 per turn), in parallel inside the existing research phase timeout (30 s).
- Equivalent legs are not re-measured at finalization, so for a plan whose stop order matches the requested legs the routing work moves earlier rather than doubling.
- No legs → no change.
- **Real latency and cost have not been measured** (no live run). The post-change harness run reports them.

### Server regression (full `src` suite, before vs after)

Both runs used the same database-less configuration (this container cannot start MongoDB), the provider-denied test runner, and 2 workers.

| | Baseline `cd19435` | `legs` `02e68e9` |
|---|---|---|
| Tests | 7,851 | 7,864 (+13 new `legs` tests) |
| Passed | 7,367 | 7,397 |
| Failed | 432 | 415 |
| Skipped | 52 | 52 |

Findings:
- **New failures: 0.** Compared test by test, with timestamped test names normalized.
- **All 415 remaining failures also fail on the baseline.** By cause:
  - 287 report MongoDB connection or buffering errors.
  - 93 time out in DB setup hooks.
  - 35 are persistence assertions (`persistence_failed`, index creation) in DB-backed suites.
- **The 17 tests that "pass after" are not fixed by this change.** They are the `src/eval/stage14_7` launcher tests, which check absolute repo paths and subprocesses. They failed in the baseline because it ran from a temporary git worktree.
- **The database-backed suites still need a run with MongoDB** (CI or a developer machine) before release.

## 4. Additional lookups — investigation only (not changed)

Today:
- `createSimpleRuntime` rejects `maxToolCalls > 1` (`trailieSimpleRuntime.js:40`).
- After research only the propose tool is offered (`:195`).
- Any other call ends the turn with a canned reply (`:382-383`).
- The correction round forbids research.

A safe design, if the baseline shows it is needed:

| Concern | Design |
|---|---|
| When | Model-demanded only. A second `read_travel` is allowed after the first; never forced |
| Scope | Second call narrowed to `legs` / `places` / operational topics. No web-discovery topics, so it cannot become an open-ended crawl |
| Time | One shared research deadline across both calls (today each phase has `phaseTimeoutMs`) |
| Model calls | research → model → research → model uses all 3 calls and leaves no correction round. Either `maxModelCalls` becomes 4 (+1 call, about $0.06 worst case per turn) or correction is skipped when two research calls were used. **This tradeoff needs a decision.** |
| Contract | Constructor bound becomes `maxToolCalls ≤ 2`. Round instructions change from "No more research" to "one narrowed lookup remains". One-Brain CI fixtures update |
| Measurement | Harness before/after: research-turn share, latency p95, cost per turn, decision-quality scores |

Recommendation: ship §3 first, measure, and only then decide on §4.

## 5. Baseline run (approved: $6 cap, local only)

| Item | Value |
|---|---|
| Command | `node scripts/trailie-eval/run-trailie-eval.js --live --budget-usd=6 --variant=baseline` (`--mongo-uri=` if a local disposable mongod is used) |
| Code under test | **Commit `cd19435`**: Phase 1/2 work, no `legs` |
| Coverage | All 16 scenarios on web; 10 overlapping scenarios on MCP (6 documented exclusions) → 26 runs, 28 turns |
| Expected calls | About 56 model calls typical, 84 maximum; Google routing calls only at finalization of itinerary turns |
| Estimated cost | About $3.36 typical, $5.04 maximum (15k input + 3k output tokens per call at $2/$10 per 1M) |
| Proposed cap | $6, enforced per call (reserve-then-settle); the run stops cleanly before exceeding it |
| Failures | Non-200 turn → recorded, rest of that scenario skipped, others continue. Budget or credit exhaustion → run stops, partial results kept, `summary.json` `complete:false` + reason. No retries |
| Outputs | `results.jsonl`, `summary.json`, `scoring.md` in a temp dir (outside the repo) |
| Grading | People, with `rubric.js`; never fed back into the runtime |

**Environment requirements** (none are met in this cloud container today):
- `OPENAI_API_KEY` and network to `api.openai.com`.
- The same research provider keys production uses: NPS, Google Maps, Brave/Tavily/Serper, RIDB, weather. Without them research degrades and the baseline would not represent production.
- A MongoDB: either `mongodb-memory-server` able to download its binary, or a disposable local `mongod` passed with `--mongo-uri` (loopback only, fresh random database, dropped at the end).
- `python3` with `pydantic` for the MCP surface.

The natural place is a developer machine with the server's development `.env`.

**How to run it (local development machine):**

```bash
git fetch origin claude/keen-edison-ubmful && git checkout cd19435
cd server && npm ci
node scripts/trailie-eval/run-trailie-eval.js                       # dry run: expect 26 runs / 28 turns
node scripts/trailie-eval/run-trailie-eval.js --live --budget-usd=6 --variant=baseline --out=../trailie-eval-baseline
```

- Add `--mongo-uri=mongodb://127.0.0.1:27017/` if `mongodb-memory-server` can't download its binary.
- Keep `trailie-eval-baseline/` (results, summary, scoring sheet) **outside git**. It contains model output.
- Then check out the branch head and run the same command with `--variant=after-legs --out=../trailie-eval-after-legs` **only once that second run is approved**.
- Prompts, provider configuration and Context.dev settings must be identical between the two runs.

Status in this session:
- **Not run.** This cloud container has no OpenAI key or OpenAI network access, no production research keys, and cannot fetch a MongoDB binary.
- No folder on the owner's computer is shared with the session.
- No results were simulated.

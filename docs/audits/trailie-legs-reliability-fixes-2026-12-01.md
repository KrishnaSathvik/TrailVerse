# Planning-time legs: root causes and fixes after the exploratory eval

**Date:** 2026-12-01 · **Follows:** [trailie-travel-legs-eval-2026-12-01.md](trailie-travel-legs-eval-2026-12-01.md) · **Status:** fixed in the working tree, not committed, not deployed. No Phase 4 work.

## 1. The two MCP 422s (P0)

**Method:**
- The eval rows kept no validator codes, so I reproduced the two scenarios on the after-code with the runtime's own diagnosis capture (`TRAILIE_DIAGNOSIS_CAPTURE=true`, gitignored).
- A preload hook wrapped the two validators that fired and logged required names, plan labels and links. No `src` changes were involved in diagnosis.
- Two reps of each scenario cost $0.56 in model spend.

**Reproduced:** Glacier failed again on rep 1 with the same 422. The Olympic holiday turn passed on both reps, so the failure is intermittent.

**Verified chain (Glacier):**

| Round | What happened | Issue code |
|---|---|---|
| 1 | The model linked `nps.gov/glac/planyourvisit/trailstatusreports.htm`, a real NPS page that wasn't in the retrieved evidence | `guidance_link_unsupported` (a correct rejection) |
| 2 (correction) | The traveler had written "the **Highline Trail**". The name was unresolved, so place recovery marked it `traveler_required_place`. The corrected plan kept Highline as an explicit *experience* block on day 2 ("A weather-dependent Highline out-and-back"). | `traveler_required_place_unresolved` → 422 |

**Root cause:**
- `requiredPlaceRecoveryIssues` accepted an experience block only if its **label contained the exact phrase** "Highline Trail". A label such as "Highline out-and-back" was rejected even though it honestly represents the traveler's request.
- The check runs **only on the correction path**, so any first-round rejection exposes it.
- Baseline Glacier was also corrected on both surfaces and happened to pass.

**Did legs contribute?**
- **Not to the verified Glacier failure.** All 3 legs were measured in the failing rep, and the unresolved trail names came from `places`, which existed before legs.
- In every capture, leg-only endpoints were never treated as traveler-required. The model writes them as "Port Angeles, Washington", which doesn't match the traveler's exact words.
- The **original eval's holiday 422 is unverified**: its codes weren't captured, and it didn't recur in 2 reps. Its traveler-named unresolved place ("Spruce Railroad Trail") puts it in the same exposure class.

**Fix (`server/src/services/trailiePlaceRecovery.js`):**
- The requirement is unchanged: a traveler-named place must still be visibly represented.
- An experience block now represents the place when its label or note contains the full name, or its **label** contains the name's distinctive words. Only generic feature words (trail, hike, walk, loop, path, the) may be dropped.
- An experience about something else, a partial name only in a note, a non-experience block, or a name made only of generic words never qualifies.
- 11 new tests, including the negative cases.

**Not changed:** the guidance-link check, which correctly rejects links that aren't in the evidence. Possible follow-up, needing a decision: strip an unsupported link automatically, as booking replies already do, instead of spending a full correction round on it (about 40 s and about $0.06 per occurrence). Every observed first-round rejection in the reproductions was this code.

## 2. Unresolved legs (P1/P2)

**Method:** read the named-place diagnostics in the captured research, then replayed every unresolved name through the resolver using the exact Google candidates captured at the time.

**Root cause:** every unresolved leg traced to `name_mismatch` in `matchName`, not to Routes. Routes succeeded on 56 of 60 calls in the eval.

| Requested | Google's candidate | Now |
|---|---|---|
| Port Angeles, Washington / Forks, Washington | Port Angeles (WA) / Forks (WA) | **resolved** (`state_qualified`) |
| Portland, Oregon | Portland (OR), but the trip's region is WA | **resolved**: a name's own state overrides the trip-region bias |
| St. Mary Falls | Saint Mary Falls (2 candidates) | `abbreviation_equivalent` match, still **ambiguous**, honestly |
| Highline Trail / Grinnell Glacier Trail | "… Trailhead" | **unchanged by design**: grounded alternative only |
| Kalaloch Beach | "Kalaloch Beach 4", "… Public Beach Access" | unchanged: genuinely ambiguous |
| Old Faithful | two exact "Old Faithful" identities | unchanged: existing ambiguity rule |

**Constraint respected:** I first added a trail ↔ trailhead equivalence. An existing locked test from the one-brain architecture commit, and [trailie-architecture.md](../trailie-architecture.md) ("similar names … substring match … cannot establish the relationship"), forbid it, so I removed it. A test now asserts that non-equivalence.

**Fix (`namedPlaceEquivalence.js`, `namedPlaceEvidenceProvider.js`):**
- **State qualifier.** "X, \<US state\>" matches "X" only when the provider's own address data puts the candidate in that state. It follows the same pattern as the existing verified park-qualifier match.
- **Standard abbreviations.** St./Mt./Ft. match Saint/Mount/Fort, but never as the final word ("Main St").
- **Uniqueness, country and region checks** are unchanged.

**Measured on captured data:** 7 of the 10 unresolved legs in the 4 captured research turns would now be measured. The rest are trailheads or ambiguous names.

**Summarisation (Yellowstone Lamar):** one run with capture cost $0.09.
- Routes measured West Yellowstone → Lamar Valley at 112 min one way (66 mi).
- The answer said "roughly 4–5 hours of total driving, potentially more with wildlife jams". That is a correct doubling plus a buffer.
- **There is no units, direction or aggregation bug.** The grader's 5–6 h+ reflects real July conditions that free-flow routing doesn't model, such as wildlife jams, the endpoint pin's location, and stops.

## 3. Official-page reader (P1)

| Strategy | Evidence | Verdict |
|---|---|---|
| Context.dev first, parallel (old) | Eval: 62% fell back after 4xx (429) responses; reader mix depended on timing | unreliable |
| Context.dev behind a limiter only | 6 reads serialised at about 0.6 s p50 / 2.5 s p90 is about 3.6–15 s, against an 8 s provider and 30 s research deadline | too slow as the main path |
| **Direct first for HTML (40k chars) + Context.dev for PDFs and direct failures, behind a shared limiter** | Morning audit: direct at 40k matched Context.dev's extractor coverage on HTML at 18 ms vs 600 ms p50. Live run now: 34/34 eval pages, 0 fallbacks, all direct, p50 15 ms / p90 226 ms, 0 credits. 2 concurrent PDFs both read by Context.dev, serialised (623 / 974 ms), no 429, 2 credits. | **chosen** |

**Changes:**
- `contextDevClient.js`: a shared FIFO slot pool sized by `CONTEXT_DEV_MAX_CONCURRENCY` (default 1, the plan limit). A queue deadline fails fast with `context_dev_queue_timeout`, and cancellation removes the waiter.
- `directOfficialPageEvidenceProvider.js`:
  - The direct cut is 40k chars, up from 8k. **12 of 34 eval pages exceeded 8k and were cut silently.**
  - Every read records `pageRead: { reader, truncated, textChars, keptChars, fallbackFrom, fallbackReason }` in `normalizedValue`, which the model sees.
  - PDF bytes are refused by the direct reader (`official_page_unreadable_pdf`) instead of becoming "text".
  - With `TRAILIE_OFFICIAL_PAGE_READER=contextdev`: HTML goes direct first with Context.dev fallback; PDFs go to Context.dev first, waiting at most 1.5 s for a slot.
- `trailieTravelData.js`: `providerOutcomes[].pageReads` carries the reader, truncation and fallback reason for each page into telemetry. The eval harness keeps it.
- Fallback still never makes a page unreachable. Cancellation and the test tripwire still propagate.

## 4. Legs can be disabled

`TRAILIE_PLANNING_LEGS=off` sets the leg limit to 0 and gives the model **exactly the pre-legs `read_travel` tool**: no `legs` property and the original description. Nothing else changes. The default is on (current behaviour). This also enables a clean same-code A/B.

## 5. Website vs MCP

- **Same runtime and same rejection handling.** A final rejection is a 422 with a plain-language message on both surfaces.
- **The difference is exposure.** MCP always requests an itinerary, so every turn goes through validation and correction: 11 proposals vs 7 on web in the after-run. The correction-path defect therefore surfaced on MCP.
- **Production already records `mutationOutcome` issue codes** (`recordMutationOutcome`). Only the eval harness dropped them, and that is fixed.

## 6. Tests

- **New or changed:** place recovery (11), name matching and provider (7), reader strategy (12), legs switch (1), eval harness (5 new, 1 updated).
- **Server:** focused suites all pass. The services/utils/routes sweep: 6727 pass; failures are `feeFreeDaysService` (fails on clean HEAD too) and full-load flakes (`trailieReviewQueue`; on clean HEAD under the same load, `sharedTripRevisions` and `answerStream`), all passing when run alone.
- **Full suite:** `capturedFixturesBootstrap` fails only because of a stray local private artifact from Aug 6.
- **MCP (Python):** 152 pass.
- **Frontend:** not touched; not run. Browser and end-to-end testing deferred.

## 7. Spend

| | Amount |
|---|---|
| Model calls | $0.64 (repro $0.31 + $0.24, Yellowstone $0.09) |
| Context.dev | 2 credits |
| Direct reads | free |
| Google Places/Routes | used only inside the 5 reproduced turns |

## 8. Is a clean follow-up evaluation needed?

**Yes, small and controlled, after approval:**
- Run the same code with the reader now deterministic (direct-first), comparing `TRAILIE_PLANNING_LEGS=off` vs on.
- Cover the 9 travel-relevant scenarios plus Glacier and Olympic holiday, 3 runs each, on MCP and web.
- Use the fixed harness, which records issue codes and page reads.

| | Estimate |
|---|---|
| Model cost | about $0.09–0.19 per turn |
| 11 scenarios × 2 surfaces × 2 arms × 3 runs (132 turns) | **about $12–25** |
| Single surface (MCP) | about half that |

**Pass bar:** no 422s, and the legs arm wins or ties where routing matters.

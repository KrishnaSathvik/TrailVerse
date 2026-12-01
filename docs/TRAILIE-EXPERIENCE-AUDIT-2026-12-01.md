# Trailie experience audit — pre-implementation report (2026-12-01)

Scope: the "Product Experience, Response Quality, and Analytics Improvement Plan" brief, including the
"Preserve Model-Driven Intelligence" requirement. Audit only — **no product code changed**.

Evidence key: **[V]** verified by reading code or running it; **[H]** hypothesis, needs a test or live data.

Inputs: PostHog 30-day export supplied by the product owner (Trailie project), code on `main` @ `2382cd6`.

---

## 1. What already works

| Area | Evidence |
|---|---|
| Model-first runtime is the default; research is model-demanded, matching the locked architecture | `server/src/config/trailieRuntimeSelection.js:8`, `docs/trailie-architecture.md:179-187` [V] |
| **MCP planning uses the same brain.** `plan_trip` calls `POST /api/ai/plan-itinerary`, which runs the same `createSimpleRuntime` and policy. No Python copy of travel logic | `mcp-server/server/client.py:291`, `server/src/routes/modelFirstTrailie.js:360-364` [V] |
| Measured drive times are computed by Google routing after a proposal and never authored by the model | `trailieTravelData.js:351, 690`; policy `:57` [V] |
| Chat edits leave untouched days byte-stable | policy `:33`, day-shape contract [V] |
| Welcome screen: four chips fill the composer (no auto-send); "Add trip details" kept; chips hidden once any user turn exists | `TripPlannerChat.jsx:459-464, 621-622, 3911-3943` [V] |
| Park entry: `?park=&name=` gives the "Planning X" header and a prefill guarded by `entryDraftAppliedRef`/`existingTripId`; destination changes freely after the first turn | `usePlanAI.js:284-305`, `TripPlannerChat.jsx:1534-1543`, `planAiHeaderMeta.js:95-127` [V] |
| Referrer is never read to infer a park | grep [V] |
| Server-confirmed save signal exists on the client: `data.persisted === true && data.tripId` | `TripPlannerChat.jsx:2669-2674`; server returns 503 unless persisted `modelFirstTrailie.js:271-275` [V] |
| Thumbs feedback UI exists (stored server-side) | `MessageBubble.jsx:226,301` [V] |
| `$pageview` is sent once per pathname via `AnalyticsPageTracker` | `AnalyticsPageTracker.jsx:12-16` [V] |

## 2. What is demonstrably broken

| # | Bug | Evidence | Effect on the data we looked at |
|---|---|---|---|
| B1 | `trailie_chat_started` fires on component mount and again on every remount (new chat, opening a saved trip, coming back from /itinerary, `?ask=` change) | `TripPlannerChat.jsx:556-562`, `PlanAIContent.jsx:180`, `PlanningEntryBoundary.jsx:44` [V] | 813 "starts" vs 29 senders |
| B2 | `has_itinerary` reads `data.plan.days`, which no response shape has. The correct field is `data.hasItinerary` (`!!response.itineraryData`, this turn's mutation) | `TripPlannerChat.jsx:2372,2678`; `modelFirstTrailie.js:280-281` [V] | 0 itineraries recorded |
| B3 | Aborts (cancel, new chat, unmount, superseding send), guest-limit conversion and the no-providers path report no outcome. Server "retryable failure" turns are logged as success | `TripPlannerChat.jsx:1587, 2471, 2723-2727` [V] | 60 submits vs 55 outcomes is not "5 failures" |
| B4 | `duration_ms` reads `thinkingStartTime` React state from a stale closure, so the value is likely ≈ epoch ms | `TripPlannerChat.jsx:269, 2452, 2475, 2736` [H — confirm with a test] | latency unusable |
| B5 | `turn_index` counts failed guest turns and skips hidden intake sends, and the submit event fires before the no-providers return | `TripPlannerChat.jsx:1575-1590, 1657-1662` [V] | first-message counts skewed |
| B6 | `logPlanAiSessionStart` discards the `parkCode`/`userType` it is given | `analytics.js:264-266` [V] | no entry context |
| B7 | **Manual itinerary edits erase verified drive times beyond the edited pair.** `syncDayStructureStopIds` → `normalizeDayTravelEdges` rebuilds edges as `{sourceStopId,targetStopId,relationship,modeIntent}` and drops `status/durationSeconds/travelMode/source`, which `verifiedTransferLabel` needs. `add_day`/`remove_day` re-sync **every** day | `manualTripMutation.js:47,103,196,206`, `travelEdgeValidation.js:63-111`, `tripPresentation.js:22-36` [V — reproduced: `remove_stop c` on A→B→C strips the verified A→B time; `add_day` strips all days] | violates "preserve unaffected itinerary information" |
| B8 | Park `?park=` code is not validated. An invalid code still sets `formData.parkCode`, and the header shows the raw `name` param (home sends `park=unknown&name=Park`) | `usePlanAI.js:284-305`, `app/home/page.jsx:809` [V] | untrusted display text; bad context to the model |
| B9 | PostHog identify only happens on explicit `login()`. It is missing after signup, email-verification auto-login and session restore; there is no reset on token expiry | `AuthContext.jsx:198-262, 296, 308, 341-365` [V] | returning users mostly anonymous → retention unmeasurable |
| B10 | Eval harness `qualify-trailie-core-local.js` price table lacks the current model, so it throws `unexpected_model` | per audit [V by agent, re-check before use] | no working quality harness |

## 3. What is missing

- **Trip save event.** The confirmation point exists (§1) but nothing fires; the first save is distinguishable from updates (`requestMetadata.tripId === null`).
- **Share and feedback events.** `logShare` (5 call sites in `ShareButtons.jsx`), `logTripShareCreated` and `logAIFeedback` (0 call sites) are no-op stubs (`analytics.js:362-378`). Trailie share (`TripPlannerChat.jsx:3189-3227`) and thumbs feedback emit nothing.
- **Request pairing.** `clientTurnId` exists (`:1624`) but is not sent, and `ALLOWED_PROPERTIES` would drop it.
- **Entry context on events.** No `entry` (direct / park / ask / intent / resume) or validated park code is sent. Suggestion clicks are not tracked.
- **Park-aware chips.** The four chips are a constant (`lib/trailieDemoPrompts.js:23-48`). A reusable pattern already exists: templated per-park FAQ questions built from structured facts (`lib/parkPlanningContent.js:286-314`, `data/parkCrowdFacts.json`, `data/parkReservationFacts.json`). No hand-written per-park questions are needed.
- **Pre-decision route data.** The model cannot request drive or walk times while deciding: `driving_time` is not a `read_travel` topic (`trailieTravelData.js:43-54`), and routes run only after a proposal (`:690`).
- **Data sources.** No tides provider anywhere. GTFS transit services exist but are reachable only from `parkController.js`, not from chat. `hotel_live`/`flight_live` topics have no provider.
- **Web↔MCP behavioural parity test.** Existing tests check plan shape and passthrough only (`mcp-server/tests/test_canonical_parity.py`, `test_model_first_contract.py`, One-Brain CI).

## 4. Configuration-only items

- **`capture_pageleave: true`** (`posthogClient.js:64`) makes session duration and bounce rate meaningful. One line; doesn't affect the brief's events.
- **Context.dev** search and official-page reader are behind `TRAILIE_WEB_SEARCH_PROVIDER` / `TRAILIE_OFFICIAL_PAGE_READER` (`contextDevConfig.js:38-55`). Enabling them is a production env decision, not code.
- **PostHog dashboard.** Discovery / Engagement / Follow-through / Retention insights can be built once B1–B3 are fixed. Annotate the deploy date so old `trailie_chat_started` numbers aren't compared with new ones.
- **Reddit links.** `?utm_source=reddit` is a posting-habit change. Whether posthog-js still attaches `utm_*` with `before_send` scrubbing needs one live check [H].

## 5. What requires implementation (proposed, by phase)

**Phase 1 — analytics (frontend only, no reasoning changes)**
1. Rename the mount event to `trailie_viewed`, firing once per conversation scope (not per remount), with `entry` and validated `park_code`. Stop emitting `trailie_chat_started` (no dual-fire), and add a PostHog annotation.
2. Add `trailie_first_message`: first user-visible send per conversation id, after the providers check, with `entry` and `park_code`.
3. Single outcome emitter per `clientTurnId`: `success | failed | aborted | guest_limit | retryable_failure`. Add `turn_id` to `ALLOWED_PROPERTIES` (random id, no content). Fix the `duration_ms` source to a ref.
4. `has_itinerary` ← `data.hasItinerary`.
5. `trip_saved` on `persisted && tripId`, with `first_save: boolean`. No trip content.
6. Implement `logShare`, `logTripShareCreated` and `logAIFeedback` at their real sites, plus a `trailie_suggestion_selected` chip click (prompt id only).
7. Identify after signup verification and session restore; reset on token expiry.
8. Tests: Vitest for each event, including no duplicate first message and abort/guest-limit outcomes.

**Phase 2 — contextual welcome chips (frontend, no reasoning)**
- Resolve `park` against the already-loaded park list. Use the list's `fullName`, never the `name` param. An invalid or missing code falls back to the generic chips and generic header.
- Add `getParkStarterPrompts(park)`: four **questions** from a few generic templates parameterised by park name. Optionally pick slots from existing structured facts (e.g. reservation system present). Facts drive selection only, never chip wording. Same `SuggestedPrompts` component, same layout.
- Render only when `isWelcomeState`; resume is unaffected. Chip click still only fills the composer.

**Phase 3 — reasoning root causes (server; shared by web and MCP `plan_trip`)**

| Weakness | Root cause (layer) | General fix |
|---|---|---|
| Over-cutting feasible stops | **Data timing**: no measured times before the decision (tool contract). **Policy**: `:40`/`:55` bias toward removal; no "uncertain ≠ infeasible" principle, though `:27` applies it to access | Add a route topic to `read_travel` that reuses the existing `routes()` for named places. Add one general principle: when feasibility depends on conditions, say what it depends on instead of removing; protect fixed commitments. No templates, no per-place rules |
| Hedging despite tools | **Runtime budget**: `maxToolCalls` hard-capped at 1 (`trailieSimpleRuntime.js:37-40`). **Policy**: `:17` gives the hedge phrase as the model answer; `:24` says "do not research again" | Allow a bounded, model-demanded second research round only when the first left a decision-critical unknown; measure latency and cost. Replace the `:17` example with a principle (name the specific unknown and the check only when it changes the plan) |
| Length | **Policy** `:15` asks for "full" explanations of research limits. **Model params**: no verbosity control; the 10k cap covers JSON + prose and failing it is a hard `model_incomplete` | Tighten `:15` to "answer first; depth follows the request". Evaluate the Responses `text.verbosity` parameter; leave the cap |
| MCP input dilution | `plan_trip_service.py:106-163` rewrites the host's arguments into template text; `relaxed_afternoon` injects "one relaxed afternoon" | Forward the traveler's own words in `message` when the host has them; drop the injected pacing text unless the traveler asked |

Regression and generalisation: revive `qualify-trailie-core-local.js` (price table and assertions). Run the six Reddit scenarios plus about 10 dissimilar cases (feasible-as-is, genuinely overloaded, short factual, no-itinerary, destination switch, conflicting info) through the web route **and** through `build_plan_trip_message` → same backend. Score with a rubric, not wording similarity. Compare before and after; claim nothing without the comparison.

**Phase 4 — itinerary edit reliability**
- Fix B7: carry verified fields through `normalizeDayTravelEdges` for pairs whose endpoints and order are unchanged. Only new adjacencies lose time.
- Then optionally recompute the new adjacencies via the existing routing service in the manual-mutation controller (async, failure leaves "timing not verified", which the UI already handles).

## 6. Conflicts between the brief and the code

1. **"Investigate 2–3 tool calls."** The runtime constructor throws on `maxToolCalls > 1` and the correction round forbids research. Raising it is a deliberate runtime-contract change, not a tweak. It stays consistent with the locked architecture ("research is model-demanded"), but One-Brain CI fixtures will need updating.
2. **"Trailie and MCP equal intelligence."** True today for planning (`plan_trip` = same runtime). MCP's other tools (`get_park_details`, `compare_parks`, `search_parks`, `find_events`) return REST data that the *host* model (Claude/ChatGPT) reasons over under `host_instructions.py`. That is inherent to MCP. Equalising means aligning `host_instructions.py` principles (uncertainty, choose-don't-list) with the policy, or routing those questions through Trailie. **This needs a product decision.** Recommendation: align the principles and document the difference.
3. **"Don't classify direct as bots without evidence."** Agreed. Note B1 inflates *all* segments' denominators via remounts, so per-source rates in the existing data are biased, and direct (repeat/own use) most of all.
4. **"Recalculate routes after manual edits."** The manual-mutation path is currently pure and synchronous. Recomputing adds a network call to an edit endpoint. B7 (preserve what is still valid) can ship independently.
5. **Generic chips are pinned by tests** (`trailieDemoPrompts.test.js`). Phase 2 keeps that array unchanged and adds a parallel function, so this is a non-conflict.

## 7. Context.dev research integration — audit of the add-on brief

Context.dev is **already integrated** (commit `11253ca`, `docs/context-dev-integration.md`). Don't build a second integration. The audit below follows the nine report items in the Context.dev brief.

**7.1 Existing providers and flow [V].** Model → one `read_travel` call → `TOPIC_PROVIDERS` (`trailieTravelData.js:43-54`):
- **Structured:** NPS, RIDB, weather, Google Maps, astronomy, fee-free calendar.
- **Web discovery:** Brave, Tavily, Serper, plus `context_dev` when flagged.
- **Official-page follow:** `directOfficialPageEvidenceProvider.js`.

The same broker serves `webEvidencePolicyService.js`. Evidence returns to the model as structured evidence, so the model still decides.

**7.2 Root causes of lookup failures [V, from the Nov 19 audits].** The default page reader fetches raw HTML, regex-strips it and keeps the **first 8,000 characters**, which are mostly navigation boilerplate. It cannot read PDFs. The reader doesn't *fail*: it returns a page with the fact cut off. Example: Glacier's 21 ft Going-to-the-Sun limit sits beyond character 8,000 on both official pages. Search failures were not measured, because no Brave or Tavily key was present on the audit host.

**7.3 What exists and how it is configured [V].**

| Capability | Flag (all off by default) | Mode today |
|---|---|---|
| Official-page reader (Scrape → main-content Markdown, PDFs, 40k cap, 1-day cache, 7 s timeout) | `TRAILIE_OFFICIAL_PAGE_READER=contextdev` | **Context.dev primary, axios fallback on any error** (`directOfficialPageEvidenceProvider.js:43-60`) |
| Discovery search | `TRAILIE_WEB_SEARCH_PROVIDER=contextdev` | **Static replacement** of Brave/Tavily for listed topics (`contextDevConfig.js:51-55`). No fallback if Context.dev errors or returns nothing [V by reading; confirm with a test] |
| Change monitors → evidence invalidation webhook | `CONTEXT_DEV_WEBHOOK_SECRETS` + `scripts/context-dev-monitors.js` | Signed (HMAC) webhook marks evidence from that URL stale |
| Answers API | — | **Deliberately not used.** A second model writing answers conflicts with Trailie being the only planner. This matches the brief |
| Structured JSON extract | — | Audit cross-check only, never live evidence |

Requires `CONTEXT_DEV_API_KEY` server-side. Never in the frontend [V].

**Production status: unknown from code.** The flags live in Render env. Check the API service's env vars.

**7.4 What works [V, measured Nov 19].**
- **Reader:** on 30 official pages, extractors found more facts on 6, fewer on 0. Context.dev failures 0. Median 312 ms, p90 1.9 s. 113 credits.
- **Search:** 20/20 queries returned an own-park official page, ranked first for 15. **But the median was 3.9 s** against Brave's 5 s budget. 40 credits.

**7.5 What genuinely needs changing.**
1. **Search should be a fallback, not a replacement.** Brave/Tavily first; Context.dev only on a technical failure (error, timeout, rate limit, zero results), within the existing per-provider budget. That is a provider-health rule, not answer logic. Small change in `routeWebSearchProvider` and its callers.
2. **Reader: keep Context.dev *primary*, which differs from the brief's fallback framing.** The current reader rarely errors. It returns truncated boilerplate as a "success", so a failure-triggered fallback would almost never fire and the Glacier/Acadia/Zion facts would still be missed. The measured case supports enabling the existing flag as is.
3. **Search comparison against Brave and Tavily** on the same 20 queries, run where those keys exist (`node scripts/context-dev-audit.js search`). Until then, search stays off.
4. **Untrusted-content handling:** page text goes to deterministic extractors and the model only as evidence data. Keep it that way; no change needed [V by design, `docs/trailie-architecture.md`].

**7.6 Operations justified.**
- Scrape (reader): yes.
- Search: as fallback, once 7.5(3) is measured.
- Monitors: optional. The Free plan allows 10 pages, about 300 credits a month.
- Answers, Crawl/Map, hosted Context.dev MCP: no.

The hosted Context.dev MCP only gives a *development* agent web tools. It does not change the TrailVerse backend or the TrailVerse MCP.

**7.7 Fallback and deadlines.** Reader: per-page Context.dev (7 s) → axios (7 s), so a worst case of about 14 s per page inside the evidence budget. Worth bounding with a shared research deadline, so a double failure can't stall a turn [H — measure p99]. Failed or partial reads must surface as "couldn't verify", not as absence of facts. Architecture rule `policy:27` ("missing data proves neither open nor closed") already covers the model side.

**7.8 Trailie and MCP parity.**
- MCP `plan_trip` → `/api/ai/plan-itinerary` → same runtime and same broker, so **both get Context.dev automatically** when the flags are on [V].
- MCP's non-planning tools (`get_park_details`, `compare_parks`…) call REST park endpoints that don't use the research broker, so they don't benefit. This is the same parity gap as §6.2.

**7.9 Credits.** The account shows about 50k credits (per the owner's screenshot). The doc assumes Free = 1,000 a month, so promotional credits presumably make up the difference. Reader cost is about 1–3 credits per research turn. At current Trailie volume (about 60 turns a month) cost is negligible. Enough credits exist to run 7.5(3) and a production trial without a paid plan.

**Recommended order:**
1. Confirm the Render flags.
2. Enable `TRAILIE_OFFICIAL_PAGE_READER=contextdev` (already measured).
3. Run the search comparison.
4. Convert search to failure-only fallback.
5. Add a shared research deadline.
6. Re-measure with the Phase 3 harness.

No claim of improved reliability is made beyond the Nov 19 measurements.

## 8. What still needs live validation

- Whether `utm_*` / `$referring_domain` survive on custom events in production.
- New event volumes after deploy, compared against `$pageview` on `/plan-ai`.
- Phase 3 quality changes: only via the comparative harness run (costs model spend; needs approval and an API budget).
- No engagement or retention improvement can be claimed from these code changes alone.

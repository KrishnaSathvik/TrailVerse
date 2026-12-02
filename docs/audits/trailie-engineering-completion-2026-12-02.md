# Trailie engineering completion pass (2026-12-02)

**Scope:** finish the reliability, link-guard, travel-legs, research-reader, Phase 4 and parity work using code, fixtures and mocked providers only. No live model calls, no paid evaluations, no deployment, no Render changes. Stage A (the paid legs on/off comparison) was cancelled.

**Evidence standard:** everything below is **code-verified** (deterministic tests with mocked providers). Nothing here measures real-world answer quality, reliability or engagement.

## Commits (master, not pushed)

| Commit | What |
|---|---|
| `ef3cd9de` | Reliability fixes from the legs root-cause pass: place-recovery representation (plus a landform guard), state-qualified names, St./Mt./Ft. abbreviations, direct-first reader at 40k chars, Context.dev PDF routing behind a shared limiter, `pageReads` telemetry, legs flag, eval-harness fixes |
| `fef9cd29` | Unsupported guidance links: removed only when the sentence is a pure pointer (whitelist template); claim, booking and attribution sentences keep the `guidance_link_unsupported` rejection; telemetry |
| `3aff827f` | Phase 4: manual edits keep unaffected travel times and measure only new segments |
| `97c1bc1e` | Planning-time legs opt-in (`TRAILIE_PLANNING_LEGS=on`); off ignores any `legs` argument entirely |
| `6d3553ea` | Research-reader tests: both readers failing, 429 and timeout fallback reasons, telemetry provenance |
| `6237a563` | Web ↔ MCP parity tests: identical model inputs; same link-guard outcomes |
| (this doc) | Context.dev doc brought in line with the implemented reader; this report |

## Phase 4: what changed

**Before:**
- Every manual edit rebuilt travel edges through the minimal normalizer, which dropped `status`, `durationSeconds`, `travelMode` and `source`.
- `add_day` and `remove_day` re-synced **every** day, so all verified times vanished.
- A moved stop kept its old `drivingTimeFromPreviousMin`, and that time was shown for a different route.

**Now:**
- **`applyManualMutation` (pure):**
  - A transfer whose stops are still adjacent in the same order is kept byte-for-byte, along with its verified time.
  - A day whose stop sequence didn't change is returned untouched.
  - A newly adjacent pair gets an `unverified` edge (the same shape the model-first guard writes) and is listed in `pendingEdges`.
  - A stop keeps `drivingTimeFromPreviousMin` only if its predecessor is unchanged.
- **`manualEditRoutes` (async):** measures only `pendingEdges`, using the traveler's transport mode via `transferRouteMode`.
  - It first reuses a verified measurement for the same place pair and mode that is already in the trip.
  - Otherwise it makes one request per distinct pair through the existing Google Maps evidence provider, with a 6 s overall timeout and at most 6 requests.
  - Any of these leaves the segment unverified, with no time shown: no resolved coordinates, a mode that can't be routed (shuttle, ferry), driving prohibited, provider failure, no route, timeout.
- **Controller:** measures before the optimistic-concurrency write, so the saved trip, the response and the map agree. A routing failure still saves the edit.
- **Frontend:** unchanged. It already replaces its state with the server's saved trip.

**Covered by tests:**
- Edits: remove a middle stop, remove an end stop, reorder within a day, cross-day move, add place, add day, remove day, activity-group pairs, input immutability.
- Measurement: measured, reused, deduped, provider failure, no route, timeout, no-car, shuttle-only, walking, unresolved location.
- Controller: persisted measured edge; routing failure; no routing call when no new segment exists.

## Production configuration requirements

| Setting | Required value / note |
|---|---|
| `TRAILIE_PLANNING_LEGS` | Leave unset (or anything but `on`) for the initial rollout. Legs stay off and the model sees the pre-legs tool. Set `on` only after live verification |
| `TRAILIE_OFFICIAL_PAGE_READER` | Unset = direct reader only (HTML at 40k; PDFs unreadable). Set `contextdev` to read PDFs through Context.dev; HTML stays direct-first |
| `CONTEXT_DEV_API_KEY` | Needed only with the reader flag |
| `CONTEXT_DEV_MAX_CONCURRENCY` | Default 1, which matches the current plan. Raise only if the plan allows more |
| Google Maps key (existing) | Phase 4 recomputation uses the existing Maps provider. Without a key, new segments stay "timing not verified" |
| `TRAILIE_WEB_SEARCH_PROVIDER` | Leave unset: Brave for official/conditions, Tavily for discovery, Serper Places for local businesses |

## Not verifiable without live services

- Real answer quality with legs on, and whether the 422 rate changed in production. The Glacier 422 mechanism is fixed in code; the holiday 422 was never reproduced.
- How often models write pointer-only unsupported links, and so how many correction rounds the link guard actually saves. Watch `guidanceLinksRemoved` on `trailie_ai_turns.validation.mutation`.
- Google Routes latency and availability on the manual-edit path, and Context.dev PDF quality and queue behaviour under real traffic.
- Browser and end-to-end behaviour of the edit UI (not run in this pass).

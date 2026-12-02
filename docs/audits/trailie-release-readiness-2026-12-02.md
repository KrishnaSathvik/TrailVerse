# Trailie release readiness, 2026-12-02

## Verdict: BLOCKED (production configuration, not code)

The code is release-ready. Automated suites match the recorded baseline, and the isolated browser checks show no regressions. The release is still blocked by one production configuration check:

**Live `/health/ready` reports the Trailie runtime as disabled in production.** Production has to set `TRAILIE_V2_RUNTIME_ENABLED=true`, or every Trailie chat route and MCP `plan_trip` returns `503 trailie_runtime_disabled` (`server/src/config/trailieRuntime.js`). The same check also shows `TRAILIE_EVIDENCE_REFRESH_HASH_SECRET` absent. Deploying this release does not change either setting. The Render dashboard could not be read: the CLI is not logged in. So someone has to confirm this on Render before go/no-go.

Unblocking takes two steps:
1. Confirm both variables on Render, or add them. See section 5.
2. After deploy, confirm that `/health/ready` reports `evidenceRefresh.status: "healthy"`.

Once the runtime and secret are confirmed, this release is **READY WITH CONDITIONS**. The conditions are the live-only checks in section 4.

## 1. Release commit

- **Branch and commit:** `master` @ `66ada812` (*docs(trailie): release verification runbook…*).
- **Ahead of `origin/master`:** 22 commits. `origin/master` is `2382cd61`. Nothing has been pushed.
- **Working tree:** clean apart from this report, which is committed on top of `66ada812` as the final release commit.
- **Render settings:** the blocking variables were added on Render after this report was written. They take effect with the push-triggered deploy.

## 2. Implemented features (confirmed present on the branch)

| Area | Commits |
|---|---|
| **Analytics:** views, first message, outcome and duration, itinerary detection, save, share, feedback, returning user, source | c42393d0, 6215f02a |
| **Contextual entry:** validated park, park chips from NPS metadata, generic chips, restoration | 5e71debc, cd19435e |
| **Reliability:** place-name resolution, required-place fix, landform guard, state-qualified towns | ef3cd9de |
| **Planning-time legs:** opt-in, off by default | 02e68e99, 97c1bc1e |
| **Link guard:** pointer-only unsupported links are removed; claim, booking and attribution sentences still reject | fef9cd29 |
| **Reader:** direct-first HTML at 40k with truncation flagged; Context.dev for PDFs and as the fallback; shared limiter; telemetry | ef3cd9de, 6d3553ea |
| **Manual edits:** keep unaffected travel times; measure only new pairs; unverified when unmeasured | 3aff827f, 48616c75 |
| **MCP parity:** shared engine; honest request text with no default party size or trip length | cd19435e, 6237a563 |

Context.dev settings match the code (`contextDevConfig.js` and `directOfficialPageEvidenceProvider.js`):
- With `TRAILIE_OFFICIAL_PAGE_READER=contextdev` and a key set, HTML goes direct first and falls back to Context.dev. PDFs go to Context.dev first and fall back to direct.
- Concurrency defaults to 1. The queue wait is 1.5 s.
- No code calls the Answers API.
- Search reroutes only when `TRAILIE_WEB_SEARCH_PROVIDER=contextdev`.

## 3. Automated tests

| Suite | Result | Baseline |
|---|---|---|
| Server (Jest, provider-disabled) | **7,973 passed, 0 real failures**, 22 skipped | 7,973 |
| Frontend unit (Vitest) | **1,778 passed**, 2 skipped | 1,778 |
| TypeScript | clean | clean |
| Lint | 0 errors, 136 warnings | 0 / 136 |
| Production build (`API_URL=https://trailverse.onrender.com`) | **pass, 95/95 pages** | 95 |
| MCP Python | **152 passed** | 152 |
| MCP widget | **3 passed** | 3 |

On the server suite: the full run first showed 7,972 passed and 1 failed. The failure was `trailieEvalHarness.test.js › MCP request bridge`. That test shells out to `python3`, and this machine's `python3` lacks the `mcp` package. With `TRAILIE_EVAL_PYTHON` pointed at `mcp-server/.venv`, the file passes 29/29. It's an eval-tooling environment issue, not product code.

The build's prebuild step regenerated `park-slugs.json` from the live API: one park added (`dsds`) and one name changed (`sara`). That's normal data drift, and Vercel regenerates the file at build time anyway. I restored the committed copy, so the release diff is unchanged.

## 4. Browser checks (isolated)

**Setup:**
- Throwaway `mongod` on :27118 (replica set, scratchpad data directory, database `trailverse-release-e2e`).
- Backend on :5101 with `NODE_ENV=test`, `TRAILIE_TEST_PROVIDER_MODE=deny_live`, fixture NPS data, and every provider key blanked.
- Frontend `next dev` on :3100, with `/api` rewrites pinned to :5101 (`NEXT_ACCEPTANCE_BACKEND_ORIGIN`).
- Playwright pinned to :3100 with `webServer` disabled.
- Port 3000, the dev database and the user's other apps were not touched.

| # | Check | Result |
|---|---|---|
| 1 | General welcome | ✅ Generic heading, 4 generic chips, "Add trip details" |
| 2 | Valid park entry (`?park=yell&name=Yellowstone`) | ✅ "Planning Yellowstone"; 4 Yellowstone chips; composer prefilled; nothing sent |
| 3 | Invalid code (`?park=zzzz&name=Evil`) | ✅ Generic heading and chips; "Evil" never shown |
| 4 | Chip fills composer | ✅ Fills the input; 0 POSTs |
| 5 | Guided trip details | ✅ 4-step dialog, park preselected |
| 6 | Conversation create and restore | ✅ One POST per send. A provider failure shows "Trailie could not finish this response. Your saved trip was not changed." and invents nothing. A saved trip restores its conversation on reload. **Not shown:** restoring a *successful* model turn (needs a live model) |
| 7 | Existing itinerary | ✅ Workspace shows days, blocks, stays and verified "25 min / 10 min / 5 min drive" labels |
| 8 | Add, remove and reorder stops | ✅ Remove: 200, about 1.7 s. ✅ Add place with no Places provider: honest "Could not find that place", trip unchanged. ⚠️ **Reorder within a day isn't in the web UI** (`onDragEnd` is a no-op; the menu has only "Move to Day N" and "Remove"). The server path is unit-tested. **Not shown:** a *successful* add place (needs live Places) |
| 9 | Cross-day move | ✅ 200; both days reconcile; the database matches the UI |
| 10 | Travel times and unverified state | ✅ Removing a middle stop leaves the new pair `unverified` with `durationSeconds: null`. The old figure is dropped and no time is shown. Add and remove day leave other days byte-identical |
| 11 | Saved-trip access | ✅ My Trips lists the trip; Open, Continue and the workspace all load |
| 12 | Mobile (390 px) | ✅ No horizontal overflow on Trailie or the workspace; composer and 4 chips in view; edit menu inside the viewport; move works |
| 13 | No duplicate conversation or auto-submit | ✅ Entry and chips send nothing; one POST per send |

Existing Playwright specs (desktop Chromium and Pixel 5 Chromium): **54 passed, 14 failed. None of the failures are release regressions.**
- **`my-trips` (4):** the spec pins its auth cookie to `http://127.0.0.1:3000`. On the dedicated :3100 server the cookie isn't sent, so the proxy redirects to login. My Trips works with a real cookie (row 11). This is a test-portability bug.
- **`auth` (6) and `parks` tab and JSON-LD (4):**
  - Failure types: strict-mode multi-matches, the fixture park having no "Camping" tab, and the JSON-LD type.
  - These pages last changed on `origin/master` between Oct 18 and Nov 19, after the specs were last edited (Oct 17). They are already in production.
  - None of the 22 release commits touch them, so these are stale specs that predate the release.

**Live-only:**
- A successful model turn and itinerary.
- Conversation restore after a successful turn.
- Measured times for new pairs.
- A successful add place.
- MCP `plan_trip`.
- Context.dev PDF reads.

Mocks don't prove any of these. They belong to the post-deploy smoke checks.

**Test-isolation gap found:**
- The `deny_live` E2E bootstrap does not block Google Maps: `googleMapsTransport.js` never reports to the provider tripwire.
- In the first browser run, with the local `.env` keys loaded, one manual-edit removal made **one real Distance Matrix call**. The result went only to the isolated database.
- All later runs used blanked keys.
- This is not a production defect. Track it as a test-harness follow-up.

## 5. Production configuration

**Render** (`trailverse` backend). Not readable here: `render whoami` returns unauthorized. Confirm on the dashboard, and never paste values.

| Variable | Required state | Status |
|---|---|---|
| `TRAILIE_V2_RUNTIME_ENABLED` | `true` | ❌ **Live readiness says not enabled.** Blocker |
| `TRAILIE_EVIDENCE_REFRESH_HASH_SECRET` | present; a **new** random value generated for production, never the local or previously exposed one | ❌ **Live readiness says absent.** Required once the runtime is on |
| `TRAILIE_OFFICIAL_PAGE_READER` | `contextdev` | confirm or add |
| `CONTEXT_DEV_API_KEY` | present; do not overwrite a working key | confirm or add |
| `CONTEXT_DEV_MAX_CONCURRENCY` | `1` | confirm or add |
| `TRAILIE_WEB_SEARCH_PROVIDER` | **unset** | confirm |
| `TRAILIE_PLANNING_LEGS` | unset or `off` | confirm |
| `OPENAI_API_KEY`, `NPS_API_KEY`, `BRAVE_SEARCH_API_KEY`, `TAVILY_API_KEY`, `SERPER_API_KEY`, `GMAPS_SERVER_KEY`, `MONGODB_URI`, `JWT_SECRET`, `MCP_BYPASS_KEY` | present | confirm. `/health/product` is healthy (475 parks), so the NPS key and MongoDB are working |

`RIDB_API_KEY` is optional; without it, permit evidence is empty.

**Vercel** (`trail-verse`; read through the CLI, names only):
- `API_URL` is **not set**. `NEXT_PUBLIC_API_URL` is set for Production.
- The server-side resolver `src/lib/apiBase.js` uses `API_URL`, then an absolute `NEXT_PUBLIC_API_URL`, then the hard-coded production fallback `https://trailverse.onrender.com/api`. The sitemap uses the same resolver. Either path reaches production.
- The live `/plan-ai` JavaScript contains `trailverse.onrender.com/api` and no `localhost` or `127.0.0.1`.
- **Optional hardening:** set `API_URL=https://trailverse.onrender.com` for Production, so server rendering doesn't depend on the fallback.

**MCP** (`trailverse-mcp`): `/health` is OK. It points at `https://trailverse.onrender.com`. Its runtime code **did change** (`plan_trip` no longer defaults party size or trip length), so it needs a redeploy. Its `render.yaml` has `autoDeploy: true`. The payload change only omits fields, so either backend version accepts it.

## 6. Security and operations

- **No secrets in the 22 commits:** a pattern scan of the diff found no keys, tokens or credentialed URIs, and no env files changed.
- **Analytics payloads** carry lengths, outcomes, durations, booleans and park codes, never message text.
- **The previously exposed evidence secret** is not configured in production, so production has nothing to rotate. Generate a fresh value for Render; don't reuse the local one. Rotate the local `server/.env` value too if that copy was the exposed one.
- **The Context.dev key** is read only in `server/src/services/contextDev/contextDevClient.js`. No frontend env has it.
- **Page content** stays untrusted evidence. Unsupported links are removed or rejected (the guard is unchanged and tested).
- **Timeouts:**
  - Page read: 7 s.
  - Context.dev: 7 s, plus a 1.5 s queue.
  - Manual-edit routing: 6 s.
- **Provider failures** leave segments unverified instead of estimated. Browser rows 6, 8 and 10 confirm this.
- **No production database writes.** All browser work used the isolated database. The only production calls were read-only GETs: health, the providers list, the public JavaScript, and the park list during the build.

## 7. MCP parity

- The web and MCP planners share `executePlanItineraryRequest`. Parity tests for model inputs and the link guard pass (6237a563).
- MCP adds no planning logic of its own.
- Same-request behaviour on the live MCP is a post-deploy smoke item.

## 8. Remaining risks

- **Trailie may be returning 503 in production right now.** This follows from the readiness check.
- **Push deploys in parallel.** Vercel deploys `master` through git, and the backend and MCP likely auto-deploy too. The order "backend first, then frontend" needs deliberate sequencing; see section 10.
- **Context.dev:** with one concurrent slot, PDF reads can queue past 1.5 s or get a 429. Both fall back to the direct reader, which cannot read PDFs, so that page yields nothing. Watch the fallback reasons in telemetry.
- **Fixed analytics baseline:** `trailie_viewed` is not `trailie_chat_started`. Start a new baseline.
- **Test-harness follow-ups:**
  - Maps is not covered by `deny_live`.
  - Three stale spec groups.
  - `my-trips` pins its port.
  - The eval-harness test needs `TRAILIE_EVAL_PYTHON`.
- **UX gaps (pre-existing, not regressions):**
  - No reorder within a day in the web UI.
  - The stop menu button has no accessible name.

## 9. Blockers

1. `TRAILIE_V2_RUNTIME_ENABLED=true` and a fresh `TRAILIE_EVIDENCE_REFRESH_HASH_SECRET` must be confirmed or set on Render. Until then, any deploy, this one included, leaves Trailie unavailable in production.

There are no code blockers.

## 10. Deployment and rollback

### Deployment (only after explicit approval)

**A. Render env first.** In the dashboard, set the variables from section 5. These apply on the next deploy or restart.

**B. Sequencing choice.** Pick one:
- **Simple:** push `master`. Render (backend and MCP) and Vercel deploy in parallel. The frontend changes are additive, so a short mixed-version window is tolerable.
- **Strict:** pause Vercel production builds first (Project → Settings → Git → Ignored Build Step). Push, wait for the backend, then redeploy the frontend.

**C. Backend checks:**
- `GET /health/ready` → `status: ready`, `evidenceRefresh.status: healthy`.
- `GET /health/product` → healthy.

**D. Frontend checks:**
- The deployment shows commit `66ada812`.
- The public JavaScript contains no `localhost`.
- `/sitemap.xml` includes blog URLs.

**E. MCP check:** `GET https://mcp.nationalparksexplorerusa.com/health` returns OK after its auto-deploy.

**F. Smoke checks (approved, minimal):**
- One guest turn.
- One itinerary.
- One edit on a disposable trip.
- One MCP `plan_trip`.
- One HTML page read and one PDF read (look at `providerOutcomes[].pageReads`).
- Analytics events arriving in PostHog.

### Monitoring

- Response outcomes.
- 422 and `mutation_rejected` (`trailie_ai_turns.validation.mutation`).
- `guidanceLinksRemoved`.
- Unverified-route rate.
- Manual-edit latency.
- Context.dev `rate_limited`, `queue_timeout` and `timeout` fallback reasons.
- Brave and Tavily errors.
- Save events.
- Source attribution and returning users.

### Rollback

**Previous production:** `origin/master` `2382cd61`. The Vercel production deployment `trail-verse-aea07cqf9…` is from Nov 19. Backend uptime (about 13.5 days) is consistent with that. No database migrations are involved.

**Procedures:**
- **Backend:** Render → `trailverse` → Deploys → roll back to the previous deploy.
- **MCP:** same steps on `trailverse-mcp`.
- **Frontend:** `vercel rollback`, or promote `trail-verse-aea07cqf9…`.

**Environment variables don't roll back with code.**
- **Disable Context.dev reading:** delete `TRAILIE_OFFICIAL_PAGE_READER`; the direct reader is used. Then restart.
- **Disable legs:** leave `TRAILIE_PLANNING_LEGS` unset, or set it to `off`.
- **Revert the link guard or manual-edit timing:** revert `fef9cd29` or `3aff827f`. Neither has a flag.

**A rollback has failed if:**
- `/health/ready` isn't `ready`.
- The Vercel deployment commit isn't `2382cd61`.
- A guest turn returns `trailie_runtime_disabled`.
- MCP `/health` is not OK.

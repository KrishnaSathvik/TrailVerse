# Trailie release verification runbook (2026-12-02)

**Covers:** master through the release-prep commits. Nothing in it is pushed or deployed. Use this runbook before a controlled deployment.

**Status key:**
- **auto-offline:** deterministic, with no model calls and no paid providers.
- **auto-mocked:** browser test with mocked API responses.
- **manual-local:** local stack, with no model calls.
- **live:** needs real model or provider calls. Run once, with approval, at release time.

## 0. Local preconditions (the browser runs were blocked on 2026-12-02)

- **Port 3000 is in use** by another project's dev server (`~/gta-app`). Playwright's `webServer` uses `reuseExistingServer`, so it would test that app. Stop it first, or run with `PLAYWRIGHT_SKIP_WEB_SERVER=1 PLAYWRIGHT_BASE_URL=http://localhost:<port>` against this repo's `npm run dev -- --port <port>`.
- **Local MongoDB (replica set `rs0`, db `trailverse-dev`) is not running.** The E2E backend (`server/tests/e2eBootstrap.js`, `TRAILIE_TEST_PROVIDER_MODE=deny_live`) uses the real local database with fixture NPS data and no AI calls.
- **Command:** `cd next-frontend && npx playwright test --project=chromium --project="Mobile Chrome"`

## 1. Existing browser specs (run first)

| Spec | What it proves | Kind |
|---|---|---|
| `anonymous-session-isolation` | Guest bearer per browser context; the first AI request carries it | auto-mocked |
| `attempt-stream-reset` | Chat stream reset: stale provisional prose never survives; the final content wins | auto-mocked (fixture stream) |
| `my-trips` (1440 px and 390 px) | My Trips layout on desktop and mobile | auto-mocked |
| `parks`, `navigation`, `auth`, `batch2` | Park pages, static routes, auth pages, 404 | auto-offline |

## 2. Focused release checks

| Area | Check | Kind |
|---|---|---|
| **Park-specific entry** | `/plan-ai?park=yell&name=Yellowstone`: header reads "Planning Yellowstone National Park" (from the park list, never the `name` parameter); park-aware chips appear only in the welcome state; a chip fills the composer and does not send | manual-local |
| | Invalid code `?park=zzzz&name=Evil`: generic header and chips; the raw name is never shown | manual-local |
| **General entry** | `/plan-ai` with no parameters: generic chips; "Add trip details" works | manual-local |
| **Chat** | Send, cancel mid-stream, new chat, guest limit message | auto-mocked (attempt-stream-reset) + **live** (one guest turn) |
| **Itinerary generation** | One short trip request renders days, the map and travel labels; a 422 shows the plain-language message | **live** (1–2 turns) |
| **Manual edits (Phase 4)** | On a saved trip with verified drive times: remove the last stop (the other times stay); remove a middle stop (the new pair shows "timing not verified" locally without a Maps key, or a measured time with one); reorder; move a stop to another day; add or remove a day (other days unchanged); drive labels read "25 min drive", never decimals | manual-local; a measured time needs the Google Maps key (one cheap Routes call per new pair) |
| **Save behaviour** | The first save creates the trip; the server confirms `persisted && tripId`; reload shows the same trip; editing in two tabs gives a 409 and a reload toast | manual-local (auth plus a local db user; see the browser-acceptance notes for a throwaway signup) |
| **Mobile layout** | Mobile Chrome and Mobile Safari projects; manual pass at 390 px over plan-ai, the trip workspace (edit menu, move-to-day) and the shared trip | auto-mocked + manual-local |
| **MCP** | `plan_trip` on the deployed MCP: one itinerary with the same day shape as the web | **live**, after deploy |

## 3. Deployment checklist

1. **Approval:** get explicit approval to push master (now well ahead of origin).
2. **Backend (Render) env, read-only check before deploy:**
   - Leave `TRAILIE_PLANNING_LEGS` unset. Legs stay off.
   - Leave `TRAILIE_WEB_SEARCH_PROVIDER` unset.
   - `TRAILIE_OFFICIAL_PAGE_READER`: unset means the direct reader only. `contextdev` adds PDF reading and needs `CONTEXT_DEV_API_KEY`; keep `CONTEXT_DEV_MAX_CONCURRENCY` unset or `1`.
   - Present: `OPENAI_API_KEY`, `NPS_API_KEY`, `BRAVE_SEARCH_API_KEY`, `TAVILY_API_KEY`, `SERPER_API_KEY`, the Google Maps key, MongoDB URI, JWT secret.
3. **Frontend (Vercel) env:**
   - Server-side `API_URL` (or an absolute `NEXT_PUBLIC_API_URL`) must reach the production API. The build fails closed if blog data can't be fetched, and the sitemap now uses the same resolver.
   - Confirm a relative `/api` public URL is backed by `API_URL` for server rendering.
4. **Deploy order:** backend first (the new response fields are additive), then frontend, then MCP (unchanged; no redeploy needed unless its image is rebuilt).
5. **Post-deploy live checks (approved, small):** one guest chat turn, one itinerary, one manual edit on a test trip, one MCP `plan_trip`.
6. **Watch:**
   - `trailie_ai_turns.validation.mutation`: 422 rate, `guidanceLinksRemoved`, correction issue codes.
   - Manual-edit latency.
   - Google Routes errors in server logs.
7. **Rollback:**
   - Revert the deploy; no data migrations are involved.
   - Legs need no rollback: they're off by default.
   - The link guard and Phase 4 are code paths without flags. Rolling them back means reverting `fef9cd29` or `3aff827f`.

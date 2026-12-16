# Trailie observability, deadlines and spend limits

One shared Trailie brain serves the website (`/api/ai/chat*`) and ChatGPT (`/api/ai/plan-itinerary` via the MCP server). Everything here lives in that shared handler (`server/src/routes/modelFirstTrailie.js`) or below it, so both interfaces get it.

## Records

- **Backend, one per turn:** log line `[Trailie turn] {...}`, PostHog event `trailie_turn_completed` when `POSTHOG_PROJECT_TOKEN` is set. Fields: correlationId, responseId, source (`web`/`mcp`), audience, route, outcome, httpStatus, code, planningMode, durationMs, lastStage, deadlineMs, cancelled, timedOut, modelCalls, corrections, validationIssues, tokens, costRecordedUsd, costChargedUsd, costBasis, timings.
- **MCP, one per tool call:** log line `mcp_tool_completed {...}`, PostHog event `mcp_tool_completed`. Fields: correlation_id, service, version, tool, client, outcome, is_error, error_code, duration_ms, cancelled.
- Join the two by correlation id; count planner turns from the backend record only.
- Outcome classes: success, no_results, clarification_required, validation_failure, unsupported_request, upstream_dependency_failure, model_failure, timeout, cancellation, rate_limited, internal_error (backend also: conflict). An `isError` MCP result is never a success.
- No prompts, traveler text, itineraries, user or guest ids, IPs, tokens or raw provider errors are recorded. Logs are the source of truth; PostHog is best effort and never fails a request.

## Health and service trust

- `GET /api/health` (backend) and `GET /health` (MCP) include `deployment` with service, commit (`RENDER_GIT_COMMIT`), branch, build time and process start; unknown values read `unknown`.
- `GET /health/backend-trust` (MCP) reports `backendKey: configured|missing` and `verification: verified_match|verified_mismatch|not_verified`. The backend compares the key in `GET /api/mcp/trust`; no key, length or fingerprint is ever returned.

## Prompt caching

The shared planner sends its static instructions (about 5.7k tokens) as an explicitly cached developer message (`prompt_cache_breakpoint`, 30-minute TTL), followed by the per-turn date, saved context and round guidance in the same order as before. Before this, gpt-6.1-sol billed every input token as a cache write and never read one. `TRAILIE_PROMPT_CACHE=off` restores the old request shape.

## Deadline and cancellation

- Client disconnect and the optional deadline abort one signal that reaches the model calls; the turn settles its budget and records `cancelled` or `timedOut`.
- `TRAILIE_REQUEST_DEADLINE_MS` (backend, unset = no deadline) applies to every Trailie route.
- `MCP_PLAN_TRIP_BUDGET_MS` (MCP, unset = none) sends `X-TrailVerse-Request-Budget-Ms`, honored only for a valid MCP key and clamped to 5–600 s, so the backend stops before the MCP's own `PLAN_TRIP_TIMEOUT` gives up.

## Generation budget

Off unless `TRAILIE_GENERATION_BUDGET_ENABLED=true`. When on, every paid model call in a turn (correction rounds and the memory check included) is admitted and guarded at the shared model client:

1. Concurrency lease per source (`trailie_generation_leases`).
2. Turn counter per source per window (`trailie_generation_budget`, `win:` documents).
3. Daily money: the turn's worst case is held against the global cap, then the source cap, each with one conditional update, so instances can't overshoot together.
4. A reservation document (`trailie_generation_reservations`).
5. Before each call: call limit and per-turn cost ceiling.
6. Settlement exactly once: the recorded cost is charged and the rest released; a crashed instance's reservation is swept later and charged its full hold.

Sources: `mcp`, `web_guest`, `web_user`, `internal`. Existing guest allowances and signed-in limits are unchanged; the budget sits on top of them.

| Variable | Unset | Production value (Dec 2026) |
| --- | --- | --- |
| `TRAILIE_GENERATION_BUDGET_ENABLED` | off | `true` |
| `TRAILIE_GENERATION_BUDGET_FAIL_MODE` | `closed` | `closed` |
| `TRAILIE_DAILY_BUDGET_USD` | no cap | `25` |
| `TRAILIE_DAILY_BUDGET_USD_MCP` | no cap | `5` |
| `TRAILIE_DAILY_BUDGET_USD_WEB_GUEST` | no cap | `10` |
| `TRAILIE_DAILY_BUDGET_USD_WEB_USER` | no cap | unset (signed-in users keep no daily cap) |
| `TRAILIE_MAX_CONCURRENT_MCP` / `_WEB_GUEST` | no limit | `3` / `4` |
| `TRAILIE_MAX_TURNS_PER_WINDOW_MCP` / `_WEB_GUEST` | no limit | `20` / `40` |
| `TRAILIE_TURN_WINDOW_SECONDS` | 600 | unset |
| `TRAILIE_MAX_MODEL_CALLS_PER_TURN` | 4 | unset |
| `TRAILIE_MAX_TURN_COST_USD` | no ceiling | `1` |
| `TRAILIE_ESTIMATED_INPUT_TOKENS_PER_CALL` | 40000 | unset |
| `TRAILIE_BUDGET_RESERVATION_TTL_MS` | 900000 | unset |
| `TRAILIE_REQUEST_DEADLINE_MS` | none | unset |
| `MCP_PLAN_TRIP_BUDGET_MS` (MCP) | none | `170000` |
| `POSTHOG_PROJECT_TOKEN` (both) | log only | project token |
| `TRAILIE_PROMPT_CACHE` | on | unset |

To turn any limit off, delete its variable and save; no code change is needed.

## Deploying this change

The two new collections add indexes, and production startup refuses to boot with missing indexes (`docs/application-index-provisioning.md`). Run `npm run indexes:apply` against production with this code before the new server starts (for example as a one-time Render pre-deploy command), then remove the pre-deploy command.

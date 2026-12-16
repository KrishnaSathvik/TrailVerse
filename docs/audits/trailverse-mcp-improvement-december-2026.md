# TrailVerse ChatGPT plugin and Trailie improvement — final audit and implementation report

**Period:** 15–16 December 2026  
**Scope:** the TrailVerse ChatGPT plugin (MCP server) and the shared Trailie planner it uses with the website.  
**Prepared by:** Claude (coding agent), for the repository owner.

> **Verification status.** Everything marked *verified* below was checked by the agent against primary sources: CI runs, local test runs, Render deploy pages and logs, `/health` responses, PostHog queries and live website or ChatGPT requests. The owner has not independently re-run these tests or re-checked the deployments.

## 1. Summary

The audit found that the plugin's high error rates came from code that had already been replaced, that failures were hard to explain because errors and telemetry were lost, and that several planner gaps affected ChatGPT users. It also found dependency vulnerabilities, including a critical MongoDB driver advisory.

All high-priority findings are fixed, deployed and verified in production. One improvement is deferred (request cancellation). A few items are owner actions or monitoring (see §11).

- **Planner reliability:** 13 of 13 paid end-to-end test turns succeeded across ChatGPT and the website, the last one on the final deployed version.
- **Speed:** detailed plans take 15–81 s, which the owner accepted.
- **Security:** the critical MongoDB driver advisory and every production-tree advisory are fixed. One dev-only advisory in Jest is covered by a narrow, 90-day exception.
- **Testing spend:** about $1.10 of the approved $10.

## 2. Sources

- **OpenAI plugin analytics export, 16 Sep – 14 Dec 2026:** 194 installs, 141 connected, 15 first uses. `plan_trip` showed 76.74% errors (33 of 43 calls) and `search_parks` 26.67% (12 of 45).
- **Code:** repository history from `6d3a811` (11 Dec) onward.
- **Production:** Render deploy pages and application logs for `trailverse-api` (`srv-d3il0cpr0fns73cvjq0g`) and `trailverse-mcp` (`srv-d7kql4navr4c73e3gth0`), the services' `/health` endpoints, and Vercel deployments for `trail-verse`.
- **Analytics:** PostHog project 671264.

## 3. Original findings and outcome

| # | Finding | Fix | Status | How it was verified |
|---|---|---|---|---|
| F1 | The old fast planner only had stops for Acadia and Shenandoah, so other parks failed (`NO_SUITABLE_STOPS`). This was the main cause of the Sep–Oct `plan_trip` errors. | The model-first planner was already merged on 17 Oct. It now grounds places for any park (PR 67, 69). | Fixed | Live plans succeeded for Yellowstone, Zion, Arches, Glacier, Rocky Mountain and a 3-park Utah trip. |
| F2 | Planning latency (P95 127 s in OpenAI analytics) | Prompt caching, memory checks overlapped with other work, two model calls per plan. No aggressive optimisation, at the owner's direction. | Accepted | Detailed plans take 44–81 s, revisions 16–30 s, follow-ups 9–15 s (Render turn logs). The owner accepted 30–60 s. |
| F3 | Backend error codes were dropped by the MCP client (`raise_for_status` came before JSON parsing). | The MCP client keeps the backend's error code and message (PR 65). | Fixed | Tests, plus live 422 handling. |
| F4 | Recent `plan_trip` failures had no explanation. | The causes were place resolution and memory-authority rejections (from Render logs on 11 Dec). Both were fixed in grounding and mutation handling (PR 67, 69). | Fixed | 0 failures in 12 paid test turns. |
| F5 | `search_parks` rejected full state names such as "Utah". | `normalize_state`, fixed in October (`e822c1e`). | Fixed | Search by `UT` and by "Utah" both work. |
| F6 | MCP telemetry counted `isError` results as successes, and its events did not reach PostHog. | Outcome mapping fixed (PR 65). The MCP service reads its PostHog key (PR 66). `/health` reports telemetry status (PR 72). | Fixed | PostHog project 671264 has `mcp_tool_completed` events from `trailverse-mcp` since 16 Dec 06:26 UTC, with `outcome`, `duration_ms` and `correlation_id`. |
| F7 | Few installers activated the plugin: 29 unique users and 15 first uses against 194 installs. | Tool descriptions now say dates are optional and support "near a city" search. Added a `parks_near` prompt. OpenAI's continuous review re-scanned the tools with 0 findings. | Monitoring | There is no new activation data yet. |
| F8 | Planning without dates was not supported, and drive times for undated trips could reflect seasonal road closures. | Undated planning (PR 67). Drive-time basis is recorded per leg: dates, travel month, or today's roads with a seasonal-detour flag. The website and ChatGPT state the assumption (PR 72). | Fixed | A live undated Yellowstone leg showed no misleading time. July routing used July. The website shows "Drive times were measured on today's roads…". |
| F9 | No proximity search; the planner fell back to filtering by state. | Straight-line distance search from a US city (PR 67, 69). | Fixed | "Near Denver" ranks Rocky Mountain first (57 mi). "Near Salt Lake City" and "within 200 miles of Las Vegas" also work. |
| F10 | MCP sessions did not survive a restart, so revisions failed. | HMAC guest ID plus session read-back (PR 67). | Fixed | Revisions succeeded after deploys, including on the final version. |
| F11 | The deployed version was unknown. | Both services report their commit in `/health`. | Fixed | Both `/health` endpoints show the deployed commit. |
| F12 | Bypass-key mismatch between the MCP server and backend could not be checked. | `/api/mcp` key-match check, which returns no secret. | Fixed | Verified match. |
| F13 | A cancelled ChatGPT or website request keeps running and is billed. | None. Client disconnects do not reach the app through Render's front end; a fix would need an explicit cancel call. | Deferred | Documented as a future improvement (§11). |
| F14 | Search missed nicknames and misspellings. | Nicknames and typo matching (PR 67). | Fixed | "the Smokies" returns Great Smoky Mountains and "Yelowstone" returns Yellowstone. |
| F15 | Alerts were stale or dropped. | Alert dates and caveats shown; open-ended closures carry no stale caveat (PR 67, 68). | Fixed | Biscuit Basin is reported as closed until further notice. Glacier's 15 Dec road closure is shown. |
| F16 | Park comparisons were generic. | Specific strengths, and fees compared like-for-like (PR 67, 68). | Fixed | Zion/Bryce/Arches comparison. |

Further items raised during the work:

| Item | Fix | Status |
|---|---|---|
| ChatGPT presented invented clock times and prices as Trailie's | `plan_trip` results carry a "Not in this plan" section, and host instructions ask ChatGPT to label its own estimates (PR 72). | Fixed and verified. ChatGPT labelled its cost estimate as its own. It sometimes still adds a restaurant name or dates it looked up itself; the owner accepts this when it is accurate, sourced and clearly distinguished. |
| Browser (e2e) CI timed out at 30 min on every master run | Rate-limit settings for the e2e backend only, a SiteSettings singleton race fix, and outdated specs updated (PR 70). | Fixed. 170 of 170 pass in about 8 min. |
| Critical MongoDB driver advisories (GHSA-qmhq-mh7j-xr7c, GHSA-c5cf-gf4q-92vj) | Mongoose 9.13.6 and driver 7.9.1 (PR 73). No smaller fix exists, because Mongoose 8 pins driver 6.x and every 6.x release is affected. | Fixed and verified. |
| Other dependency advisories | Next, multer, nodemailer, dompurify and others (PR 71). swagger-jsdoc's glob is overridden (PR 73). css-what is overridden to 8.1 (PR 75). | Fixed. Every production tree is clean. |
| Expired CI security exception (16 Oct record, expired 30 Oct) | Replaced by one narrow exception (PR 75). | See §8. |
| `/health/database` was public and exposed the cluster host and collection statistics | Unauthenticated callers get only up/down state. Admins keep the detailed view (PR 74). | Fixed and verified in production. |
| Rate limiter warned `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` | Express trusts exactly Render's two proxy hops, which were measured in production (PR 76). Rate-limit values are unchanged. | See §5. |

## 4. Changes by pull request

| PR | Merged as | Summary |
|---|---|---|
| 65 | `65b80e4` | Observability: turn logs, error propagation, version info. It also added generation-budget code, which is disabled; the owner removed its environment variables. |
| 66 | `3210781` | The MCP service uses its PostHog key. |
| 67 | `ee9dad4` | Grounding, MCP session restore, undated planning, nicknames, proximity, alert dates, compare strengths. |
| 68 | `542f12d` | Open-ended closures carry no stale caveat; fees compared like-for-like. |
| 69 | `1a0a91b` | MCP tool descriptions, `parks_near` prompt, West Thumb duplicate merge, CI fixes. |
| 70 | `16d7570` | Browser CI: 170 of 170 pass. |
| 71 | `15d5e31` | Dependency security patches. |
| 72 | `2d2c25d` | Honest drive times for undated trips; "Not in this plan" section; telemetry health. |
| 73 | `3c5b433` | Mongoose 9 / MongoDB driver 7.9; swagger-jsdoc glob override. |
| 74 | `78c3ffc` | `/health` and `/health/database` hide database internals; temporary proxy-chain survey. |
| 75 | `1bc2308` | css-what 8.1; dev-only Jest/glob exception replaces the expired one. |
| 76 | `4213249` | Trusted proxy set to Render's two hops; survey removed. |

## 5. Rate limiter and trusted proxy

- **Problem:** Express's `trust proxy` was off, so `req.ip` was the load balancer's private address. Anonymous visitors therefore shared rate-limit buckets, and express-rate-limit warned on every start.
- **Measurement:** PR 74 logged the shape of the forwarding chain, without addresses, for 10 production requests. All 10 had two public `X-Forwarded-For` entries (the visitor first, matching `CF-Connecting-IP`, then Cloudflare's edge) over a private socket address.
- **Fix:** PR 76 trusts exactly 2 hops in production and none elsewhere. `req.ip` is now the visitor, and a client-supplied `X-Forwarded-For` entry is never trusted. Tests cover a spoofed entry and separate buckets per visitor.

## 6. Deployments

| Service | Final version | How it was verified |
|---|---|---|
| Backend API (Render, manual deploy) | `4213249` (PR 76), deployed 16 Dec 16:31 UTC, process started 16:32:35 UTC | `/health` `deployment.commit` and the Render deploy page |
| MCP server (Render) | `2d2c25d`. No MCP code changed after PR 72. | `/health` |
| Website (Vercel, auto-deploys from master) | follows master | Vercel deployment list |

Earlier backend versions in order: `65b80e4` → `3210781` → `ee9dad4` → `1a0a91b` → `2d2c25d` → `3c5b433` → `78c3ffc` → `4213249`. Render keeps every earlier deploy available for one-click rollback.

## 7. Test results

**Automated tests**

- **Server (Jest with coverage, CI's command):** 583 suites and 8,164 tests passed, 0 failed (52 skipped), on the Mongoose 9 branch and again after the css-what change. Later PRs added new suites for health exposure (6 tests) and trusted proxy (4 tests).
- **MCP server (pytest):** 329 passed (after PR 72).
- **Browser e2e (Playwright):** 170 of 170.
- **CI:** every check passed on the final heads of PR 75 and PR 76, including `security`, `ssr-audit`, `test-server`, `test-e2e` and `test-integration`. PRs 70–74 passed everything except `security`, which PR 75 fixed (see §8). PR 75's first `ssr-audit` run failed because its Vercel preview build ran while the backend was restarting (build log: `Park directory upstream failed: 502`); a rebuilt preview and an updated branch passed.
- **New tests in this round:** health exposure (6 tests; 5 fail on the old code) and trusted proxy (4 tests, including a spoofed `X-Forwarded-For` entry and separate rate-limit buckets). The security-exception tooling has 62 offline tests.

**Paid end-to-end turns (Render turn logs)**

| Date (UTC) | Surface | Request | Result |
|---|---|---|---|
| 16 Dec 07:34 | ChatGPT MCP | Yellowstone, undated | 50.4 s, $0.071 |
| 16 Dec 07:35 | MCP | Zion, dated | 49.3 s, $0.043 |
| 16 Dec 07:36 | MCP | Yellowstone, July | 51.4 s, $0.040 |
| 16 Dec 07:37 | MCP | Zion + Bryce + Capitol Reef, 4 days | 81.1 s, $0.063 |
| 16 Dec 07:37 | MCP | Revision | 15.8 s, $0.016 |
| 16 Dec 07:39 | ChatGPT | Yellowstone, undated | 55.0 s, $0.040 |
| 16 Dec 07:42 | Website | Yellowstone, undated | 44.4 s, $0.035 |
| 16 Dec 07:43 | Website | Follow-up (Biscuit Basin) | 8.9 s, $0.022 |
| 16 Dec 07:44 | Website | Revision | 30.2 s, $0.038 |
| 16 Dec 15:18 | MCP | Glacier, undated (after Mongoose 9) | 53.9 s, $0.071 |
| 16 Dec 15:19 | MCP | Revision (after Mongoose 9) | 20.6 s, $0.036 |
| 16 Dec 15:19 | Website | Follow-up on saved trip (after Mongoose 9) | 15.0 s, $0.028 |
| 16 Dec 16:36 | MCP | Arches, 2 days, April (final version `4213249`) | 48.1 s, $0.066 |

All 13 succeeded. Free tools also checked: `search_parks` (state, nickname, near-city), `get_park_details` (alerts, fees), `compare_parks` and `find_events`.

## 8. Security status

- **Fixed:**
  - MongoDB driver advisories, critical and high (PR 73).
  - Next.js and server package advisories (PR 71).
  - swagger-jsdoc glob (PR 73).
  - cheerio's css-what, GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942 and GHSA-9j36-46c5-8qff (PR 75). css-what 8.1 is ESM-only: Node 24 loads it in production, and Jest transpiles it for tests.
- **Public health endpoint:** fixed (PR 74).
- **Remaining exception:** GHSA-c6wh-w8c3-cv3g in glob 7.2.3 inside Jest 29. It is in the dev tree only.
  - Every Jest release still depends on an affected glob, and forcing a fixed glob into Jest breaks it.
  - The advisory affects only Jest's own test and coverage file discovery in CI and local development, and the CI paths contain no braces.
  - Exception `trailverse-dev-jest-glob-2026-12-16` covers the server dev tree only. Review date: 16 Feb 2027. Expiry: 16 Mar 2027.
  - It is bound to exact lockfile and findings hashes. Evidence: `docs/releases/remaining-ci-dependency-paths-2026-12-16.json`.
  - The expired 2026-10-16 exception is removed.

## 9. Data preservation

- No collections, indexes or records were dropped or migrated. The one-time `indexes:apply` on 15 Dec only created the indexes for the two new models.
- **Database counts:** before and after the Mongoose 9 deploy, production `/health/database` showed the same counts: 44 collections, 9,330 objects, 292 trip plans and 101 users.
- **Existing records:** saved trips still load and update. A website follow-up on a saved Yellowstone trip worked after the upgrade.
- Guest session IDs are random and do not depend on IP addresses, so the trusted-proxy change does not affect them.

## 10. Testing costs

| Round | Paid model spend |
|---|---|
| 15–16 Dec, first deploys (PR 65–68) | about $0.31 |
| PR 69 round | about $0.21 |
| Final regression on `2d2c25d` | about $0.37 |
| After Mongoose 9 | $0.135 |
| Final version `4213249` | $0.066 |
| **Total** | **about $1.10 of the approved $10** |

## 11. Remaining limitations and owners

| Item | Decision | Owner |
|---|---|---|
| Request cancellation (F13) | Deferred. A future improvement would be an explicit cancel endpoint, called by the website and MCP when the user stops. | Future work |
| Recreation.gov (RIDB) key rejected with 401 | Unchanged until the key is replaced. | Repository owner |
| ChatGPT additions (restaurant names, its own looked-up dates) | Accepted when accurate, sourced and clearly distinguished from Trailie's plan. | — |
| Planning latency | Accepted at 30–60 s for detailed plans. | — |
| First-use activation (F7) | Monitor in OpenAI analytics and PostHog as new users arrive. | Repository owner |
| Jest/glob exception | Review by 16 Feb 2027; it expires 16 Mar 2027. | Repository owner |
| Generation-budget code (PR 65) | Dormant and disabled. Re-enabling needs a fix to its `$expr` upsert, which MongoDB refuses. | Future work, only if needed |

## 12. Final production verification (16 Dec 2026, about 16:33–16:40 UTC)

Checked by the agent on backend `4213249`, MCP `2d2c25d` and the website build from master `4213249`. The owner has not independently re-checked these.

- **`/health?detailed=true`:** healthy; commit `4213249`; the database check shows only state and response time, with no host and no collection statistics.
- **`/health/database` (unauthenticated):** `{"status":"healthy","connection":{"state":"connected"}}` only.
- **Free tools through ChatGPT's MCP server:** "near Salt Lake City" search, Zion details (alerts, fees, campgrounds, permits) and an Arches vs "the Smokies" comparison all returned correct results.
- **Paid planning turn:** a 2-day April Arches plan succeeded in 48.1 s for $0.066, with all four stops grounded and April road timing.
- **Logs:** the only errors on the new process are the known Recreation.gov 401s (§11). The `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` warning has not appeared on the new process. It last appeared at 15:19 UTC on `3c5b433`. The previous process (`78c3ffc`) did not log it either, so its absence alone is weak evidence; the trusted-proxy tests are the main evidence for that fix.
- **Website:** the Vercel production build for master `4213249` succeeded.
- **Data:** no migrations or deletions in this round. The public endpoint no longer shows record counts, so the counts in §9 come from before the health change; saved trips and new saves still work.

## 13. Closing note

This closes the December 2026 TrailVerse plugin and Trailie improvement project. At the owner's direction, further TrailVerse work should be driven by user adoption, activation, retention and real feedback rather than more improvements for their own sake. The open items are the ones in §11.

# Tracking v2 (PostHog) — December 2026

Follows the Dec 10, 2026 PostHog audit. Measurement only: no UI redesign, no
change to Trailie behaviour or trip planning. **Annotate the deploy date in
PostHog**; events marked "changed" below mean something different after it.

Code: `next-frontend/src/lib/posthogClient.js` (SDK setup, scrubbing, replay),
`src/utils/analytics.js` (event helpers), `src/lib/trailieTelemetry.js`,
`src/lib/blogTelemetry.js`, `src/lib/analyticsFlags.js`.

## What changed in the SDK setup

| Area | Before | After |
|---|---|---|
| Page leaves | off | `capture_pageleave: true` (`$pageleave`) |
| Autocapture | off | clicks and submits on `a`, `button`, `form` only. No input values, no `href`/`value` attributes, none on account or shared-trip pages, none inside `.ph-no-autocapture` / `[data-ph-mask]`. On `/plan-ai` the clicked element's text is removed before sending. Rage clicks come with it (`$rageclick`). |
| Errors | none | `capture_exceptions` for unhandled errors and promise rejections (not console errors). Messages are redacted for emails, long tokens and URL queries; stack frame URLs lose their query. |
| Localhost / previews | any production build sent events (69 localhost pageviews on Dec 2–3) | only `www.nationalparksexplorerusa.com` and the apex send. `*.vercel.app` previews, `localhost` and `127.0.0.1` send nothing. Override with `NEXT_PUBLIC_POSTHOG_ALLOWED_HOSTS` (comma list). `NEXT_PUBLIC_POSTHOG_DEBUG=true` still forces tracking on anywhere. |
| Internal traffic | not marked | open any page once with `?tv_internal=1` on each of your browsers: every event then carries `internal_traffic = true` (`?tv_internal=0` clears it). The query string is scrubbed from captured URLs. |
| Automation | not marked | every event carries `is_automation` (true when `navigator.webdriver` is set: Playwright, Selenium, headless Chrome). Disguised bots that hide it still need the PostHog filters below. |
| Session replay | off in code | still **off** unless the build sets `NEXT_PUBLIC_POSTHOG_REPLAY=on`. See "Turning replay on". |

## Event mapping

| Area | Event | Status | Fires when |
|---|---|---|---|
| Parks | `park_viewed` | **new** | a park page loads (`source`: `direct` or `search`) |
| Parks | `park_selected` | **changed** | only intentional choices: explore/search cards, map, CTAs. Before the deploy it also counted every park page load (`source` `direct`/`search`, about 70% of volume since Dec 3). |
| Parks | `park_favorited` | **new** | a signed-in traveler adds or removes a park favourite (`action`: `added` / `removed`) |
| Trailie | `trailie_viewed` | unchanged (fixed Dec 2) | chat screen shown, once per conversation per page load |
| Trailie | `trailie_chat_visible` | **new** | the composer is at least half on screen |
| Trailie | `trailie_first_message`, `trailie_message_submitted` | unchanged | see `docs/TRAILIE-ANALYTICS-EVENTS.md` |
| Trailie | `trailie_response_completed` | **property added** | now also `first_response_ms`. Failures = `outcome` in `failed`/`retryable_failure`/`connection_lost`; cancellations = `outcome = aborted`. No separate failed/cancelled events, so each turn still has exactly one outcome. |
| Trailie | `trailie_chat_started` | retired Dec 2 | not sent since Dec 3 |
| Itinerary | "itinerary generated" | reuse | `trailie_response_completed` with `has_itinerary = true` |
| Itinerary | `itinerary_opened`, `itinerary_revised`, `trip_saved` | unchanged | |
| Shared trips | `shared_trip_continued` | **new (Dec 11, anonymous shares PR)** | "Continue this trip" on a shared plan opened a copy in Trailie. `viewer`: `signed_in` / `guest`; `own_trip`: the owner reopened their own chat. No share id or trip content. |
| Blog | `$pageview` with `page_category = blog`, `content_key = slug` | unchanged | a post is opened (this is the blog view count; no second open event) |
| Blog | `blog_viewed` | **new** | the reader scrolled halfway through the article (an engaged read), once per post per page load. `slug`, `content_type` (category) |
| Blog | `blog_park_clicked` | **new** | a link inside the article to `/parks/...` (`slug`, `destination` path) |
| Blog | `blog_cta_clicked` | **new** | a link inside the article to any other TrailVerse page, e.g. `/plan-ai`, `/compare` (`slug`, `destination` path). External links are not tracked. Since the intro Trailie links (Dec 2026): `placement = intro` marks the Trailie link under a post's intro; other links have no `placement`. |
| Itinerary | `navigation_clicked` with `placement = itinerary_intro` | **new (Dec 2026)** | the Trailie link near the top of a sample itinerary (`$pathname` says which) |
| Errors | `$exception` | **new** | unhandled errors and rejections, scrubbed |
| Accounts | `signup_completed`, `login_completed`, `email_verified` | unchanged | `signup_started` / `signup_failed` are not in this PR |

Legacy `logAIChat` no longer sends anything, so `trailie_response_completed`
has one source with a real `duration_ms` and a `turn_id`.

`duration_ms` was fixed by the Dec 1 commit `c42393d` (live since Dec 2). All
completions since then carry a `turn_id` and real durations (4–136 s), so this
PR leaves that code as is.

## Migration notes

- Charts of `park_selected` before vs after the deploy aren't comparable. For a
  continuous "park page opened" series before the deploy, use `park_selected`
  where `source` is `direct` or `search`; after it, use `park_viewed`.
- Don't chart `trailie_chat_started` after Dec 2.
- New events have no history; give them two weeks before judging.

## PostHog setup steps (not done by this PR)

1. **Annotation** on the deploy date: "Tracking v2".
2. **Test account filter** (Project settings → Product analytics → Filter out
   internal and test users). The current filter uses cohort 644948, which has 0
   members. Replace or add: `internal_traffic` is not `true`, `is_automation`
   is not `true`, `$host` is `www.nationalparksexplorerusa.com`.
3. Run `?tv_internal=1` once on each of your browsers and devices.
4. **Bot-separated views**: save a cohort or filter group for the two disguised
   bot clusters from the audit (zh-CN Chrome 148–150 from cloud networks on
   `/plan-ai` and `/discover/*`; Windows Chrome 154 1920px landing directly on
   `/guides` with 0 s sessions) plus the AIWebIndex crawler, and build a
   "human traffic" dashboard that excludes it. Keep a raw dashboard beside it.
5. **Error tracking**: check that `$exception` events group into issues.
6. **Autocapture / heatmaps**: the project setting is already on; nothing to do.

## Turning replay on (checklist)

Replay is prepared and tested in code but off in production.

1. Check the replay privacy wording in `PrivacyPageClient.jsx`
   (`ANALYTICS_PARAGRAPH_WITH_REPLAY`). It appears automatically when the flag
   is on, so the policy and the recording switch can't disagree.
2. In PostHog project settings, set the URL blocklist for recordings to the
   same pages as `REPLAY_BLOCKED_PREFIXES` (belt and braces), and turn off
   "capture console logs" and network body/header capture.
3. Set `NEXT_PUBLIC_POSTHOG_REPLAY=on` on a **preview** deployment with
   `NEXT_PUBLIC_POSTHOG_ALLOWED_HOSTS` set to that preview host, record a few
   sessions yourself (park page, Trailie chat with a test message, login,
   profile), and confirm in PostHog that: inputs show as `***`, Trailie text is
   all `*`, login/profile/shared pages are absent, network entries have no
   query strings, headers or bodies.
4. Only then set `NEXT_PUBLIC_POSTHOG_REPLAY=on` for Production.

What replay does when on: starts on public pages; stops on login, sign-up,
password, verify-email, profile, unsubscribe, chat history, admin and shared
trips; masks every input everywhere; masks every character of text on
`/plan-ai`; never records for opted-out browsers or browsers sending Do Not
Track / Global Privacy Control.

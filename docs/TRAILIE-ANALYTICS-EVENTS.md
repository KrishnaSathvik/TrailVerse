# Trailie analytics events (PostHog)

Effective from the Phase 1 analytics release (branch `claude/keen-edison-ubmful`, December 2026).
**Annotate the deploy date in PostHog.** Events before it follow the old semantics described at the end.

Client-side only (`next-frontend/src/utils/analytics.js` → `lib/posthogClient.js`).
- No message text, trip content, share titles or URLs are ever sent.
- Every property passes the `ALLOWED_PROPERTIES` allow-list (strings ≤ 80 chars, no `@`).
- Decision logic lives in `lib/trailieTelemetry.js` (unit-tested).

## Funnel

| Event | Fires when | Properties |
|---|---|---|
| `trailie_viewed` | The chat screen is shown for a conversation. **Once per conversation per page load**: remounting the same saved trip or guest conversation (e.g. returning from the itinerary view) does not re-fire. A brand-new conversation with no id yet always counts. | `entry`, `park_code`, `signed_in` |
| `trailie_chat_visible` | The composer was at least half on screen (tracking v2). Same scope rule as `trailie_viewed`: once per conversation per page load. `trailie_viewed` means the screen rendered; this means the traveler could see where to type. | `entry`, `park_code`, `signed_in` |
| `trailie_first_message` | The first traveler message of a conversation is sent. Not for retries, not for resumed conversations that already have traveler turns, and not again after a remount. | `entry`, `park_code`, `turn_id`, `input`, `signed_in` |
| `trailie_message_submitted` | Every traveler send that passed the "can send now" check (includes retries, `input: 'retry'`). | `turn_id`, `turn_index`, `message_length`, `input`, `signed_in` |
| `trailie_response_completed` | **Exactly one per `turn_id`.** The first terminal outcome wins. | `turn_id`, `outcome`, `duration_ms`, `first_response_ms`, `has_itinerary`, `signed_in` |
| `trip_saved` | Server confirmed persistence (`persisted === true` with a `tripId`), **and** either this created the trip or the turn changed the itinerary. Plain conversation updates are not counted. | `first_save`, `signed_in` |

`outcome` values:
- `success`
- `retryable_failure`: the server answered but generation failed
- `failed`: HTTP or server error
- `connection_lost`: no response received; the server may have completed it
- `aborted`: cancel, new chat, leaving the page, or a newer send
- `guest_limit`: the free-message limit reply
- `unavailable`: no AI provider configured

`has_itinerary` is true when this turn produced or changed an itinerary (`hasItinerary` / `itineraryData` on both the streaming and non-streaming response). A stored plan carried along unchanged does not count.

Failures and cancellations are not separate events: filter `trailie_response_completed` by `outcome` (`failed`, `retryable_failure`, `connection_lost` for failures; `aborted` for cancellations). This keeps one outcome per turn, so `submitted − completed` stays a true "no outcome" count.

`first_response_ms` (tracking v2) is the time from send to the first streamed text. For a reply that arrives all at once (non-streamed, guest limit, retryable failure) it equals `duration_ms`. It is absent when no reply arrived (`failed`, `connection_lost`, `aborted`, `unavailable`).

`duration_ms` is wall time from send to outcome. It was broken before: the old code read React state from a stale closure and sent ≈ epoch milliseconds.

`entry` values come from the app's own entry context (`buildPlanAiEntryContext`): `direct`, `park_cta`, `quick_fill`, `compare`, `intent_guide`, `personalized`, `saved_trip`, `guest_resume`. **The referrer never sets entry or park.** Use PostHog's `$referring_domain` for traffic source.

`park_code` comes from the explicit `?park=` entry link. Since Phase 2, the code is validated against the canonical park list once that list has loaded, and unknown codes produce a general entry. A view captured while the list was still loading carries the shape-checked code.

## Other Trailie and engagement events

| Event | Fires when |
|---|---|
| `itinerary_opened` | The traveler opened the itinerary view from a reply card (unchanged) |
| `itinerary_revised` | A manual edit in the plan workspace (unchanged; chat edits show as `has_itinerary` turns) |
| `trailie_suggestion_selected` | A welcome chip filled the composer (`source`: general, park or personalized). It never sends by itself |
| `trailie_feedback` | Thumbs up/down clicked on a reply (`rating`) |
| `trip_share_created` | A Trailie share link was created (`action: created`), then copied (`copy_link`) or its caption copied (`copy_caption`) |
| `content_shared` | Site share buttons (`action`: copy_link, native_share, save_pdf, twitter, facebook, … or `other`; `content_type`) |
| `guest_limit_reached`, `guest_trip_transferred`, `saved_trip_opened`, `voice_started` | Unchanged |

## Identity (returning users)

| Moment | Effect |
|---|---|
| Login | `login_completed` + identify (unchanged) |
| Email verification sign-in | `email_verified` + identify (new) |
| Session restored with a valid token | identify, no event (new). Returning signed-in visitors join their person |
| Explicit logout | reset (unchanged) |
| Session expiry, 401 on restore, logout in another tab | reset (new) |
| Signup form submitted | `signup_completed` (unchanged meaning; the user is not signed in yet) |

Anonymous visitors stay anonymous (`person_profiles: 'identified_only'`). Their repeat visits are only visible per device through the PostHog anonymous id.

## Old semantics (before the deploy annotation)

- `trailie_chat_started` fired on **every mount** of the chat component, including remounts. It is no longer sent; don't chart it across the boundary.
- `has_itinerary` was always `false` (it read a field no response contains).
- `duration_ms` was invalid.
- Aborts, guest-limit replies and no-provider sends produced no outcome, so `message_submitted − response_completed` was not a failure count.
- Share, trip-share and feedback events were never sent.

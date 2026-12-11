# Trailie date resolution

One shared resolver, `server/src/utils/travelDateResolution.js`, reads every date a traveler writes. The website, MCP (`plan_trip` goes through the same model-first runtime), voice, the legacy parser (`tripDateParser.js` → `temporalState.js`) and the stargazing window all use it.

## Rules

| Case | Result | `yearSource` |
|---|---|---|
| A year written next to the date (`Aug 24–31, 2025`, `August 2028`, `2026-08-24`) | Kept exactly, even if past (`status: "past"`) | `explicit` |
| No year, upcoming travel | Next occurrence that has not ended on the traveler's calendar | `inferred` (`provisional: true`) |
| No year, past-tense wording (`we went`, `last August`, `visited`, `trip report`) | Year left open, no dates | `unstated` (`intent: "historical"`) |
| No year, past and future wording in the same clause (`we visited Aug 24–31 and want to go again`) | Year left open; the upcoming reading is only a candidate | `unstated` (`intent: "ambiguous"`) |
| `this weekend` / `next weekend` | Traveler-calendar dates | `relative` |

Trailie is a trip planner, so a date with no past-tense wording around it is read as upcoming travel. Examples on Thursday, December 10, 2026:

| Traveler writes | Reading |
|---|---|
| August 24–31 | 2027-08-24 to 2027-08-31 (inferred) |
| February 10–15 | 2027-02-10 to 2027-02-15 (inferred) |
| December 20–25 | 2026-12-20 to 2026-12-25 (inferred) |
| December 8–12 | 2026-12-08 to 2026-12-12 (inferred, ongoing) |
| August 2028 | 2028-08-01 to 2028-08-31 (explicit) |
| Dec 30 – Jan 3 | 2026-12-30 to 2027-01-03 (two years) |
| Feb 29 – Mar 2 | 2028-02-29 to 2028-03-02 (next leap year) |

Only a year attached to a date counts. Other numbers (`5000 ft`, `Route 2028`) and a year mentioned elsewhere in the message never set a date's year. `may` and `march` are read as months only when capitalized, after a travel preposition (`in may`), or before a day number without a pronoun or modal in front (`may 24-31`, not `we may 5 of us`).

## Time zone

"Today" is the traveler's calendar day, never the server's UTC day.

- Website chat and voice send the browser's IANA zone (`metadata.timeZone`, `timeZone` on `/ai/realtime-session`).
- MCP forwards a zone only when the client supplies one (ChatGPT's `openai/userLocation`). Other clients send none.
- Without a valid zone the fallback is `America/New_York`. It is reported as `timeZoneSource: "fallback"`, and the date line says the traveler's zone was not provided and their local date may differ by a day near midnight. A fallback is never presented as the traveler's zone.

## How Trailie uses it

The runtime puts `travelDates` (`today`, `timeZone`, `timeZoneSource`, `readings`) in the saved application context. The policy has one rule for years: use an `inferred` year naturally and provisionally ("your August 2027 trip") without asking, accept a correction, keep `explicit` years, and ask about an `unstated` year only when the answer depends on it.

The memory verifier still judges every date fact in context (negation, hypotheticals, retractions). When a `dates.startDate`/`dates.endDate` value equals the resolver's provisional reading of calendar days inside the fact's own source quote, the verifier sees it without the year (`--MM-DD`), so the year comes only from the backend. Month-window bounds are never treated as exact dates. Saved dates record `temporalProvenance.yearSource` (`inferred` → `source: "inferred_provisional"`, otherwise `explicit`).

## Weather mode

`weatherEstimateService.resolveWeatherMode` uses the traveler's calendar day: a trip that has already ended, or starts more than 5 days out, gets the typical-month estimate; only a trip under way or starting within 5 days gets the live forecast. (The model-first runtime's weather evidence already matches forecasts to the trip's dates.)

## Limits

- Numeric dates such as `8/24` are not read (day/month order is ambiguous); the model still sees the text.
- Intent comes from wording in the same clause. A past trip described without past-tense words reads as upcoming; Trailie's answer states the provisional year so the traveler can correct it.
- The legacy rollback runtime (`TRAILIE_RUNTIME=legacy`) still asks for confirmation, but only for ambiguous wording.

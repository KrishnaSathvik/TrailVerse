# Context.dev official-page reader audit — 2026-12-01

Pages: 30. Current reader fetched directly with axios.
Context.dev reader: main-content Markdown (PDFs parsed), 40,000-char cap. Credits used by this audit: 30.

Provider configuration: CONTEXT_DEV_API_KEY set, BRAVE_SEARCH_API_KEY set, TAVILY_API_KEY set, SERPER_API_KEY set; TRAILIE_WEB_SEARCH_PROVIDER=contextdev, TRAILIE_OFFICIAL_PAGE_READER=contextdev (the audit calls providers directly; these flags do not change it). Node v26.12.0.

"Facts" = what Trailie's own deterministic extractors (vehicle length limits, park-wide rules) pull from the text each reader returns. A count is a proxy for usable coverage, not a verification that the fact is correct.

- Pages where Context.dev lets the extractors find MORE facts: **3**
- Pages where it finds FEWER: **1**
- Context.dev failures: **0** (plus 0 page(s) that no longer exist on nps.gov — not a reader failure)
- Current reader succeeded on 28/28 HTML pages (it cannot read the 2 PDFs); Context.dev succeeded on 30/30
- Context.dev latency: p50 600 ms, p90 2539 ms
- Current reader latency: p50 18 ms, p90 47 ms

| Park | Kind | Page | Current reader (vehicle / park rules) | Context.dev (vehicle / park rules) | Chars kept → read | ms (CD) |
|---|---|---|---|---|---|---|
| glac | vehicle | /glac/planyourvisit/directions.htm | Going-to-the-Sun Road: ≤21 ft / rules 0 | Going-to-the-Sun Road: ≤21 ft / rules 0 | 8000/8358 → 9361 | 2639 |
| glac | vehicle | /glac/planyourvisit/gtsrinfo.htm | Going-to-the-Sun Road: ≤21 ft / rules 0 | Going-to-the-Sun Road: ≤21 ft / rules 0 | 5784/5784 → 5399 | 379 |
| zion | vehicle | /zion/planyourvisit/directions.htm | — / rules 0 | — / rules 0 | 8000/10613 → 11576 | 635 |
| zion | rules | /zion/planyourvisit/zion-canyon-shuttle-system.htm | — / rules 1 | — / rules 3 | 8000/30025 → 14544 | 634 |
| zion | rules | /zion/planyourvisit/hours.htm | — / rules 0 | — / rules 0 | 4060/4060 → 4093 | 331 |
| arch | rules | /arch/planyourvisit/index.htm | — / rules 0 | — / rules 0 | 4910/4910 → 4987 | 578 |
| arch | vehicle | /arch/planyourvisit/directions.htm | — / rules 0 | — / rules 0 | 3992/3992 → 4316 | 2167 |
| romo | rules | /romo/planyourvisit/timed-entry-permit-system.htm | — / rules 0 | — / rules 5 | 8000/35300 → 36033 | 356 |
| romo | vehicle | /romo/planyourvisit/trail_ridge_road.htm | — / rules 0 | — / rules 0 | 5552/5552 → 4574 | 300 |
| yose | rules | /yose/planyourvisit/conditions.htm | — / rules 0 | — / rules 0 | 8000/9066 → 11853 | 2180 |
| yose | rules | /yose/planyourvisit/tioga.htm | — / rules 0 | — / rules 0 | 8000/8607 → 9234 | 478 |
| yose | pdf | /yose/planyourvisit/upload/Yosemite-Guide-51-8-508V1.pdf | error: n/a (axios reader cannot parse PDF) | Evergreen Road: ≤25 ft / rules 0 | — → 56652 | 1509 |
| grca | rules | /grca/planyourvisit/conditions.htm | — / rules 0 | — / rules 0 | 2669/2669 → 2218 | 308 |
| grca | vehicle | /grca/planyourvisit/hermit-road.htm | — / rules 1 | — / rules 1 | 8000/9271 → 8733 | 349 |
| yell | rules | /yell/planyourvisit/parkroads.htm | — / rules 0 | — / rules 0 | 7206/7206 → 7411 | 2217 |
| grsm | vehicle | /grsm/planyourvisit/cadescove.htm | — / rules 0 | — / rules 0 | 5066/5066 → 15885 | 2539 |
| grsm | rules | /grsm/planyourvisit/fees.htm | — / rules 0 | — / rules 0 | 8000/13928 → 18791 | 2299 |
| mora | rules | /mora/planyourvisit/road-status.htm | — / rules 0 | — / rules 0 | 6849/6849 → 7830 | 600 |
| acad | rules | /acad/planyourvisit/vehicle_reservations.htm | Cadillac Summit Road Vehicle Reservations: ≤21 ft / rules 4 | Cadillac Summit Road Vehicle Reservations: ≤21 ft / rules 3 | 7614/7614 → 7066 | 361 |
| acad | vehicle | /acad/planyourvisit/directions.htm | — / rules 0 | — / rules 0 | 6769/6769 → 6431 | 472 |
| grte | rules | /grte/planyourvisit/conditions.htm | — / rules 0 | — / rules 0 | 5078/5078 → 9343 | 3411 |
| jotr | rules | /jotr/planyourvisit/conditions.htm | — / rules 0 | — / rules 0 | 5479/5479 → 10417 | 2464 |
| brca | rules | /brca/planyourvisit/shuttle.htm | — / rules 0 | — / rules 0 | 8000/12213 → 15224 | 2395 |
| brca | vehicle | /brca/planyourvisit/directions.htm | — / rules 0 | — / rules 0 | 4323/4323 → 4141 | 1754 |
| shen | vehicle | /shen/planyourvisit/directions.htm | — / rules 0 | — / rules 0 | 4468/4468 → 3918 | 319 |
| dena | rules | /dena/planyourvisit/road-lottery.htm | — / rules 0 | — / rules 0 | 2095/2095 → 1267 | 409 |
| dena | rules | /dena/planyourvisit/shuttles.htm | — / rules 0 | — / rules 0 | 8000/11008 → 10997 | 366 |
| hale | rules | /hale/planyourvisit/sunrise.htm | — / rules 0 | — / rules 0 | 4515/4515 → 4239 | 330 |
| glba | pdf | /glba/learn/news/upload/2026-Fairweather-Newspaper-508c-web-1.pdf | error: n/a (axios reader cannot parse PDF) | — / rules 0 | — → 37037 | 1879 |
| crla | vehicle | /crla/planyourvisit/directions.htm | — / rules 0 | — / rules 0 | 3968/3968 → 3347 | 371 |

## Findings (written after the run)

- **This run reverses most of the 2026-11-19 result.** That audit emulated the current reader on Context.dev-rendered HTML, because nps.gov was unreachable from the audit host. With real direct fetches, the Glacier and Acadia "wins" disappear: the current reader already finds the Going-to-the-Sun Road 21 ft limit and the Cadillac Summit Road reservation rules.
- **The two remaining HTML wins come from the 8,000-character cut, not from Context.dev's extraction.** Re-running Trailie's extractors on the same direct nps.gov text with a 40,000-character cut (no Context.dev calls) gives Zion shuttle page 1 → 3 rules and Rocky Mountain timed-entry page 0 → 5 rules, the same counts as Context.dev. Acadia stays at 4 rules either way.
- **Context.dev's unique advantage here is PDFs:** the current reader cannot read them. One of the two PDFs yielded a fact (Yosemite Guide: Evergreen Road ≤25 ft). That value has not been checked against the PDF.
- **One loss:** Acadia vehicle reservations, 4 rules (direct) vs 3 (Context.dev). Cause not investigated.
- **Reliability:** current reader 28/28 HTML pages; Context.dev 30/30 pages.
- **Latency:** current reader p50 18 ms / p90 47 ms; Context.dev p50 600 ms / p90 2539 ms.
- **Usage:** 30 Context.dev credits. The `--extract` JSON cross-check was not run (extra credits beyond the approved estimate).
- **Proxy metrics only:** counts are what Trailie's deterministic extractors find, not verified facts.

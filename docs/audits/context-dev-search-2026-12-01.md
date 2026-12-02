# Context.dev search comparison — 2026-12-01

Queries are Trailie's own discovery queries (buildPublicWebQuery), 20 cases, 5 results requested per provider. Providers without a key in this environment are omitted. Context.dev credits used: 23.

Provider configuration: CONTEXT_DEV_API_KEY set, BRAVE_SEARCH_API_KEY set, TAVILY_API_KEY set, SERPER_API_KEY set; TRAILIE_WEB_SEARCH_PROVIDER=contextdev, TRAILIE_OFFICIAL_PAGE_READER=contextdev (the audit calls providers directly; these flags do not change it). Node v26.12.0.

Request shapes mirror production: Brave adds `site:nps.gov OR site:recreation.gov` on official-only topics; Context.dev uses `includeDomains` there and passages (highlights) only on Tavily-role topics; Tavily is a basic search with no domain filter (production follows it with an extract call, not run here).
Serper is not compared: Trailie uses it only as a Places lookup for local_business / lodging_strategy, never for web discovery.

**All metrics below are automated proxies** (host/URL pattern and keyword presence). They do not verify that a returned page states a correct fact.

| Provider | Answered | Empty | Own-park official hit | Own-park page ranked #1 | Official results / total | Key terms in snippet | p50 ms | p90 ms | Errors |
|---|---|---|---|---|---|---|---|---|---|
| context_dev | 20/20 | 0 | 19 | 14 | 75/100 | 19 | 1418 | 5073 | — |
| brave | 20/20 | 0 | 20 | 18 | 89/100 | 17 | 581 | 942 | — |
| tavily | 20/20 | 0 | 14 | 4 | 25/100 | 20 | 1532 | 3396 | — |

## Context.dev vs the provider production uses for that topic today

Brave serves 17 of these topics, Tavily 3. Ranking: own-park page #1, then own-park hits, then key terms.

- Context.dev better: **3**, incumbent better: **11**, tie: **6**

| Park | Topic | Incumbent | Better |
|---|---|---|---|
| glac | vehicle_restrictions | brave | context_dev |
| zion | transit | brave | tie |
| zion | vehicle_restrictions | brave | brave |
| arch | permits_reservations | brave | brave |
| romo | permits_reservations | brave | brave |
| yose | roads | brave | brave |
| yose | alerts_closures | brave | tie |
| grca | transit | brave | tie |
| yell | roads | brave | tie |
| acad | permits_reservations | brave | brave |
| mora | permits_reservations | brave | brave |
| grsm | parking | brave | tie |
| dena | transit | brave | tie |
| jotr | alerts_closures | brave | brave |
| brca | transit | brave | brave |
| hale | permits_reservations | brave | brave |
| shen | overview | tavily | tavily |
| olym | activities | tavily | context_dev |
| grte | accessibility | tavily | context_dev |
| crla | roads | brave | brave |

## Per query

| Park | Topic | context_dev | brave | tavily |
|---|---|---|---|---|
| glac | vehicle_restrictions | 5/5 own-park (top), terms ✓, 2181 ms | 5/5 own-park (top), terms ✗, 757 ms | 0/5 own-park, terms ✓, 1388 ms |
| zion | transit | 5/5 own-park (top), terms ✓, 1003 ms | 5/5 own-park (top), terms ✓, 449 ms | 1/5 own-park (top), terms ✓, 2091 ms |
| zion | vehicle_restrictions | 4/5 own-park (top), terms ✗, 3042 ms | 5/5 own-park (top), terms ✗, 602 ms | 0/5 own-park, terms ✓, 1376 ms |
| arch | permits_reservations | 4/5 own-park (top), terms ✓, 1418 ms | 5/5 own-park (top), terms ✓, 433 ms | 0/5 own-park, terms ✓, 1900 ms |
| romo | permits_reservations | 2/5 own-park, terms ✓, 918 ms | 3/5 own-park, terms ✓, 454 ms | 1/5 own-park (top), terms ✓, 1313 ms |
| yose | roads | 2/5 own-park (top), terms ✓, 1166 ms | 3/5 own-park (top), terms ✓, 1023 ms | 1/5 own-park, terms ✓, 1075 ms |
| yose | alerts_closures | 2/5 own-park (top), terms ✓, 851 ms | 2/5 own-park (top), terms ✓, 581 ms | 2/5 own-park, terms ✓, 1152 ms |
| grca | transit | 3/5 own-park (top), terms ✓, 1357 ms | 3/5 own-park (top), terms ✓, 942 ms | 0/5 own-park, terms ✓, 3396 ms |
| yell | roads | 3/5 own-park (top), terms ✓, 1754 ms | 3/5 own-park (top), terms ✓, 698 ms | 1/5 own-park, terms ✓, 2712 ms |
| acad | permits_reservations | 2/5 own-park (top), terms ✓, 1082 ms | 4/5 own-park (top), terms ✓, 422 ms | 1/5 own-park, terms ✓, 1479 ms |
| mora | permits_reservations | 2/5 own-park, terms ✓, 4785 ms | 3/5 own-park, terms ✓, 675 ms | 1/5 own-park, terms ✓, 3430 ms |
| grsm | parking | 5/5 own-park (top), terms ✓, 1097 ms | 5/5 own-park (top), terms ✓, 518 ms | 2/5 own-park, terms ✓, 1427 ms |
| dena | transit | 5/5 own-park (top), terms ✓, 2876 ms | 5/5 own-park (top), terms ✓, 419 ms | 2/5 own-park (top), terms ✓, 1726 ms |
| jotr | alerts_closures | 1/5 own-park (top), terms ✓, 1134 ms | 2/5 own-park (top), terms ✓, 571 ms | 0/5 own-park, terms ✓, 1214 ms |
| brca | transit | 1/5 own-park, terms ✓, 3497 ms | 2/5 own-park (top), terms ✓, 476 ms | 2/5 own-park, terms ✓, 1532 ms |
| hale | permits_reservations | 3/5 own-park, terms ✓, 746 ms | 4/5 own-park (top), terms ✓, 436 ms | 1/5 own-park (top), terms ✓, 2207 ms |
| shen | overview | 0/5 own-park, terms ✓, 4802 ms | 3/5 own-park (top), terms ✗, 724 ms | 1/5 own-park, terms ✓, 1310 ms |
| olym | activities | 1/5 own-park, terms ✓, 5472 ms | 4/5 own-park (top), terms ✓, 716 ms | 0/5 own-park, terms ✓, 3225 ms |
| grte | accessibility | 2/5 own-park (top), terms ✓, 5073 ms | 4/5 own-park (top), terms ✓, 692 ms | 1/5 own-park, terms ✓, 2322 ms |
| crla | roads | 2/5 own-park (top), terms ✓, 839 ms | 5/5 own-park (top), terms ✓, 531 ms | 3/5 own-park, terms ✓, 1282 ms |

## Findings (written after the run)

- **Proxy metrics only.** Own-park URL hits and keyword presence show whether a provider found the right official page, not whether a fact on it is correct. No factual verification was done in this audit.
- **Official/conditions topics (Brave's role, 17 of 20 queries):** Brave matched or beat Context.dev on 14 of 17, and Context.dev was better on 1 (glac vehicle_restrictions). Brave put the park's own page first on 18/20 overall vs 14/20 for Context.dev, and returned more official results (89/100 vs 75/100).
- **Latency:** Brave p50 581 ms / p90 942 ms; Context.dev p50 1418 ms / p90 5073 ms; Tavily p50 1532 ms / p90 3396 ms. Context.dev's slow tail is on the passage (highlights) topics and some official queries.
- **Discovery topics (Tavily's role, 3 queries):** Context.dev beat Tavily on 2 of 3 (olym activities, grte accessibility); Tavily won shen overview. Three cases are too few to decide anything, and "own-park official page" is a weaker signal for these topics, where useful third-party trip content is expected.
- **Reliability:** no errors or empty result sets from any provider in this run (20/20 each).
- **Usage:** Context.dev 23 credits; Brave 20 requests; Tavily 20 basic searches.
- **Not compared:** Serper (Places-only in Trailie); Tavily's production follow-up extract call.

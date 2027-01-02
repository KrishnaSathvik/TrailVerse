# Ocmulgee Mounds National Park (2026): research, code changes and release steps

**Prepared:** 2027-01-02. Same pattern as `chiricahua-national-park-2026.md`.

## 1. Verified facts

| Fact | Value | Source |
|------|-------|--------|
| Official name | Ocmulgee Mounds National Park | NPS redesignation page and FAQ |
| Previous designation | National monument (1936), national historical park (2019) | NPS |
| Designation date | December 30, 2026 (H.R. 9416 signed) | NPS FAQ, Congress.gov |
| Number of national parks | 65 | NPS FAQ |
| NPS park code | `ocmu` (unchanged) | NPS |
| Location | Macon, Georgia. First in Georgia with the "National Park" title | NPS FAQ |
| Size | About 3,484 acres in the boundary, about 2,002 owned by the NPS | NPS FAQ |
| Entrance fee | None, before or after | NPS FAQ |
| 2025 recreation visits | 112,071 | NPS IRMA |

Sources:
- https://www.nps.gov/ocmu/learn/redesignation-faq.htm
- https://www.nps.gov/ocmu/
- https://www.congress.gov/ (H.R. 9416, enrolled text)
- https://irmaservices.nps.gov/ (monthly recreation visits, 2021 to 2025)

## 2. Why there is a name override

On January 2, 2027 the NPS API still returned "Ocmulgee Mounds National Historical Park". Almost everything on the site reads that name and designation live, and the build rewrites `park-slugs.json` from it, so editing the snapshots alone would have been undone at the next build.

`REDESIGNATED_PARKS` holds the old and new values for `ocmu`. It changes a record **only while the NPS still returns the old values**, so it stops doing anything by itself once the NPS updates its record.

- Server: `server/src/utils/redesignatedParks.js`, applied to every NPS response in `npsService.js` and to the saved parks snapshot.
- Site: `next-frontend/src/lib/redesignatedParks.mjs`, applied in `scripts/generate-park-slugs.mjs` and `parkApi.js`.

A test checks that both copies hold the same values. When the NPS API returns the new name, both files and their call sites can be removed, or kept empty for the next redesignation.

## 3. What changed

- **Count:** 64 to 65 wherever it is stated in the present tense. `seki` is still one record for two parks, so 64 records make 65 parks.
- **Address:** `/parks/ocmulgee-mounds-national-park`. Permanent redirects from the old historical park address, `/parks/ocmulgee-mounds` and `/parks/ocmulgee`.
- **Crowd data:** IRMA averages for 2021 to 2025, as for every other park. October and November 2025 are left out of Ocmulgee's average because the gates were locked during the federal shutdown (IRMA shows 0 and 2,974 visits). Busiest month September, quietest stretch December to February. Eight more parks are treated the same way, see `CLOSED_MONTHS` in `build-when-to-go-data.py`.
- **Trip length and where to stay:** `parkVisitFacts.json` (the same file in the site and the server) feeds the park page, the days needed guide and Trailie's starter question for every national park. The park's own line was read on its NPS pages on January 2, 2027.
- **Guides:** fees (free), days needed (one day, half is enough), airports (ATL, MCN).
- **Trailie:** the name resolves to `ocmu`, old or new. Gateways and park size added. The planner itself and the MCP tools and schemas are unchanged.
- **Home page:** the "Start exploring" spotlight shows Ocmulgee as the newest park until March 31, 2027.

## 4. Release steps

1. Merge to `master` (Vercel builds the site).
2. Deploy the Render server, then the MCP server. Until the server is deployed, Explore, the map, the trip form and Compare still show the old name and 64.
3. Clear the site's `park-details` and `park-planning` caches so park pages pick up the new server answers.
4. Resubmit the sitemap.
5. Publish the blog post separately. Publishing a new post emails subscribers.

Explore's "Parks" filter count comes from a saved catalog with a 7-day life, so that one number can lag until it refreshes.

## 5. Blog draft

Written and waiting for review. Not in this repository and not created on the live site, because drafts in both places can be read publicly.

Older posts with a present-tense count, not edited:

- Best National Parks for First-Timers: "63 national parks" and "Sixty-three national parks".
- Is the America the Beautiful Pass Worth It?: "63 total".
- National Park Week 2026: "the 63 sites".
- Joshua Tree 2-Day Itinerary: "all 64 national parks".

#!/usr/bin/env python3
"""
Regenerate public/reports/park_data.js from NPS IRMA monthly recreation visits, and the best and busiest
months on the park pages and Compare (parkCrowdFacts.json, site and server) from the same numbers.

Rolling average: 2021–2025 (2020 excluded). Also stores calendar-year 2025 totals
(same source as reports/national-parks-2025.html).

Run: python3 next-frontend/scripts/build-when-to-go-data.py
Skip IRMA fetch (reservation notes, months left out, photos and slugs only): python3 ... --no-fetch
"""
from __future__ import annotations

import argparse
import json
import re
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PARK_DATA = ROOT / "public/reports/park_data.js"
SLUGS = ROOT / "src/data/park-slugs.json"
PHOTOS = ROOT / "scripts/when-to-go-photos.json"
# The park pages and Compare read these (site and server), so they name the same months as the calendar
CROWD_SCORES = ROOT.parent / "server/src/data/parkCrowdScores.json"
CROWD_FACTS = [ROOT / "src/data/parkCrowdFacts.json", ROOT.parent / "server/src/data/parkCrowdFacts.json"]
MONTH_NAMES = "January February March April May June July August September October November December".split()
IRMA_URL = "https://irmaservices.nps.gov/v3/rest/stats/visitation"
ROLLING_YEARS = [2021, 2022, 2023, 2024, 2025]
# Months left out of a park's average, as (year, month), because the park was shut, or nobody was counting, in the fall
# 2025 government shutdown (October 1 to November 12). Averaged in, those months would look quieter than they are.
# All 64 pages were checked on January 2, 2027: NPS's counts for October and November 2025 against the same months
# of 2021 to 2024. Parks that stayed open with fewer visitors keep their counts.
CLOSED_MONTHS = {
    # Gates locked. 0 visits in October, 2,974 in November.
    "OCMU": {(2025, 10), (2025, 11)},
    # Gates locked. 0 in October, and a little over half of a usual November.
    "PEFO": {(2025, 10), (2025, 11)},
    # Cavern closed and tours cancelled. 0 in October, a usual November.
    "CAVE": {(2025, 10)},
    # 0 in October, and about a fifth of a usual November.
    "NPSA": {(2025, 10), (2025, 11)},
    # Closed until October 11, then open for shorter hours. About a third of a usual October.
    "WHSA": {(2025, 10)},
    # The Arch was closed from October 1 to 17. About half of a usual October.
    "JEFF": {(2025, 10)},
    # Every cave tour cancelled until the shutdown ended. A fifth of a usual October, and over half of November.
    "MACA": {(2025, 10), (2025, 11)},
    # Not counted: 3 visits in October at Denali and 9 at Isle Royale.
    "DENA": {(2025, 10)},
    "ISRO": {(2025, 10)},
}
BATCH_SIZE = 12

LINE_RE = re.compile(
    r'\s*"(?P<code>[A-Z]+)":\{name:"(?P<name>[^"]*)",state:"(?P<state>[^"]*)",'
    r"scores:\[(?P<scores>[^\]]*)\],raw:\[(?P<raw>[^\]]*)\],"
    r'permitSystem:"(?P<permit>[^"]*)",permitMonths:\[(?P<months>[^\]]*)\]'
    r'(?:,permitLabel:"(?P<label>[^"]*)")?'
    r"(?:,visits2025:(?P<v2025>\d+))?"
    r'(?:,slug:"(?P<slug>[^"]*)")?'
    r'(?:,photo:"[^"]*",photoAlt:"[^"]*")?'
    r'(?:,bestMonths:\[[^\]]*\])?'
    r'(?:,skipMonths:\[[^\]]*\],skipFor:"[^"]*",skipWhy:"[^"]*")?'
    r"(?:,skips:\[.*?\])?"
    r'(?:,openNote:"[^"]*")?\},?'
)


def name_to_slug(full_name: str) -> str:
    s = full_name.lower().replace("&", "and")
    s = re.sub(r"[^a-z0-9\s-]", "", s)
    s = re.sub(r"\s+", "-", s).strip("-")
    return re.sub(r"-+", "-", s)


def load_parks() -> dict:
    parks = {}
    for line in PARK_DATA.read_text().splitlines():
        m = LINE_RE.match(line)
        if not m:
            continue
        d = m.groupdict()
        parks[d["code"]] = {
            "name": d["name"],
            "state": d["state"],
            "scores": [float(x.strip()) for x in d["scores"].split(",") if x.strip()],
            "raw": [int(x.strip()) for x in d["raw"].split(",") if x.strip()],
            "permitSystem": d["permit"],
            "permitMonths": [int(x.strip()) for x in d["months"].split(",") if x.strip()],
            "permitLabel": d.get("label") or "",
            "visits2025": int(d["v2025"]) if d.get("v2025") else 0,
            "slug": d.get("slug") or "",
        }
    return parks


def score_from_raw(raw: list[int]) -> list[float]:
    mx = max(raw) if raw else 0
    if mx == 0:
        return [0.0] * 12
    return [round((v / mx) * 10, 1) if v > 0 else 0.0 for v in raw]


def average_monthly(years: dict[int, list[int]], closed: set[tuple[int, int]] = frozenset()) -> list[int]:
    out = []
    for m in range(12):
        counted = [years[y][m] for y in sorted(years) if (y, m + 1) not in closed]
        out.append(round(sum(counted) / len(counted)))
    return out


def fetch_visitation_batch(codes: list[str], year: int) -> dict[str, list[int]]:
    """Return {UNIT_CODE: [12 monthly recreation visits]}."""
    monthly: dict[str, list[int]] = {c: [0] * 12 for c in codes}
    if not codes:
        return monthly

    params = (
        f"unitCodes={','.join(codes)}"
        f"&startMonth=1&startYear={year}&endMonth=12&endYear={year}"
    )
    req = urllib.request.Request(
        f"{IRMA_URL}?{params}",
        headers={"Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=45) as resp:
        rows = json.load(resp)

    for row in rows:
        code = row.get("UnitCode") or ""
        month = int(row.get("Month") or 0)
        if code not in monthly or month < 1 or month > 12:
            continue
        monthly[code][month - 1] = int(row.get("RecreationVisitors") or 0)

    return monthly


def refresh_from_irma(codes: list[str]) -> tuple[dict[str, list[int]], dict[str, int]]:
    """Build rolling monthly averages and 2025 annual totals from IRMA."""
    years_data: dict[str, dict[int, list[int]]] = {c: {} for c in codes}
    visits2025: dict[str, int] = {c: 0 for c in codes}

    for year in ROLLING_YEARS:
        for i in range(0, len(codes), BATCH_SIZE):
            batch = codes[i : i + BATCH_SIZE]
            try:
                chunk = fetch_visitation_batch(batch, year)
            except (urllib.error.URLError, json.JSONDecodeError, TimeoutError) as err:
                raise RuntimeError(f"IRMA fetch failed for {year} batch {batch[:3]}…: {err}") from err
            for code in batch:
                years_data[code][year] = chunk.get(code, [0] * 12)
                if year == 2025:
                    visits2025[code] = sum(chunk.get(code, [0] * 12))
            time.sleep(0.15)

    raw_by_code: dict[str, list[int]] = {}
    for code in codes:
        raw_by_code[code] = average_monthly(years_data[code], CLOSED_MONTHS.get(code, frozenset()))

    return raw_by_code, visits2025


ALL_YEAR = [1] * 12
NO_MONTHS = [0] * 12


def months(first: int, last: int) -> list[int]:
    """Flags for a run of months, 1 = January. months(11, 2) goes over the new year."""
    if first > last:
        return [1 if m >= first or m <= last else 0 for m in range(1, 13)]
    return [1 if first <= m <= last else 0 for m in range(1, 13)]


# One plain line per park: what needs booking, and whether it is the park, a road or a trail.
# The label says what the booking is for, because a bare "permit" reads as if the park needed one.
# Months are the ones in which that thing needs booking. Read on nps.gov on December 26, 2026.
DEFAULT_NOTE = ("You can enter the park without a reservation.", "", NO_MONTHS)
RESERVATION_NOTES = {
    # nps.gov/acad/planyourvisit/vehicle_reservations.htm
    "ACAD": (
        "You can enter the park without a reservation. Driving up Cadillac Summit Road needed a booking from May 20 to October 25 in 2026. The 2027 rule is not out yet.",
        "Cadillac Summit Road booking needed in 2026",
        months(5, 10),
    ),
    # nps.gov/arch/learn/news/news02182026.htm, nps.gov/arch/planyourvisit/permitsandreservations.htm
    "ARCH": (
        "You could drive in without a reservation in 2026. The Fiery Furnace needs a permit or a ranger tour ticket. The 2027 entry rule is not out yet.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/bibe/planyourvisit/permitsandreservations.htm, riverregs.htm
    "BIBE": (
        "You can enter the park without a reservation. Any trip on the river, even for a day, needs a permit.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/bisc/planyourvisit/gettingaround.htm
    "BISC": (
        "You can enter the park without a reservation. You need a boat to go past the visitor center, so book a tour if you do not have one.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/blca/planyourvisit/fees.htm, innercanyon.htm
    "BLCA": (
        "You can enter the park without a reservation. Hiking down into the inner canyon needs a permit all year. On the South Rim, you book it online from May to October.",
        "Online booking needed to hike into the canyon from the South Rim",
        months(5, 10),
    ),
    # nps.gov/cany/planyourvisit/permitsandreservations.htm, dayusepermits.htm
    "CANY": (
        "You can enter the park without a reservation. Driving or biking the White Rim, Elephant Hill and a few other backcountry roads needs a day permit. So does any trip on the rivers.",
        "Day permit needed for the White Rim and other backcountry roads",
        ALL_YEAR,
    ),
    # nps.gov/cave/planyourvisit/permitsandreservations.htm
    "CAVE": (
        "You can enter the park without a reservation. Going into the cavern needs a timed ticket, all year. It only holds your time, so you still buy an entrance ticket when you get there.",
        "Timed ticket needed for the cavern",
        ALL_YEAR,
    ),
    # nps.gov/chis/planyourvisit/permitsandreservations.htm, directions.htm
    "CHIS": (
        "You need a boat to reach the islands. Seats on the park’s boat service must be booked ahead, or you can bring your own boat. The visitor centers on the mainland do not need a booking.",
        "Boat booking needed to reach the islands",
        ALL_YEAR,
    ),
    # nps.gov/cong/fireflies.htm
    "CONG": (
        "You can enter the park without a reservation. Seeing the fireflies in May needs a pass from a lottery. It covered May 13 to 20 in 2026. The 2027 dates are not out yet.",
        "Lottery pass needed on firefly evenings",
        months(5, 5),
    ),
    # nps.gov/crla/planyourvisit/fees.htm, cleetwood-cove-trail-and-marina-rehabilitation.htm, conditions.htm
    "CRLA": (
        "You can enter the park without a reservation. There are no boat tours in 2026, 2027 or 2028, and the only trail to the shore is closed until 2029.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/dena/planyourvisit/visiting-denali.htm
    "DENA": (
        "You can enter the park without a reservation. In summer, cars can only drive the first 15 miles of the park road. Past that you need a bus ticket.",
        "Bus ticket needed past mile 15 of the park road",
        months(5, 9),
    ),
    # nps.gov/deva/planyourvisit/fees.htm, learn/news/scottys-castle-tours-2026-2027.htm
    "DEVA": (
        "You can enter the park without a reservation. You can only see Scotty’s Castle from the outside, on a ticketed tour, on most weekends from October 10 to April 17 this season.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/drto/planyourvisit/directions.htm, permitsandreservations.htm
    "DRTO": (
        "You can only get here by boat or seaplane. Book the ferry or the seaplane before you go. If you bring your own boat, you need a boat permit. There is no other entry reservation.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/gaar/planyourvisit/directions.htm
    "GAAR": (
        "You can enter the park without a reservation, but no roads lead in. Most people book an air taxi. You can also hike in from the Dalton Highway.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/glac/learn/news/glacier-national-park-announces-2027-summer-operations.htm,
    # nps.gov/glac/planyourvisit/shuttle-service-2026.htm (July 1 to September 7 in 2026)
    "GLAC": (
        "You can drive in without a reservation in 2026 and 2027. The Logan Pass shuttle needs a $1 ticket. In 2027 it runs from July 7 to September 12, and you can park at Logan Pass for up to 3 hours then.",
        "Ticket needed for the Logan Pass shuttle",
        months(7, 9),
    ),
    # nps.gov/glba/planyourvisit/directions.htm, permitsandreservations.htm
    "GLBA": (
        "You can only get here by air or sea, so book that trip first. The day tour boat runs from late May to early September. Private boats need a permit from June 1 to August 31.",
        "Permit needed for private boats",
        months(6, 8),
    ),
    # nps.gov/grba/planyourvisit/lehman-caves-tours.htm
    "GRBA": (
        "You can enter the park without a reservation. You can only see Lehman Caves on a ranger tour, and everyone needs a ticket.",
        "Tour ticket needed for Lehman Caves",
        ALL_YEAR,
    ),
    # nps.gov/grsm/planyourvisit/fees.htm and the 2026 firefly dates news release
    "GRSM": (
        "You can enter the park without a reservation, but parking for more than 15 minutes needs a paid tag. Seeing the fireflies at Elkmont needs a pass from a lottery. It covered May 20 to 27 in 2026. The park will give the 2027 dates in April.",
        "Lottery pass needed on firefly evenings",
        months(5, 5),
    ),
    # nps.gov/hale/planyourvisit/fees.htm, hours.htm, sunrise.htm
    "HALE": (
        "You can enter the park without a reservation, except for sunrise. Driving to the summit between 3 and 7 am needs a booking, all year.",
        "Booking needed for sunrise at the summit",
        ALL_YEAR,
    ),
    # nps.gov/isro/planyourvisit/directions.htm, permitsandreservations.htm
    "ISRO": (
        "You can only get here by boat or seaplane. Book the ferry or the seaplane ahead, or bring your own boat. There is no other entry reservation.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/jeff/faqs.htm
    "JEFF": (
        "You can enter the park without a reservation. The tram to the top of the Arch needs a ticket, and busy days sell out.",
        "Ticket needed for the tram to the top",
        ALL_YEAR,
    ),
    # nps.gov/jotr/planyourvisit/permitsandreservations.htm, ranchtour.htm
    "JOTR": (
        "You can enter the park without a reservation. You can only see Keys Ranch on a ticketed tour, usually from October to May.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/katm/planyourvisit/directions.htm, brooks-camp.htm
    "KATM": (
        "You can enter the park without a reservation, but almost everyone arrives by small plane or boat, so book that trip first. Going into the river at Brooks Camp, or close to it, needs a permit from June 15 to October 31. The bear platforms do not.",
        "Permit needed to go into or near the Brooks River",
        months(6, 10),
    ),
    # nps.gov/seki/planyourvisit/basicinfo.htm, crystal-cave.htm
    "KICA": (
        "You can enter the park without a reservation. Crystal Cave, in Sequoia next door, needs a ticket bought online ahead.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/kova/planyourvisit/directions.htm
    "KOVA": (
        "You can enter the park without a reservation, but no roads lead in. You need to book an air taxi from Kotzebue or Bettles.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/lacl/planyourvisit/directions.htm
    "LACL": (
        "You can enter the park without a reservation, but no roads lead in. Most people book an air taxi, and some come by boat.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/maca/faqs.htm, cave-tours.htm
    "MACA": (
        "You can enter the park without a reservation. You need a tour ticket to go into the cave. Tours often sell out, so book ahead.",
        "Tour ticket needed for the cave",
        ALL_YEAR,
    ),
    # nps.gov/meve/planyourvisit/cliff_dwelling_tours.htm
    "MEVE": (
        "You can enter the park without a reservation. Going inside the cliff dwellings, except Step House, needs a tour ticket. Tours ran from May 4 to October 21 in 2026. The 2027 dates are not out yet.",
        "Tour ticket needed for the cliff dwellings",
        months(5, 10),
    ),
    # nps.gov/mora/learn/news/mount-rainier-national-park-will-not-require-timed-entry-reservations-in-2026.htm, road-status.htm
    "MORA": (
        "You could drive in without a reservation in 2026. The 2027 rule is not out yet. You cannot reach Carbon River or Mowich Lake, because a bridge on the way is closed.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/npsa/planyourvisit/fees.htm, hiking.htm
    "NPSA": (
        "You can enter the park without a reservation. Some trails cross family land, so you need to ask the family first, and there may be a small fee.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/redw/planyourvisit/redwoodpermits.htm, ferncanyonpermits.htm, talltreespermits.htm; drives.htm has the longer dates
    "REDW": (
        "You can enter the parks without a reservation. Parking at Fern Canyon and Gold Bluffs Beach needs a booking from May 15 to September 15. One of the park’s pages says May 1 to September 30. Parking at Tall Trees Grove needs a booking all year.",
        "Booking needed for Fern Canyon and Gold Bluffs Beach",
        months(5, 9),
    ),
    # nps.gov/romo/planyourvisit/timed-entry-permit-system.htm
    "ROMO": (
        "Driving in needed a timed entry booking in 2026, from May 22 to October 12 between 9 am and 2 pm. Bear Lake Road had longer hours, until October 18. The 2027 rule is not out yet.",
        "Timed entry booking needed to drive in during 2026",
        months(5, 10),
    ),
    # nps.gov/seki/planyourvisit/crystal-cave.htm
    "SEQU": (
        "You can enter the park without a reservation. Crystal Cave tickets are sold online only, at least 36 hours ahead. Tours ran from May 22 to November 1 in 2026.",
        "Ticket needed for Crystal Cave",
        months(5, 10),
    ),
    # nps.gov/shen/planyourvisit/faqs-oldrag.htm
    "SHEN": (
        "You can enter the park without a reservation. Hiking Old Rag needs a ticket from March 1 to November 30. Tickets are sold online only.",
        "Ticket needed to hike Old Rag",
        months(3, 11),
    ),
    # nps.gov/viis/planyourvisit/directions.htm
    "VIIS": (
        "You can enter the park without a reservation. St. John has no airport, so you fly to St. Thomas and take a ferry.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/voya/planyourvisit/hours.htm, guided-tours.htm
    "VOYA": (
        "You can enter the park without a reservation. The ranger boat tours need a ticket and often fill up. They run from about mid-June to the end of September.",
        "Ticket needed for the ranger boat tours",
        months(6, 9),
    ),
    # nps.gov/whsa/planyourvisit/basicinfo.htm, park-closures.htm
    "WHSA": (
        "You can enter the park without a reservation. Missile tests can close the only road into the dunes for up to three hours, so check the park’s closures page first.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/wica/planyourvisit/guidedtours.htm
    "WICA": (
        "You can enter the park without a reservation. You can only see the cave on a ranger tour, and some tours can be booked ahead.",
        "Tour ticket needed for the cave",
        ALL_YEAR,
    ),
    # nps.gov/wrst/planyourvisit/fees.htm, directions-mccarthy-rd-and-kennecott.htm, guidedtours.htm
    "WRST": (
        "You can enter the park without a reservation. You cannot drive to Kennecott, so you walk, bike or take a paid shuttle for the last 5 miles. The mill building opens only for guided tours.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/yose/planyourvisit/hdpermits.htm and the February 2026 access announcement
    "YOSE": (
        "You could drive in without a reservation in 2026. Hiking Half Dome needs a permit while the cables are up, from late May to mid-October. The 2027 entry rule is not out yet.",
        "Permit needed to hike Half Dome",
        months(5, 10),
    ),
    # nps.gov/zion/planyourvisit/angels-landing-hiking-permits.htm, zion-canyon-shuttle-system.htm
    "ZION": (
        "You can enter the park without a reservation. Hiking Angels Landing needs a permit, all year. From about March to November, and in the week after Christmas, you ride the canyon shuttle instead of driving. It does not need a ticket.",
        "Permit needed to hike Angels Landing",
        ALL_YEAR,
    ),
}


# Months the page never picks as best months, and why: heat, storms, a closed main road or tour boat, or because
# the park itself says that they are busy. A park can have more than one reason.
# Only parks where such a month would otherwise be picked. Read on nps.gov on December 26, 2026.
# "Named" = the park's site gives the months. "Summer" = it warns about summer without naming months,
# so the months come from the temperatures or dates on the same site.
HEAT = "the heat"
HURRICANES = "hurricane season"
WINTER = "winter closures"
SNOW = "snow"
SKIP_NOTES = {
    # Summer: nps.gov/arch/planyourvisit/safety.htm (hottest July and August, often over 100),
    # weather.htm (average highs 93 in June, 100 in July, 97 in August)
    "ARCH": [
        (months(6, 8), HEAT, "Summer days often top 100°F, and there is little shade."),
        # traffic.htm
        (months(3, 3), "spring crowds", "The park says it is very busy from March through October, most of all around Easter."),
    ],
    # Named: nps.gov/bibe/planyourvisit/weather.htm ("May through August are the hottest months")
    "BIBE": [(months(5, 8), HEAT, "The park says these are its hottest months, and days by the river pass 100°F.")],
    # Summer: nps.gov/cany/planyourvisit/safety.htm, weather.htm (same averages as Arches)
    "CANY": [(months(6, 8), HEAT, "Summer days often top 100°F, and there is little shade.")],
    # Summer: nps.gov/care/planyourvisit/safety.htm, weather.htm (average highs 87, 91 and 88)
    "CARE": [(months(6, 8), HEAT, "Summer days often reach the 90s, and some pass 100°F.")],
    # Named: nps.gov/cong/planyourvisit/weather.htm (June to August, often over 100)
    "CONG": [
        (months(6, 8), HEAT, "Days often pass 100°F, and the damp air makes it feel hotter."),
        # weather.htm: "Flooding is most frequent at this time of the year" (November through February)
        (months(11, 2), "floods", "The park says floods are most common then, and they can cover the trails."),
    ],
    # Named: nps.gov/deva/planyourvisit/hiking.htm (best time to hike is November through March), summer.htm
    "DEVA": [(months(4, 10), HEAT, "Summer heat here can be deadly. The park says November to March is the best time to hike.")],
    # Named: nps.gov/grsa/planyourvisit/conditions-to-expect.htm
    "GRSA": [(months(6, 8), HEAT, "The sand can reach 150°F, hot enough to burn your feet.")],
    # Named: nps.gov/gumo/planyourvisit/weather.htm ("June-August are the hottest months")
    "GUMO": [(months(6, 8), HEAT, "The park says these are its hottest months, and the low desert is hotter still.")],
    # Named: nps.gov/jotr/planyourvisit/summer-seasonal-closures-and-restrictions.htm (49 Palms closed for heat
    # June 1 to September 30), hours.htm (summers over 100)
    "JOTR": [(months(6, 9), HEAT, "Summer days pass 100°F, and the park closes the 49 Palms Oasis trail to keep hikers safe.")],
    # Summer: the NPS record's weatherInfo ("Summers are hot and very humid", upper 80s to 100),
    # nps.gov/ocmu/planyourvisit/safety.htm (triple digits, afternoon thunderstorms). Read January 2, 2027.
    "OCMU": [(months(6, 8), HEAT, "Summer days run from the upper 80s to 100°F. It is very humid, and storms can build fast in the afternoon.")],
    # Summer: nps.gov/pinn/planyourvisit/safety.htm (summer and early fall well above 100), weather.htm (July, August)
    "PINN": [(months(6, 9), HEAT, "Days can go well above 100°F, and there is no water on most trails.")],
    # Summer: nps.gov/sagu/planyourvisit/weather.htm (late spring and summer), conditions.htm (mid-90s to low 110s;
    # summer hours June 1 to September 30)
    "SAGU": [(months(5, 9), HEAT, "Summer days run from the mid-90s to the low 110s. The park says to go outside only before 10 am or after 4 pm.")],
    # Named: nps.gov/whsa/planyourvisit/hiking-safety-tips.htm (May through August, and no hike at 85 or above).
    # September is in too: weather.htm gives it an average high of 89, over the park's own limit.
    "WHSA": [(months(5, 9), HEAT, "Days can pass 100°F. The park says not to start a hike at 85°F or hotter.")],
    # Named, storms from here on: nps.gov/bisc/planyourvisit/weather.htm (June 1 to November 30)
    "BISC": [(months(6, 11), HURRICANES, "Summer is also hot, with storms in the afternoon.")],
    # Named: nps.gov/drto/planyourvisit/drytortugasweather.htm (June 1 to November 30); "Top 10 tips" (short notice)
    "DRTO": [(months(6, 11), HURRICANES, "The park can close on short notice when a storm comes.")],
    # Named: nps.gov/ever/planyourvisit/wetseason.htm (May through November, heat index over 100, daily storms),
    # weather.htm (hurricane season June 1 to November 30)
    "EVER": [(
        months(5, 11),
        "the heat and storms",
        "The damp heat can feel like more than 100°F, and hurricane season runs from June to November.",
    )],
    # Not on the park's own site. nps.gov/kala/planyourvisit/safety.htm gives June to November for Hawaii, and
    # nps.gov/havo/learn/news/20260817-nr-most-of-hvnp-remains-closed.htm and 20260924_nolo_storm.htm the 2026 closures
    "HAVO": [(months(6, 11), HURRICANES, "Hurricane Lala closed most of the park in August 2026, and another storm closed it in September.")],
    # Named: nps.gov/npsa/planyourvisit/basicinfo.htm (wet season October to May, June to September is drier),
    # weather.htm and safety.htm (tropical storms November to May)
    "NPSA": [(months(10, 5), "the wet season", "The park says it brings frequent rain, and tropical storms can come too.")],
    # The park names summer only (learn/nature/weather.htm). nps.gov/buis/planyourvisit/weather.htm, for the next
    # island, gives June 1 to November 30. 2017: nps.gov/viis/learn/viis-hurricane-recovery.htm
    "VIIS": [(months(6, 11), HURRICANES, "Hurricanes Irma and Maria both hit in September 2017.")],
    # Closed or not worth the trip, from here on. nps.gov/chir/planyourvisit/weather.htm (June 15 to September 30), faqs.htm
    "CHIR": [
        (months(6, 9), "storm season", "The park says mid-June to September brings thunderstorms, flash floods and lightning."),
        (months(10, 4), "full parking lots", "The park says parking can be hard on weekends and holidays then, and March is its busiest month."),
    ],
    # nps.gov/crla/planyourvisit/hours.htm (all roads ready by mid-July; closed from the first big snow or November 1)
    "CRLA": [(months(11, 6), SNOW, "All of Rim Drive is usually open only from mid-July.")],
    # nps.gov/glac/planyourvisit/hours.htm
    "GLAC": [(months(11, 6), SNOW, "Going-to-the-Sun Road usually opens all the way in late June or early July.")],
    # nps.gov/glba/planyourvisit/basicinfo.htm and the 2026 lodge and tour boat dates (May 21 to September 8)
    "GLBA": [(months(10, 4), WINTER, "There is no lodge or tour boat then, and the park has very few services.")],
    # nps.gov/grba/planyourvisit/auto-touring.htm, visiting-in-spring.htm (opens around Memorial Day)
    "GRBA": [(months(11, 5), SNOW, "The top of Wheeler Peak Scenic Drive is usually open from June to October.")],
    # nps.gov/jeff/planyourvisit/weather.htm
    "JEFF": [(months(5, 5), "school trips", "The park says May is very busy with field trips and tour groups.")],
    # nps.gov/seki/planyourvisit/road-information.htm (fourth Friday in April to mid-November)
    "KICA": [(months(12, 4), WINTER, "The road into the canyon at Cedar Grove usually opens in late April and closes in mid-November.")],
    # nps.gov/kova/faqs.htm (June may be too early, ice by mid to late September), planyourvisit/things2do.htm
    "KOVA": [(months(10, 6), "ice and cold", "The park says the river may still be frozen in June, and winter trips need survival skills.")],
    # nps.gov/lavo/planyourvisit/winter-road-closures-and-spring-clearing-update.htm (opened May 3 to July 26, 2010 to 2026)
    "LAVO": [(months(11, 6), SNOW, "Snow closes the main road each winter. It has opened as early as May and as late as July.")],
    # nps.gov/meve/planyourvisit/cliff_dwelling_tours.htm, wetherill-mesa.htm
    "MEVE": [(months(11, 4), WINTER, "There are no cliff dwelling tours then.")],
    # nps.gov/mora/faqs.htm (snow-free from about mid-July through late September), planyourvisit/weather.htm
    "MORA": [(months(11, 6), SNOW, "The park says snow stays around Paradise and Sunrise until mid-July.")],
    # nps.gov/redw/planyourvisit/weather.htm
    "REDW": [(months(10, 4), "storm season", "Storms come one after another then, and they can close roads, like the one to Fern Canyon.")],
    # nps.gov/romo/planyourvisit/road_status.htm
    "ROMO": [(months(11, 5), SNOW, "Trail Ridge Road usually opens in the last week of May.")],
    # nps.gov/seki/planyourvisit/weather.htm ("a deep blanket of snow from December to May")
    "SEQU": [(months(12, 4), SNOW, "The park says deep snow covers the sequoia groves in these months.")],
    # nps.gov/zion/planyourvisit/seasons.htm
    "ZION": [(months(3, 3), "spring break", "The park says visits to Zion Canyon go up sharply in March.")],
}


# What can still be closed or rough in the months that the page does pick, in a normal year unless it gives a date.
# Read on nps.gov on December 26, 2026.
OPEN_NOTES = {
    # nps.gov/bibe/planyourvisit/basicinfo.htm
    "BIBE": "The park says its busy season is November to April, when rooms and campsites are often full, so book ahead.",
    # nps.gov/brca/planyourvisit/weather.htm
    "BRCA": "Heavy snow can still fall in March and April, and snowstorms are not unusual in October.",
    # nps.gov/cany/planyourvisit/traffic.htm
    "CANY": "The park says lines at the entrance can be long from March to November, so come early or late in the day.",
    # nps.gov/care/planyourvisit/busy-season.htm
    "CARE": "The park says March to June is a popular time, and trailhead parking often fills by 10 am.",
    # nps.gov/chis/planyourvisit/weather.htm, boating.htm, and the Island Packers page (April through early November)
    "CHIS": "Winter brings storms and rougher seas, and boats to Santa Rosa and San Miguel do not run then.",
    # nps.gov/crla: Crater Lake Reflections, summer and fall 2026
    "CRLA": "Eight miles of East Rim Drive were closed for repairs in 2026. The park says they will reopen in 2027 at the latest.",
    # nps.gov/dena/planyourvisit/hours.htm
    "DENA": "The park buses stop in mid-September, so go early in the month.",
    # nps.gov/deva/planyourvisit/conditions.htm
    "DEVA": "A flood on December 1, 2026 closed Artist’s Drive and other roads, so check what has opened again.",
    # nps.gov/drto/planyourvisit/drytortugasweather.htm
    "DRTO": "November to April is the windy season, so the sea can be rough.",
    # Named: nps.gov/ever/planyourvisit/basicinfo.htm, svdirections.htm
    "EVER": "The park says December to April is its busiest season. On winter weekends the parking at Shark Valley can fill up, so come early or on a weekday.",
    # nps.gov/gaar/planyourvisit/weather.htm
    "GAAR": "Rivers can freeze from mid-September, and float planes stop around September 23, so go early in the month.",
    # nps.gov/glac/learn/news: 2027 summer operations; planyourvisit/hours.htm
    "GLAC": "Going-to-the-Sun Road usually stays open to mid-October. Visitor centers close in late September and early October.",
    # visitglacierbay.com lodge dates for 2027; nps.gov/glba lodge and tour boat dates for 2026
    "GLBA": "Come in the last days of May or the first week of September. The lodge is only open from May 27 to September 7 in 2027, and the tour boat runs at about the same time.",
    # nps.gov/grca/northrimstatus.htm, planyourvisit/roadclosures.htm, key-messages.htm (checked December 26, 2026)
    "GRCA": "The South Rim is open all year. North Rim roads should open to cars again on May 15, 2027. Phantom Ranch and the North Kaibab Trail are closed after a flood in August 2026.",
    # nps.gov/grsa/planyourvisit/conditions-to-expect.htm, grsm/planyourvisit/seasonalroads.htm
    "GRSA": "The sand can still reach 150°F on early September afternoons, so go in the morning or evening.",
    "GRSM": "Kuwohi Road, to the park’s highest point, is closed from December to March. Snow can close other high roads in winter too.",
    # nps.gov/grte/planyourvisit/roads.htm, hours.htm, road-construction.htm
    "GRTE": "Teton Park Road is usually open to cars from May 1 to October 31. Most lodges open during May and close by mid-October. Part of Moose-Wilson Road is closed from May 1 to June 19, 2027.",
    # nps.gov/gumo/planyourvisit/safety.htm, weather.htm
    "GUMO": "Winds are strongest from November to March, and September can bring heavy storms.",
    # nps.gov/isro/planyourvisit/directions.htm, hours.htm
    "ISRO": "Ferries run only from about mid-May to the end of September. Biting insects are worst in late June, and strong winds are common in fall.",
    # nps.gov/jotr/planyourvisit/weather.htm
    "JOTR": "Most visitors come from October through May, so pick a weekday. Flash floods are most common from July to October.",
    # nps.gov/katm/planyourvisit/hours.htm
    "KATM": "Brooks Camp has full services only from June 1 to September 17, and bears are only rarely seen there in June.",
    # nps.gov/kefj/planyourvisit/hours.htm
    "KEFJ": "Visitor centers close after Labor Day, and fewer services are open in September.",
    # nps.gov/kova/faqs.htm
    "KOVA": "September is still a busy month here, but the others are busier or frozen. Go early in the month. Ice can start to form on the river by mid to late September.",
    # nps.gov/lavo/planyourvisit/winter-road-closures-and-spring-clearing-update.htm
    "LAVO": "Snow can close the main road for the season before the end of October.",
    # nps.gov/meve/planyourvisit/cliff_dwelling_tours.htm, hours.htm
    "MEVE": "Step House and Long House opened on May 22 in 2026. The museum is closed for repairs until late spring 2027.",
    # nps.gov/mora: 2026 Summer-Fall News, planyourvisit/park-construction.htm
    "MORA": "Sunrise closed for the season on October 1 in 2026, so plan on Paradise in October. Bridge work on the road to Sunrise is planned from 2027 to 2029.",
    # nps.gov/ocmu/planyourvisit/hours.htm (read January 2, 2027)
    "OCMU": "The gates close at 5 pm all year. The park is closed on Thanksgiving, December 25 and January 1.",
    # nps.gov/olym/planyourvisit/hours.htm
    "OLYM": "The park lists June among its most popular months. Some roads and campgrounds are closed from October through May.",
    # nps.gov/romo/planyourvisit/hours.htm, all-about-weather.htm
    "ROMO": "The park counts late May through October among its busiest times, so come on a weekday. Trail Ridge Road usually closes for the winter by mid-October.",
    # nps.gov/shen/planyourvisit/fall.htm, hours.htm
    "SHEN": "The park says late September to November is its busiest season, so come on a weekday. In 2026 the visitor centers opened on May 1.",
    # The rest of the year is either hurricane season or busier
    "VIIS": "No month here is both quiet and outside hurricane season. May is the least busy of the others.",
    # nps.gov/voya/planyourvisit/hours.htm
    "VOYA": "Most visitor centers open in late May and close in late September.",
    # nps.gov/whsa/planyourvisit/hiking-safety-tips.htm
    "WHSA": "Sudden wind storms are common from February to May.",
    # nps.gov/yell/planyourvisit/parkroads.htm, seasons.htm
    "YELL": "Roads open in stages from mid-April, and all are usually open by Memorial Day weekend. Dunraven Pass usually closes in mid-October, and most other roads close in early November.",
    # nps.gov/yose/planyourvisit/wroads.htm
    "YOSE": "Tioga Road is usually closed from November to late May or June. Glacier Point Road also closes in November and usually opens in May.",
}

# A month needs about a quarter fewer visits than the busiest one, or less, and a very empty month usually means that
# the park is hard to visit then. These two are open all year, and the park itself points to its quiet months:
# nps.gov/jeff/planyourvisit/weather.htm (winter), nps.gov/npsa/planyourvisit/basicinfo.htm (June to September).
MOST_VISITS, FEWEST_VISITS = 7.5, 3
QUIET_IS_FINE = {"JEFF", "NPSA"}


def skipped_months(code: str) -> list[int]:
    """All the months left out for a park, as 0-11."""
    return [m for m in range(12) if any(flags[m] for flags, _, _ in SKIP_NOTES.get(code, []))]


def best_months(code: str, p: dict) -> list[int]:
    """
    Up to three months for fewer people, as 0-11: about a quarter or more below the busiest month, with some visitors,
    and not left out by SKIP_NOTES. The lowest scores win, then the fewest visits. With none of those, the quietest month that is not
    left out.
    """
    skip = skipped_months(code)
    scores = p["scores"]
    allowed = [m for m in range(12) if p["raw"][m] > 0 and m not in skip]
    fewest = 0 if code in QUIET_IS_FINE else FEWEST_VISITS
    between = [m for m in allowed if fewest <= scores[m] <= MOST_VISITS]
    if between:
        return sorted(sorted(between, key=lambda m: (scores[m], p["raw"][m]))[:3])
    return [min(allowed, key=lambda m: p["raw"][m])]


# The calendar's own words for a month (LEVELS in when-to-go.html; a test keeps them in step)
def month_words(p: dict) -> list[str]:
    peak = p["raw"].index(max(p["raw"]))
    words = []
    for m, score in enumerate(p["scores"]):
        if p["raw"][m] == 0:
            words.append("No visits")
        elif m == peak:
            words.append("Busiest")
        else:
            words.append("Almost empty" if score == 0 else "Very quiet" if score <= 2 else "Quiet" if score <= 4 else "Moderate" if score <= 6
                         else "Busy" if score <= 8 else "Very busy")
    return words


def month_ranges(best: list[int]) -> str:
    """[0, 10, 11] -> "November to January". Runs go over the new year."""
    ranges = []
    for start in best:
        if (start - 1) % 12 in best:
            continue
        end = start
        while (end + 1) % 12 in best:
            end = (end + 1) % 12
        ranges.append(MONTH_NAMES[start] if start == end else f"{MONTH_NAMES[start]} to {MONTH_NAMES[end]}")
    return ", ".join(ranges)


def write_parks(parks: dict) -> None:
    lines = [
        "// Generated by scripts/build-when-to-go-data.py — do not edit by hand",
        "// Monthly recreation visit averages: 2021–2025 (2020 excluded). Scores 0–10 per park.",
        "// visits2025 = NPS IRMA calendar-year recreation visits (released March 2026).",
        "// Reservation notes were read on nps.gov on December 26, 2026.",
        "// bestMonths = up to three months for fewer people, January = 0. The park pages and Compare show the same ones.",
        "// skips = months left out of the best months (heat, storms, closed roads), and why. January = 0.",
        "// openNote = what can be closed or rough in the months that are picked.",
        "// photo = the picture at the top of the park's own page, under nps.gov/common/uploads/structured_data/.",
        "const PARKS = {",
    ]
    photos = json.loads(PHOTOS.read_text())
    for code in sorted(parks.keys()):
        p = parks[code]
        photo = photos[code]
        ps = p["permitSystem"].replace("\\", "\\\\").replace('"', '\\"')
        v25 = p.get("visits2025") or 0
        v25_part = f",visits2025:{v25}" if v25 > 0 else ""
        skip_part = ""
        if code in SKIP_NOTES:
            skip_part = ",skips:[" + ",".join(
                f'{{months:[{", ".join(str(m) for m in range(12) if flags[m])}],for:"{reason}",why:"{why}"}}'
                for flags, reason, why in SKIP_NOTES[code]
            ) + "]"
        if code in OPEN_NOTES:
            skip_part += f',openNote:"{OPEN_NOTES[code]}"'
        lines.append(
            f'  "{code}":{{name:"{p["name"]}",state:"{p["state"]}",'
            f'scores:[{", ".join(str(s) for s in p["scores"])}],'
            f'raw:[{", ".join(str(r) for r in p["raw"])}],'
            f'permitSystem:"{ps}",'
            f'permitMonths:[{", ".join(str(x) for x in p["permitMonths"])}],'
            f'permitLabel:"{p["permitLabel"]}"'
            f"{v25_part},"
            f'slug:"{p["slug"]}",'
            f'photo:"{photo["file"]}",photoAlt:"{photo["alt"]}",'
            f'bestMonths:[{", ".join(str(m) for m in best_months(code, p))}]'
            f"{skip_part}}},"
        )
    lines.append("};")
    lines.append("")
    PARK_DATA.write_text("\n".join(lines))


def write_crowd_facts(parks: dict) -> None:
    """
    What the park pages, Compare and the home page say, from the same numbers and notes as the calendar: best months,
    busiest month (by visits, not by rounded scores), 2025 visits, how busy each month is, and the reservation note.
    """
    facts = {}
    for code, p in parks.items():
        facts[code.lower()] = {
            "bestTime": month_ranges(best_months(code, p)),
            "peakMonth": MONTH_NAMES[p["raw"].index(max(p["raw"]))],
            "visits2025": p["visits2025"],
            "monthCrowds": month_words(p),
            "reservations": p["permitSystem"],
            "goodToKnow": OPEN_NOTES.get(code, ""),
        }
    facts["seki"] = shared_facts(parks)
    rows = [f"  {json.dumps(code)}: {json.dumps(facts[code], ensure_ascii=False)}" for code in sorted(facts)]
    for path in CROWD_FACTS:
        path.write_text("{\n" + ",\n".join(rows) + "\n}\n")
    write_crowd_scores(parks)


def whole_scores(p: dict) -> list[int]:
    """0 only when nobody is counted that month: a quiet month that still has visitors is at least 1."""
    return [0 if visits == 0 else max(1, round(score)) for visits, score in zip(p["raw"], p["scores"])]


def write_crowd_scores(parks: dict) -> None:
    """What Trailie and the park comparison read: the same months as the calendar, as numbers (January = 0)."""
    rows = {}
    for code, p in parks.items():
        rows[code.lower()] = {"name": p["name"], "scores": whole_scores(p), "bestMonths": best_months(code, p)}
    raw, best = shared_months(parks)
    rows["seki"] = {
        "name": "Sequoia & Kings Canyon",
        "scores": whole_scores({"raw": raw, "scores": score_from_raw(raw)}),
        "bestMonths": best,
    }
    lines = [f"  {json.dumps(code)}: {json.dumps(rows[code], ensure_ascii=False)}" for code in sorted(rows)]
    CROWD_SCORES.write_text("{\n" + ",\n".join(lines) + "\n}\n")


def shared_months(parks: dict) -> tuple[list[int], list[int]]:
    """Visits per month and best months for Sequoia and Kings Canyon together."""
    raw = [sum(visits) for visits in zip(parks["SEQU"]["raw"], parks["KICA"]["raw"])]
    return raw, [m for m in best_months("SEQU", parks["SEQU"]) if m in best_months("KICA", parks["KICA"])]


def shared_facts(parks: dict) -> dict:
    """The page that Sequoia and Kings Canyon share: the months that suit both, and the visits of both together."""
    raw, best = shared_months(parks)
    total = {"raw": raw, "scores": score_from_raw(raw)}
    return {
        "bestTime": month_ranges(best),
        "peakMonth": MONTH_NAMES[raw.index(max(raw))],
        "visits2025": parks["SEQU"]["visits2025"] + parks["KICA"]["visits2025"],
        "monthCrowds": month_words(total),
        "reservations": parks["SEQU"]["permitSystem"].replace("the park ", "the parks ", 1),
        "goodToKnow": SHARED_PAGE_NOTE,
    }


# nps.gov/seki/planyourvisit/weather.htm
SHARED_PAGE_NOTE = "Snow can stay in the sequoia groves into May, and Mineral King Road closes from late October to late May."

# NPS keeps Sequoia and Kings Canyon in one record, so both open the same park page.
SHARED_RECORDS = {"SEQU": "SEKI", "KICA": "SEKI"}


def apply_slugs(parks: dict) -> None:
    """Point every park at the page the site really has (names come from park-slugs.json)."""
    slug_by = {
        p["parkCode"].upper(): name_to_slug(p["fullName"])
        for p in json.loads(SLUGS.read_text())
        if p.get("parkCode") and p.get("fullName")
    }
    for code, p in parks.items():
        p["slug"] = slug_by[SHARED_RECORDS.get(code, code)]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--no-fetch",
        action="store_true",
        help="Keep existing raw/scores; only refresh reservation notes, months left out, photos and slugs",
    )
    args = parser.parse_args()

    parks = load_parks()
    codes = sorted(parks.keys())

    if not args.no_fetch:
        print(f"Fetching IRMA monthly data for {len(codes)} parks ({ROLLING_YEARS[0]}–{ROLLING_YEARS[-1]})…")
        raw_by_code, visits2025 = refresh_from_irma(codes)
        missing = [c for c in codes if sum(raw_by_code.get(c, [])) == 0]
        if missing:
            print(f"Warning: no IRMA data for {len(missing)} parks: {', '.join(missing[:8])}…")

        for code in codes:
            raw = raw_by_code.get(code) or parks[code]["raw"]
            if sum(raw) == 0:
                continue
            parks[code]["raw"] = raw
            parks[code]["scores"] = score_from_raw(raw)
            if visits2025.get(code, 0) > 0:
                parks[code]["visits2025"] = visits2025[code]

        # Sanity check vs national-parks-2025.html top-10 (millions)
        checks = {
            "GRSM": 11.53,
            "ZION": 4.98,
            "YELL": 4.76,
            "GRCA": 4.43,
            "YOSE": 4.28,
        }
        for code, expected_m in checks.items():
            if code not in parks or not parks[code].get("visits2025"):
                continue
            actual_m = parks[code]["visits2025"] / 1_000_000
            if abs(actual_m - expected_m) > 0.08:
                print(f"Warning: {code} 2025 total {actual_m:.2f}M vs report {expected_m}M")

    # The park page that Sequoia and Kings Canyon share names the months that suit both, so say so here too
    both = [m for m in best_months("SEQU", parks["SEQU"]) if m in best_months("KICA", parks["KICA"])]
    together = " and ".join(MONTH_NAMES[m] for m in both)
    for code in SHARED_RECORDS:
        shared_line = f"These months are for {parks[code]['name']} only. For Sequoia and Kings Canyon together, go in {together}."
        OPEN_NOTES[code] = f"{shared_line} {SHARED_PAGE_NOTE}" if code == "SEQU" else shared_line

    for code, p in parks.items():
        p["permitSystem"], p["permitLabel"], p["permitMonths"] = RESERVATION_NOTES.get(code, DEFAULT_NOTE)

    apply_slugs(parks)
    write_parks(parks)
    write_crowd_facts(parks)
    with_2025 = sum(1 for p in parks.values() if p.get("visits2025", 0) > 0)
    print(f"Wrote {len(parks)} parks to {PARK_DATA} ({with_2025} with 2025 annual totals)")


if __name__ == "__main__":
    main()

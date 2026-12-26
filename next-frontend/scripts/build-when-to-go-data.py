#!/usr/bin/env python3
"""
Regenerate public/reports/park_data.js from NPS IRMA monthly recreation visits, and the best and busiest
months on the park pages and Compare (parkCrowdFacts.json, site and server) from the same numbers.

Rolling average: 2021–2025 (2020 excluded). Also stores calendar-year 2025 totals
(same source as reports/national-parks-2025.html).

Run: python3 next-frontend/scripts/build-when-to-go-data.py
Skip IRMA fetch (reservation notes, heat and storm notes, photos and slugs only): python3 ... --no-fetch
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
CROWD_FACTS = [ROOT / "src/data/parkCrowdFacts.json", ROOT.parent / "server/src/data/parkCrowdFacts.json"]
MONTH_NAMES = "January February March April May June July August September October November December".split()
IRMA_URL = "https://irmaservices.nps.gov/v3/rest/stats/visitation"
ROLLING_YEARS = [2021, 2022, 2023, 2024, 2025]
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
    r'(?:,(?:heatMonths|skipMonths):\[[^\]]*\](?:,skipFor:"[^"]*")?,(?:heatWhy|skipWhy):"[^"]*")?\},?'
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


def average_monthly(years: dict[int, list[int]]) -> list[int]:
    keys = sorted(years.keys())
    out = []
    for m in range(12):
        out.append(round(sum(years[y][m] for y in keys) / len(keys)))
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
        raw_by_code[code] = average_monthly(years_data[code])

    return raw_by_code, visits2025


ALL_YEAR = [1] * 12
NO_MONTHS = [0] * 12


def months(first: int, last: int) -> list[int]:
    """Flags for a run of months, 1 = January."""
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
    # nps.gov/bisc/planyourvisit/gettingaround.htm
    "BISC": (
        "You can enter the park without a reservation. You need a boat to go past the visitor center, so book a tour if you do not have one.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/cany/planyourvisit/dayusepermits.htm
    "CANY": (
        "You can enter the park without a reservation. Driving or biking the White Rim or Elephant Hill roads needs a day permit.",
        "Day permit needed for the White Rim and Elephant Hill roads",
        ALL_YEAR,
    ),
    # nps.gov/cave/planyourvisit/permitsandreservations.htm
    "CAVE": (
        "You can enter the park without a reservation. Going into the cavern needs a timed ticket, all year.",
        "Timed ticket needed for the cavern",
        ALL_YEAR,
    ),
    # nps.gov/chis/planyourvisit/permitsandreservations.htm, directions.htm
    "CHIS": (
        "You can only reach the islands by boat, and the boat must be booked ahead. The visitor centers on the mainland do not need a booking.",
        "Boat booking needed to reach the islands",
        ALL_YEAR,
    ),
    # nps.gov/dena/planyourvisit/visiting-denali.htm
    "DENA": (
        "You can enter the park without a reservation. In summer, cars can only drive the first 15 miles of the park road. Past that you need a bus ticket.",
        "Bus ticket needed past mile 15 of the park road",
        months(5, 9),
    ),
    # nps.gov/drto/planyourvisit/directions.htm, permitsandreservations.htm
    "DRTO": (
        "You can only get here by boat or seaplane. Book the ferry or the seaplane before you go, or bring your own boat. There is no other entry reservation.",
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
        "You can drive in without a reservation in 2026 and 2027. The Logan Pass shuttle needs a $1 ticket. In 2027 it runs from July 7 to September 12.",
        "Ticket needed for the Logan Pass shuttle",
        months(7, 9),
    ),
    # nps.gov/glba/planyourvisit/directions.htm, permitsandreservations.htm
    "GLBA": (
        "You can only get here by air or sea, so book that trip first. There is no other entry reservation. Private boats need a permit from June 1 to August 31.",
        "Permit needed for private boats",
        months(6, 8),
    ),
    # nps.gov/grba/planyourvisit/lehman-caves-tours.htm
    "GRBA": (
        "You can enter the park without a reservation. You can only see Lehman Caves on a ranger tour, and everyone needs a ticket.",
        "Tour ticket needed for Lehman Caves",
        ALL_YEAR,
    ),
    # nps.gov/hale/planyourvisit/fees.htm
    "HALE": (
        "Driving to the summit for sunrise, between 3 and 7 am, needs a booking all year.",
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
    # nps.gov/katm/planyourvisit/directions.htm
    "KATM": (
        "You can enter the park without a reservation, but almost everyone arrives by small plane or boat. Book that trip before you go.",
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
    # nps.gov/maca/faqs.htm
    "MACA": (
        "You can enter the park without a reservation. You need a tour ticket to go into the cave.",
        "Tour ticket needed for the cave",
        ALL_YEAR,
    ),
    # nps.gov/meve/planyourvisit/cliff_dwelling_tours.htm
    "MEVE": (
        "You can enter the park without a reservation. Going inside the cliff dwellings, except Step House, needs a tour ticket. Tours ran from May 4 to October 21 in 2026.",
        "Tour ticket needed for the cliff dwellings",
        months(5, 10),
    ),
    # nps.gov/mora/learn/news/mount-rainier-national-park-will-not-require-timed-entry-reservations-in-2026.htm
    "MORA": (
        "You could drive in without a reservation in 2026. The 2027 rule is not out yet.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/npsa/planyourvisit/directions-transportation.htm
    "NPSA": (
        "You can enter the park without a reservation. Few flights go to American Samoa, so book yours early.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/redw/planyourvisit/redwoodpermits.htm
    "REDW": (
        "You can enter the parks without a reservation. Parking at Fern Canyon and Gold Bluffs Beach needs a free booking from May 15 to September 15. Tall Trees Grove needs one too.",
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
        "You can enter the park without a reservation. Crystal Cave tickets are sold online only, at least 36 hours ahead, when tours run.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/shen/planyourvisit/faqs-oldrag.htm
    "SHEN": (
        "You can enter the park without a reservation. Hiking Old Rag needs a ticket from March 1 to November 30.",
        "Ticket needed to hike Old Rag",
        months(3, 11),
    ),
    # nps.gov/viis/planyourvisit/directions.htm
    "VIIS": (
        "You can enter the park without a reservation. St. John has no airport, so you fly to St. Thomas and take a ferry.",
        "",
        NO_MONTHS,
    ),
    # nps.gov/wica/planyourvisit/guidedtours.htm
    "WICA": (
        "You can enter the park without a reservation. You can only see the cave on a ranger tour, and some tours can be booked ahead.",
        "Tour ticket needed for the cave",
        ALL_YEAR,
    ),
    # nps.gov/yose/planyourvisit/hdpermits.htm and the February 2026 access announcement
    "YOSE": (
        "You could drive in without a reservation in 2026. Hiking Half Dome needs a permit while the cables are up, from late May to mid-October. The 2027 entry rule is not out yet.",
        "Permit needed to hike Half Dome",
        months(5, 10),
    ),
    # nps.gov/zion/planyourvisit/angels-landing-hiking-permits.htm, zion-canyon-shuttle-system.htm
    "ZION": (
        "You can enter the park without a reservation. Hiking Angels Landing needs a permit, all year. The canyon shuttle does not need a ticket.",
        "Permit needed to hike Angels Landing",
        ALL_YEAR,
    ),
}


# Months the page never picks as best months, because of heat or storms, and why.
# Only parks where such a month would otherwise be picked. Read on nps.gov on December 26, 2026.
# "Named" = the park's site gives the months. "Summer" = it warns about summer without naming months,
# so the months come from the temperatures or dates on the same site.
HEAT = "the heat"
HURRICANES = "hurricane season"
SKIP_NOTES = {
    # Summer: nps.gov/arch/planyourvisit/safety.htm (hottest July and August, often over 100),
    # weather.htm (average highs 93 in June, 100 in July, 97 in August)
    "ARCH": (months(6, 8), HEAT, "Summer days often top 100°F, and there is little shade."),
    # Named: nps.gov/bibe/planyourvisit/weather.htm ("May through August are the hottest months")
    "BIBE": (months(5, 8), HEAT, "The park says these are its hottest months, and days by the river pass 100°F."),
    # Summer: nps.gov/cany/planyourvisit/safety.htm, weather.htm (same averages as Arches)
    "CANY": (months(6, 8), HEAT, "Summer days often top 100°F, and there is little shade."),
    # Summer: nps.gov/care/planyourvisit/safety.htm, weather.htm (average highs 87, 91 and 88)
    "CARE": (months(6, 8), HEAT, "Summer days often reach the 90s, and some pass 100°F."),
    # Named: nps.gov/cong/planyourvisit/weather.htm (June to August, often over 100)
    "CONG": (months(6, 8), HEAT, "Days often pass 100°F, and the damp air makes it feel hotter."),
    # Named: nps.gov/deva/planyourvisit/hiking.htm (best time to hike is November through March), summer.htm
    "DEVA": (months(4, 10), HEAT, "Summer heat here can be deadly. The park says November to March is the best time to hike."),
    # Named: nps.gov/grsa/planyourvisit/conditions-to-expect.htm
    "GRSA": (months(6, 8), HEAT, "The sand can reach 150°F, hot enough to burn your feet."),
    # Named: nps.gov/gumo/planyourvisit/weather.htm ("June-August are the hottest months")
    "GUMO": (months(6, 8), HEAT, "The park says these are its hottest months, and the low desert is hotter still."),
    # Named: nps.gov/jotr/planyourvisit/summer-seasonal-closures-and-restrictions.htm (49 Palms closed for heat
    # June 1 to September 30), hours.htm (summers over 100)
    "JOTR": (months(6, 9), HEAT, "Summer days pass 100°F, and the park closes the 49 Palms Oasis trail to keep hikers safe."),
    # Summer: nps.gov/pinn/planyourvisit/safety.htm (summer and early fall well above 100), weather.htm (July, August)
    "PINN": (months(6, 9), HEAT, "Days can go well above 100°F, and there is no water on the trails."),
    # Summer: nps.gov/sagu/planyourvisit/weather.htm (late spring and summer), conditions.htm (mid-90s to low 110s;
    # summer hours June 1 to September 30)
    "SAGU": (months(5, 9), HEAT, "Summer days run from the mid-90s to the low 110s. The park says to go outside only before 10 am or after 4 pm."),
    # Named: nps.gov/whsa/planyourvisit/hiking-safety-tips.htm (May through August, and no hike at 85 or above).
    # September is in too: weather.htm gives it an average high of 89, over the park's own limit.
    "WHSA": (months(5, 9), HEAT, "Days can pass 100°F. The park says not to start a hike at 85°F or hotter."),
    # Named, storms from here on: nps.gov/bisc/planyourvisit/weather.htm (June 1 to November 30)
    "BISC": (months(6, 11), HURRICANES, "Summer is also hot, with storms in the afternoon."),
    # Named: nps.gov/drto/planyourvisit/drytortugasweather.htm (June 1 to November 30); "Top 10 tips" (short notice)
    "DRTO": (months(6, 11), HURRICANES, "The park can close on short notice when a storm comes."),
    # Named: nps.gov/ever/planyourvisit/wetseason.htm (May through November, heat index over 100, daily storms),
    # weather.htm (hurricane season June 1 to November 30)
    "EVER": (
        months(5, 11),
        "the heat and storms",
        "The damp heat can feel like more than 100°F, and hurricane season runs from June to November.",
    ),
    # Not on the park's own site. nps.gov/kala/planyourvisit/safety.htm gives June to November for Hawaii, and
    # nps.gov/havo/learn/news/20260817-nr-most-of-hvnp-remains-closed.htm the 2026 closure
    "HAVO": (months(6, 11), HURRICANES, "Hurricane Lala closed the park in August 2026."),
    # Named: nps.gov/npsa/planyourvisit/weather.htm (tropical storms more common November to May)
    "NPSA": (
        [1 if m >= 11 or m <= 5 else 0 for m in range(1, 13)],
        "storm season",
        "The park says tropical storms are more common then.",
    ),
    # The park names summer only (learn/nature/weather.htm). nps.gov/buis/planyourvisit/weather.htm, for the next
    # island, gives June 1 to November 30. 2017: nps.gov/viis/learn/viis-hurricane-recovery.htm
    "VIIS": (months(6, 11), HURRICANES, "Hurricanes Irma and Maria both hit in September 2017."),
}


def best_months(code: str, p: dict) -> list[int]:
    """
    Up to three months for fewer people, as 0-11: open, with some visitors (scores 3 to 8), below the peak,
    and not left out for heat or storms. The lowest scores win. With none of those, the quietest month that
    is not left out.
    """
    skip = SKIP_NOTES[code][0] if code in SKIP_NOTES else [0] * 12
    scores = p["scores"]
    allowed = [m for m in range(12) if p["raw"][m] > 0 and not skip[m]]
    between = [m for m in allowed if 3 <= scores[m] <= 8 and scores[m] < max(scores)]
    if between:
        return sorted(sorted(between, key=lambda m: scores[m])[:3])
    return [min(allowed, key=lambda m: p["raw"][m])]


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
        "// skipMonths = months left out of the best months because of heat or storms, and why.",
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
            skip, reason, why = SKIP_NOTES[code]
            skip_part = f',skipMonths:[{", ".join(str(x) for x in skip)}],skipFor:"{reason}",skipWhy:"{why}"'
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
    """Best months, busiest month (by visits, not by rounded scores) and 2025 visits for the park pages."""
    for path in CROWD_FACTS:
        facts = json.loads(path.read_text())
        for code, p in parks.items():
            facts[code.lower()]["bestTime"] = month_ranges(best_months(code, p))
            facts[code.lower()]["peakMonth"] = MONTH_NAMES[p["raw"].index(max(p["raw"]))]
            facts[code.lower()]["visits2025"] = p["visits2025"]
        path.write_text(json.dumps(facts, indent=2, ensure_ascii=False) + "\n")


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
        help="Keep existing raw/scores; only refresh reservation notes, heat and storm notes, photos and slugs",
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

    for code, p in parks.items():
        p["permitSystem"], p["permitLabel"], p["permitMonths"] = RESERVATION_NOTES.get(code, DEFAULT_NOTE)

    apply_slugs(parks)
    write_parks(parks)
    write_crowd_facts(parks)
    with_2025 = sum(1 for p in parks.values() if p.get("visits2025", 0) > 0)
    print(f"Wrote {len(parks)} parks to {PARK_DATA} ({with_2025} with 2025 annual totals)")


if __name__ == "__main__":
    main()

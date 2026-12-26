"""
Formatting for the three model-free tools added in December 2026:
get_booking_links, get_live_conditions and find_things_to_do (plus the
find_events fallback that reuses live conditions).

Every line printed here comes from a backend field: catalog gateways and
search URLs, NPS "things to do" records, or passages copied from official
pages with their URL and read time. Nothing is ranked by opinion or invented.
"""
from __future__ import annotations

import re
from typing import Any

from .formatters import (
    WEB_BASE,
    _normalize_alert,
    _smart_truncate,
    _sort_alerts_newest_first,
    _strip_html,
)

BOOKING_NOTE = (
    "These are plain searches with the trip details filled in. They show no prices or "
    "availability, and nothing is booked."
)


def _data(resp: Any) -> Any:
    return resp.get("data", resp) if isinstance(resp, dict) else resp


# ---------- get_booking_links ----------

def _campground_links(campgrounds: Any) -> list[dict[str, Any]]:
    raw = _data(campgrounds) if campgrounds else []
    out = []
    for cg in raw if isinstance(raw, list) else []:
        if not isinstance(cg, dict) or not cg.get("reservationUrl") or not cg.get("name"):
            continue
        sites = cg.get("campsites", {}).get("totalSites") if isinstance(cg.get("campsites"), dict) else None
        try:
            sites = int(sites) if sites not in (None, "") else 0
        except (TypeError, ValueError):
            sites = 0
        out.append({"name": cg["name"], "url": cg["reservationUrl"], "sites": sites})
    return sorted(out, key=lambda c: c["sites"], reverse=True)


def _permit_links(permits: Any) -> list[dict[str, Any]]:
    raw = _data(permits) if permits else []
    out = []
    for p in raw if isinstance(raw, list) else []:
        if isinstance(p, dict) and p.get("reservationUrl") and p.get("name"):
            out.append({"name": p["name"], "url": p["reservationUrl"], "type": p.get("type") or ""})
    return out


_SEASON_OF_MONTH = {12: "winter", 1: "winter", 2: "winter", 3: "spring", 4: "spring", 5: "spring",
                    6: "summer", 7: "summer", 8: "summer", 9: "fall", 10: "fall", 11: "fall"}
_SEASON_WORD_RE = re.compile(r"\b(winter|spring|summer|fall|autumn)\b", re.I)
# How many official listings of each kind are linked one by one; the rest are
# counted, so a list is never cut off without saying so.
_MAX_OFFICIAL_LISTED = 10


def _trip_month(used: dict[str, Any]) -> int | None:
    dates = used.get("dates") or {}
    start = dates.get("start") if isinstance(dates, dict) else None
    m = re.match(r"\d{4}-(\d{2})-\d{2}", str(start or ""))
    if m:
        return int(m.group(1))
    try:
        month = int(used.get("month"))
    except (TypeError, ValueError):
        return None
    return month if 1 <= month <= 12 else None


def _mark_permit_seasons(permits: list[dict[str, Any]], month: int | None) -> list[dict[str, Any]]:
    """Permits whose Recreation.gov name says a season other than the trip's go last, marked.

    Only the listing's own name is read; a permit that names no season is never marked."""
    if month is None:
        return permits
    trip = _SEASON_OF_MONTH[month]
    for p in permits:
        named = {w.lower().replace("autumn", "fall") for w in _SEASON_WORD_RE.findall(p["name"])}
        p["otherSeason"] = bool(named) and trip not in named
    return sorted(permits, key=lambda p: p.get("otherSeason", False))


def format_booking_links(
    links_resp: dict[str, Any],
    campgrounds: Any = None,
    permits: Any = None,
    *,
    park_name: str | None = None,
) -> tuple[dict[str, Any], str]:
    data = _data(links_resp) or {}
    name = data.get("park") or park_name or "this park"
    flights = data.get("flights") or []
    lodging = data.get("lodging") or []
    cars = data.get("rentalCars") or []
    omitted = data.get("omitted") or []
    used = data.get("tripDetailsUsed") or {}
    all_camp = _campground_links(campgrounds)
    all_permit = _mark_permit_seasons(_permit_links(permits), _trip_month(used))
    camp = all_camp[:_MAX_OFFICIAL_LISTED]
    permit = all_permit[:_MAX_OFFICIAL_LISTED]

    structured = {
        "kind": "booking_links",
        "parkCode": data.get("parkCode"),
        "park": name,
        "flights": flights,
        "lodging": lodging,
        "rentalCars": cars,
        "officialReservations": {"campgrounds": camp, "permits": permit,
                                 "campgroundsNotListed": len(all_camp) - len(camp),
                                 "permitsNotListed": len(all_permit) - len(permit)},
        "omitted": omitted,
        "tripDetailsUsed": used,
    }

    lines = [f"# Booking searches for {name}"]
    details = []
    if used.get("dates"):
        details.append(f"{used['dates'].get('start')} to {used['dates'].get('end') or '?'}")
    if used.get("month") and not used.get("dates"):
        try:
            month_name = ("January February March April May June July August September October November "
                          "December").split()[int(used["month"]) - 1]
        except (TypeError, ValueError, IndexError):
            month_name = None
        if month_name:
            details.append(f"travel in {month_name} (no exact dates, so the searches open without dates)")
    if used.get("adults"):
        details.append(f"{used['adults']} adult{'s' if used['adults'] != 1 else ''}")
    if used.get("children"):
        details.append(f"{used['children']} child{'ren' if used['children'] != 1 else ''}")
    if used.get("departureCity"):
        details.append(f"from {used['departureCity']}")
    lines.append(
        "Filled in with: " + ", ".join(details) + "." if details
        else "No dates, travelers or departure city were given, so the searches open without them."
    )
    if data.get("accessNote"):
        lines.append(f"_{data['accessNote']}_")

    if camp or permit:
        lines.append("\n## Official reservations (Recreation.gov)")
        for c in camp:
            lines.append(f"- [{c['name']}]({c['url']})")
        if len(all_camp) > len(camp):
            n = len(all_camp) - len(camp)
            lines.append(f"- {n} more {'campground' if n == 1 else 'campgrounds'} on Recreation.gov with fewer listed sites, "
                         f"not listed here.")
        timed = any(p["type"].lower() in ("timed entry", "timed-entry") for p in permit)
        for p in permit:
            if p.get("otherSeason"):
                label = "its name gives a different season from your trip"
            elif p["type"].lower() in ("timed entry", "timed-entry"):
                label = "check whether it is needed for your dates"
            else:
                label = "details"
            lines.append(f"- [{p['name']}]({p['url']}) ({label})")
        if len(all_permit) > len(permit):
            n = len(all_permit) - len(permit)
            lines.append(f"- {n} more permit {'listing' if n == 1 else 'listings'} on Recreation.gov not listed here.")
        if timed:
            lines.append("Recreation.gov listing a timed-entry system does not confirm it applies to your dates.")

    if flights:
        lines.append("\n## Flights")
        for f in flights:
            if not f.get("searchUrl"):
                continue
            role = "main gateway" if f.get("role") == "primary" else "alternative"
            extra = f" {f['note']}" if f.get("note") else ""
            lines.append(f"- [{f.get('airportName') or f.get('airportCode')} ({f.get('airportCode')})]({f['searchUrl']}) — {role}.{extra}")
        if any(f.get("departureCity") == "not_given" for f in flights):
            lines.append("No departure city was given, so each flight search starts from the traveler's own location, which they can change on Google Flights.")
    if lodging:
        lines.append("\n## Places to stay")
        for l in lodging:
            links = [f"[Booking.com]({l['searchUrl']})"] if l.get("searchUrl") else []
            if l.get("airbnbSearchUrl"):
                links.append(f"[Airbnb]({l['airbnbSearchUrl']})")
            if links:
                side = f" ({l['side']})" if l.get("side") else ""
                lines.append(f"- {l.get('place')}{side}: " + " · ".join(links))
    if cars:
        lines.append("\n## Rental cars")
        for c in cars:
            if c.get("searchUrl"):
                lines.append(f"- [{c.get('airportName') or c.get('airportCode')} ({c.get('airportCode')})]({c['searchUrl']})")

    reasons = {
        "traveler_driving_own_vehicle": "they are driving their own vehicle",
        "traveler_said_no_rental_car": "they said they do not need one",
        "not_needed_for_this_park": "the park is reached without one",
        "lodging_already_booked": "lodging is already booked",
        "traveler_camping": "they are camping",
        "no_seasonal_service_for_travel_month": "it has no scheduled service that month",
    }
    skipped = []
    for o in omitted:
        why = reasons.get(o.get("reason"), "")
        what = {"flights": "Flights", "lodging": "Hotel search", "rental_car": "Rental cars"}.get(o.get("category"), o.get("category"))
        if o.get("airportCode"):
            what = f"Flights to {o['airportCode']}"
        skipped.append(f"{what} left out because {why}." if why else f"{what} left out.")
    if skipped:
        lines.append("\n" + " ".join(skipped))
    lines.append(f"\n{BOOKING_NOTE}")
    return structured, "\n".join(lines)


# ---------- get_live_conditions ----------

TOPIC_LABELS = {
    "roads": "Roads",
    "parking": "Parking",
    "trail_conditions": "Trails",
    "vehicle_restrictions": "Vehicle limits",
    "alerts_closures": "Closures",
    "events": "Programs and events",
}


def format_live_conditions(
    resp: dict[str, Any], *, nps_alerts: list[str | dict[str, Any]] | None = None,
    alerts_failed: bool = False,
) -> tuple[dict[str, Any], str]:
    data = _data(resp) or {}
    park = (data.get("park") or {}).get("name") or "this park"
    findings = data.get("findings") or []
    topics = data.get("topics") or []
    structured = {
        "kind": "live_conditions",
        "park": data.get("park"),
        "question": data.get("question"),
        "checkedAt": data.get("checkedAt"),
        "topics": topics,
        "findings": findings,
        "npsAlerts": [a for a in (nps_alerts or []) if isinstance(a, dict)],
    }
    lines = [f"# Current conditions: {park}"]
    if nps_alerts:
        lines.append("\n## NPS alerts")
        lines.extend(f"- {_alert_line(a)}" for a in nps_alerts)
    elif alerts_failed:
        lines.append("\nThe NPS alerts check failed just now, so alerts and closures are unknown.")
    if findings:
        lines.append("\n## From the park's official pages")
        for f in findings:
            label = TOPIC_LABELS.get(f.get("topic"), "Conditions")
            title = f.get("title") or f.get("url")
            lines.append(f"\n**{label}** — [{_smart_truncate(_strip_html(title), 90)}]({f.get('url')}), read {f.get('observedAt')}")
            lines.append(f"> {_strip_html(str(f.get('excerpt') or ''))}")
    missing = [TOPIC_LABELS.get(t, t) for t in topics if not any(f.get("topic") == t for f in findings)]
    if not findings:
        lines.append(
            "\nNo official page with a current statement on this was found just now. That means "
            "unknown, not open or closed. Check the park's conditions page on nps.gov before going."
        )
    elif missing:
        lines.append(f"\nNothing official was found for: {', '.join(missing)}. Treat those as unknown.")
    lines.append(
        "\n_Passages are quoted from the pages as read at the time shown; parks update them "
        "without notice. Quote them as written, with the link._"
    )
    return structured, "\n".join(lines)


def _alert_line(alert: str | dict[str, Any]) -> str:
    """One NPS alert: its title (linked), when NPS posted it, and the same
    possibly-outdated caveat get_park_details shows."""
    if isinstance(alert, str):
        return alert
    title = alert.get("title") or "Alert"
    head = f"[{title}]({alert['url']})" if alert.get("url") else title
    if alert.get("staleCaveat"):
        return f"{head} — {alert['staleCaveat']}"
    if alert.get("postedLabel"):
        return f"{head} — posted {alert['postedLabel']}"
    return head


def alert_titles(alerts_resp: Any, limit: int = 5, *, park_code: str = "", today: Any = None) -> list[dict[str, Any]]:
    """NPS alerts normalized exactly as get_park_details does (posted date and
    the possibly-outdated caveat), newest first."""
    raw = _data(alerts_resp) if alerts_resp else []
    if isinstance(raw, dict):
        raw = raw.get("alerts") or []
    out = [
        _normalize_alert(a, park_code=park_code, today=today)
        for a in (raw if isinstance(raw, list) else [])
        if isinstance(a, dict) and a.get("title")
    ]
    return _sort_alerts_newest_first(out)[:limit]


# ---------- find_things_to_do ----------
#
# Two NPS sources for one park: the things-to-do records (activities with a
# duration, season and reservation note) and the places records (named lakes,
# trailheads, viewpoints). What an entry is comes from NPS's own fields, never
# from guessing at its description:
#   a hike      = a place with NPS's "Trailhead" amenity or "hiking" tag, or a
#                 things-to-do record with NPS's "Hiking" activity;
#   accessible  = a place with NPS's "Wheelchair Accessible" amenity;
#   length      = NPS's duration field.
# Difficulty is not judged here: NPS's description is shown as written, so the
# assistant and the traveler can read it. Other words in a query are matched
# against NPS titles, activity names, tags and amenities, never descriptions.

_DURATION_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:-|–|to)?\s*(\d+(?:\.\d+)?)?\s*(minute|min|hour|hr|day)", re.I)
# Words that ask for something short or gentle. They only change the order
# (shortest NPS duration first); nothing is labeled easy.
_SHORT_WORDS = {"easy", "short", "quick", "easier", "beginner", "kids", "kid", "family", "families", "gentle"}
_ACCESSIBLE_WORDS = {"accessible", "wheelchair", "stroller", "ada"}
_HIKE_WORDS = {"hike", "hikes", "hiking", "trail", "trails", "trek", "walk", "walks", "walking", "stroll"}
_FILLER = {"best", "good", "great", "things", "thing", "to", "do", "in", "at", "the", "a", "an", "for", "with",
           "near", "park", "national", "and", "or", "of", "some", "any", "top", "fun", "what", "are", "me",
           "show", "list", "find", "recommend", "options", "ideas"}
# The traveler's word and the forms NPS uses for it in names and labels
# ("waterfalls" -> "Alberta Falls"). Matched in titles, activities, tags and
# amenities only, never in descriptions.
_NAME_FORMS = {
    "waterfall": ("waterfall", "falls", "fall", "cascade"),
    "lake": ("lake", "pond", "lakes"),
    "view": ("view", "overlook", "viewpoint", "vista", "point"),
    "overlook": ("overlook", "viewpoint", "vista", "point", "view"),
    "viewpoint": ("viewpoint", "overlook", "vista", "point", "view"),
    "drive": ("drive", "driving", "road", "scenic driving"),
    "scenic": ("scenic",),
    "star": ("astronomy", "stargazing", "night sky", "star"),
    "stargazing": ("astronomy", "stargazing", "night sky", "star"),
    "bike": ("biking", "bicycl", "bike"),
    "biking": ("biking", "bicycl", "bike"),
    "kayak": ("paddl", "kayak", "canoe", "boating"),
    "paddling": ("paddl", "kayak", "canoe", "boating"),
    "paddle": ("paddl", "kayak", "canoe", "boating"),
    "kayaking": ("paddl", "kayak", "canoe", "boating"),
    "canoe": ("paddl", "kayak", "canoe", "boating"),
    "canoeing": ("paddl", "kayak", "canoe", "boating"),
    "boating": ("paddl", "kayak", "canoe", "boating"),
    "bicycling": ("biking", "bicycl", "bike"),
    "cycling": ("biking", "bicycl", "bike", "cycling"),
    "stars": ("astronomy", "stargazing", "night sky", "star"),
    "astronomy": ("astronomy", "stargazing", "night sky", "star"),
    "birds": ("birdwatching", "birding", "bird"),
    "bird": ("birdwatching", "birding", "bird"),
    "birding": ("birdwatching", "birding", "bird"),
    "snowshoe": ("snowshoe",),
    "snowshoeing": ("snowshoe",),
    "ski": ("ski",),
    "skiing": ("ski",),
}
_HIKE_TAGS = {"hiking", "hike", "hikes", "trail", "trails", "day hike", "day hiking"}
_HIKE_ACTIVITIES = {"hiking", "walking", "front-country hiking", "backcountry hiking"}
_SHOWN_AMENITIES = {"trailhead", "wheelchair accessible"}
# NPS places that are services, not things to do: an NPS "Bus/Shuttle Stop"
# amenity; an NPS "picnic area", "parking lot" or "ev charging" tag; or a place
# NPS names a picnic area, an FAQ page, a parking area or an EV charging station.
# Left out unless the traveler's own words ask for them. A place NPS lists as a
# hike is never one (see _is_service).
_SERVICE_AMENITIES = {"bus/shuttle stop"}
_SERVICE_NAME_RE = re.compile(
    r"(\b(picnic area|frequently asked questions|parking lot|ev charging|charging station)\b"
    r"|\bparking( area| lot)?$)", re.I)
_SERVICE_ASK_WORDS = {"shuttle", "shuttles", "bus", "picnic", "picnics", "faq", "faqs", "questions",
                      "parking", "charging", "charger", "chargers", "ev", "electric"}
# Another NPS site named as a place inside this one (Fort Raleigh National
# Historic Site at Cape Hatteras): NPS's own unit designations.
_NPS_UNIT_RE = re.compile(
    r"\bNational (Park|Monument|Historic(al)? (Site|Park)|Seashore|Lakeshore|Memorial|Battlefield( Park| Site)?|"
    r"Military Park|Preserve|Recreation Area|Reserve|Scenic (River|Trail)|Historic Trail|Parkway)\b")
# The one word filter, kept narrow on purpose: on easy, short, kids or timed
# searches, an entry whose own NPS description rates it harder than easy
# (strenuous, steep, difficult, challenging, or moderate as a difficulty, not
# moderate weather) is left out, and the answer says how many were left out.
# NPS has no difficulty field, so its own wording is the only signal.
_HARD_WORD_RE = re.compile(
    r"(?<!not )(?<!n't )(?<!not too )(?<!not very )(?<!not overly )"
    r"(?:\b(?:strenuous|steep|difficult|challenging)\b"
    r"|\bmoderate(?:ly)?\b(?!\s+(?:temperatures?|weather|climate|winds?|rain(?:fall)?|snow(?:fall)?|"
    r"crowds?|traffic|pace|prices?|fees?|amounts?|numbers?)))",
    re.I)


def duration_hours(value: str | None) -> float | None:
    """Upper end of an NPS duration ("1-2 Hours" -> 2.0, "30-45 Minutes" -> 0.75)."""
    m = _DURATION_RE.search(value or "")
    if not m:
        return None
    high = float(m.group(2) or m.group(1))
    unit = m.group(3).lower()
    return high / 60 if unit.startswith("min") else high * 24 if unit.startswith("day") else high


def duration_label(value: str | None) -> str | None:
    """NPS duration in plain words: "2-2 Hours" -> "2 hours", "1-2 Hours" -> "1–2 hours"."""
    m = _DURATION_RE.search(value or "")
    if not m:
        return None
    low, high = m.group(1), m.group(2) or m.group(1)
    unit = m.group(3).lower()
    word = "minute" if unit.startswith("min") else "day" if unit.startswith("day") else "hour"
    num = (lambda x: x[:-2] if x.endswith(".0") else x)
    low, high = num(low), num(high)
    span = low if float(low) == float(high) else f"{low}–{high}"
    plural = "" if span == "1" else "s"
    return f"{span} {word}{plural}"


def _query_parts(query: str | None) -> dict[str, Any]:
    words = re.findall(r"[a-z]+", (query or "").lower())
    return {
        "hikes": any(w in _HIKE_WORDS for w in words),
        "shortFirst": any(w in _SHORT_WORDS for w in words),
        "accessibleOnly": any(w in _ACCESSIBLE_WORDS for w in words),
        # The traveler's other words, matched against NPS names and labels.
        "terms": list(dict.fromkeys(
            w for w in words
            if w not in _FILLER and w not in _SHORT_WORDS and w not in _ACCESSIBLE_WORDS
            and w not in _HIKE_WORDS and len(w) > 2
        )),
    }


def _labels(values: Any, key: str | None = None) -> list[str]:
    out = []
    for v in values or []:
        if key and isinstance(v, dict):
            v = v.get(key)
        if isinstance(v, str) and v.strip():
            out.append(v.strip())
    return out


def _first_sentence(text: str, limit: int = 160) -> str:
    clean = _strip_html(text or "")
    m = re.match(r"(.+?[.!?])(?:\s|$)", clean)
    return _smart_truncate(m.group(1) if m else clean, limit)


def _has_coordinates(record: dict[str, Any]) -> bool:
    """Whether NPS gives the record a map position (latitude and longitude).

    A record with none (a park-wide hiking guide, a webcam, a podcast, a video
    tour) is not a place to go, so it is listed after the places that have one."""
    try:
        lat = float(str(record.get("latitude") or "").strip())
        lon = float(str(record.get("longitude") or "").strip())
    except ValueError:
        return False
    return not (lat == 0 and lon == 0)


def _candidates(things: list[Any], places: list[Any]) -> list[dict[str, Any]]:
    """Both NPS sources as one list. A place that a things-to-do record already
    names (Holzwarth Historic Site) is left out, and the stops NPS lists one by
    one along a self-guided walk ("Big Trees Loop - ...") are one entry."""
    out: list[dict[str, Any]] = []
    for item in things:
        if not isinstance(item, dict) or not item.get("title"):
            continue
        title = _strip_html(item["title"])
        acts = _labels(item.get("activities"), "name")
        tags = _labels(item.get("tags"))
        out.append({
            "source": "things_to_do", "raw": item, "title": title,
            "activities": acts, "tags": tags, "amenities": [],
            "hike": any(a.lower() in _HIKE_ACTIVITIES for a in acts),
            "accessible": False,
            "trailhead": False,
            "hours": duration_hours(item.get("duration")),
            "stops": 1,
            "parkWide": not _has_coordinates(item),
        })
    prefixes: dict[str, int] = {}
    for place in places:
        if isinstance(place, dict) and " - " in str(place.get("title") or ""):
            key = _strip_html(place["title"]).split(" - ", 1)[0].strip().lower()
            prefixes[key] = prefixes.get(key, 0) + 1
    grouped: dict[str, dict[str, Any]] = {}
    for place in places:
        if not isinstance(place, dict) or not place.get("title"):
            continue
        title = _strip_html(place["title"])
        prefix = title.split(" - ", 1)[0].strip() if " - " in title else ""
        tags = _labels(place.get("tags"))
        amenities = _labels(place.get("amenities"))
        if prefix and prefixes.get(prefix.lower(), 0) >= 2:
            group = grouped.get(prefix.lower())
            if group:
                group["stops"] += 1
                group["tags"] = list(dict.fromkeys(group["tags"] + tags))
                group["hike"] = group["hike"] or any(t.lower() in _HIKE_TAGS for t in tags)
                continue
            title = prefix
        low = title.lower()
        amen_low = {a.lower() for a in amenities}
        named_by = next((c for c in out if c["source"] == "things_to_do"
                         and (low == c["title"].lower() or low in c["title"].lower())), None)
        if named_by is not None:
            # The things-to-do record stands for this place; keep what NPS's place
            # record says about it (trailhead, wheelchair accessible, hiking tag).
            named_by["trailhead"] = named_by["trailhead"] or "trailhead" in amen_low
            named_by["accessible"] = named_by["accessible"] or "wheelchair accessible" in amen_low
            named_by["hike"] = named_by["hike"] or "trailhead" in amen_low or any(t.lower() in _HIKE_TAGS for t in tags)
            named_by["amenities"] = list(dict.fromkeys(named_by["amenities"] + amenities))
            continue
        cand = {
            "source": "places", "raw": place, "title": title,
            "activities": [], "tags": tags, "amenities": amenities,
            "trailhead": "trailhead" in amen_low,
            "hike": "trailhead" in amen_low or any(t.lower() in _HIKE_TAGS for t in tags),
            "accessible": "wheelchair accessible" in amen_low,
            "hours": None,
            "stops": 1,
            "parkWide": not _has_coordinates(place),
        }
        if prefix and prefixes.get(prefix.lower(), 0) >= 2:
            grouped[prefix.lower()] = cand
        out.append(cand)
    return out


def _term_hit(cand: dict[str, Any], term: str) -> int:
    """Where the traveler's word appears: 2 in the NPS title or activity name,
    1 only in an NPS tag or amenity, 0 nowhere."""
    stem = term[:-1] if term.endswith("s") and len(term) > 4 else term
    forms = _NAME_FORMS.get(term) or _NAME_FORMS.get(stem) or (stem,)

    def found(texts: list[str]) -> bool:
        text = " ".join(texts).lower()
        return any(re.search(rf"\b{re.escape(f)}", text) for f in forms)

    if found([cand["title"], *cand["activities"]]):
        return 2
    return 1 if found([*cand["tags"], *cand["amenities"]]) else 0


def _is_service(cand: dict[str, Any]) -> bool:
    # A place NPS lists with a trailhead or a hiking tag (Sprague Lake and the
    # Colorado River Trailhead, both also tagged "picnic area") is a place to
    # walk, so it is never left out as a service.
    if cand["source"] != "places" or cand["hike"]:
        return False
    if any(a.lower() in _SERVICE_AMENITIES for a in cand["amenities"]):
        return True
    return bool(_SERVICE_NAME_RE.search(cand["title"]) or any(_SERVICE_NAME_RE.search(t) for t in cand["tags"]))


def _other_nps_site(cand: dict[str, Any], park_name: str | None) -> bool:
    if cand["source"] != "places" or not _NPS_UNIT_RE.search(cand["title"]):
        return False
    # A facility of this park that carries its name ("Olympic National Park
    # Visitor Center") is this park's own place.
    own = (park_name or "").strip().lower()
    return not own or own not in cand["title"].strip().lower()


def _shown_description(cand: dict[str, Any]) -> str:
    raw = cand["raw"]
    if cand["source"] == "places":
        return _strip_html(raw.get("listingDescription") or raw.get("bodyText") or "")
    return _strip_html(raw.get("shortDescription") or "")


def _needs_reservation(cand: dict[str, Any]) -> bool:
    return cand["source"] == "things_to_do" and \
        str(cand["raw"].get("isReservationRequired")).strip().lower() == "true"


def _named_in_alert(title: str, alerts: list[dict[str, Any]] | None) -> dict[str, Any] | None:
    """An NPS alert whose own title or text names this place."""
    name = re.sub(r"\s+(trailhead|trail head|area|parking area)$", "", title.strip(), flags=re.I)
    if len(name) < 4:
        return None
    pattern = re.compile(rf"\b{re.escape(name)}\b", re.I)
    for alert in alerts or []:
        text = " ".join([str(alert.get("title") or ""), str(alert.get("description") or "")])
        if pattern.search(text):
            return alert
    return None


def select_things_to_do(
    items: list[dict[str, Any]], *, query: str | None, max_hours: float | None, limit: int,
    places: list[dict[str, Any]] | None = None, alerts: list[dict[str, Any]] | None = None,
    park_name: str | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Matching entries in the order shown. Each is the candidate dict (title,
    source, raw record, NPS flags, hours, alert)."""
    q = _query_parts(query)
    words = set(re.findall(r"[a-z]+", (query or "").lower()))
    wants_services = bool(words & _SERVICE_ASK_WORDS)
    gentle = q["shortFirst"] or max_hours is not None
    left_out = {"services": 0, "otherSites": 0, "hardWords": 0, "tagOnly": 0}
    scored = []
    for index, cand in enumerate(_candidates(items, places or [])):
        hours = cand["hours"]
        if max_hours is not None and hours is not None and hours > max_hours:
            continue
        if q["hikes"] and not cand["hike"]:
            continue
        if q["accessibleOnly"] and not cand["accessible"]:
            continue
        hits = [_term_hit(cand, t) for t in q["terms"]]
        if q["terms"] and not any(hits):
            continue
        if not wants_services and _is_service(cand):
            left_out["services"] += 1
            continue
        if _other_nps_site(cand, park_name):
            left_out["otherSites"] += 1
            continue
        if gentle and _HARD_WORD_RE.search(_shown_description(cand)):
            left_out["hardWords"] += 1
            continue
        cand = {**cand, "alert": _named_in_alert(cand["title"], alerts),
                "reservation": _needs_reservation(cand)}
        scored.append((cand, sum(1 for h in hits if h), max(hits, default=0), index))

    # When some entries carry the traveler's word in their NPS name or activity,
    # entries that only carry it in a tag (the stops along a self-guided cave
    # tour tagged "cave tour") are left out instead of filling the list.
    if q["terms"] and any(strength == 2 for _, _, strength, _ in scored):
        before = len(scored)
        scored = [row for row in scored if row[2] == 2]
        left_out["tagOnly"] = before - len(scored)

    def order(row: tuple[dict[str, Any], int, int, int]) -> tuple:
        cand, hits, _strength, index = row
        if gentle:
            # Things NPS says need a reservation or permit go after the rest,
            # before anything else; then the traveler's words; then NPS durations, shortest first; then places NPS marks
            # wheelchair accessible; then trailheads; then NPS order.
            return (cand["reservation"], cand["parkWide"], -hits, cand["hours"] is None, cand["hours"] or 0,
                    not cand["accessible"], not cand["trailhead"], index)
        # Records NPS gives no map position (park-wide guides, webcams, videos)
        # come after the places that have one.
        return (cand["parkWide"], -hits, not (cand["trailhead"] or cand["hours"] is not None), index)

    # With no entry carrying the words in its name or activity, the ones kept
    # only carry them in a tag: the answer says so instead of passing them off
    # as matches.
    tag_only_matches = bool(q["terms"]) and bool(scored) and all(row[2] == 1 for row in scored)
    scored.sort(key=order)
    chosen = [row[0] for row in scored[:limit]]
    applied = {
        "terms": q["terms"], "hikesOnly": q["hikes"], "shortFirst": q["shortFirst"],
        "accessibleOnly": q["accessibleOnly"], "maxHours": max_hours,
        "withDuration": sum(1 for c in chosen if c["hours"] is not None),
        "accessibleListed": sum(1 for c in chosen if c["accessible"]),
        "reservationLast": gentle,
        "leftOut": left_out,
        "tagOnlyMatches": tag_only_matches,
        "asksForTours": any(t.startswith("tour") for t in q["terms"]),
    }
    return chosen, applied


def _park_name_from_records(items: list[Any], park_code: str) -> str | None:
    """The park's full name as NPS gives it in the records' relatedParks."""
    code = park_code.lower()
    for item in items:
        for park in (item.get("relatedParks") or []) if isinstance(item, dict) else []:
            if isinstance(park, dict) and str(park.get("parkCode", "")).lower() == code and park.get("fullName"):
                return str(park["fullName"]).strip()
    return None


def _entry(cand: dict[str, Any]) -> dict[str, Any]:
    raw = cand["raw"]
    alert = cand.get("alert")
    common = {
        "title": cand["title"],
        "npsTrailhead": cand["trailhead"],
        "npsWheelchairAccessible": cand["accessible"],
        "npsStops": cand["stops"] if cand["stops"] > 1 else None,
        "npsParkWide": cand.get("parkWide", False),
        "alert": {"title": alert.get("title"), "url": alert.get("url"), "postedLabel": alert.get("postedLabel"),
                  "staleCaveat": alert.get("staleCaveat")} if alert else None,
        "url": raw.get("url") or None,
    }
    if cand["source"] == "places":
        return {
            **common,
            "source": "nps_places",
            "description": _smart_truncate(_strip_html(raw.get("listingDescription") or raw.get("bodyText") or ""), 320),
            "duration": None, "activities": [], "season": [],
            "amenities": [a for a in cand["amenities"] if a.lower() in _SHOWN_AMENITIES],
            "reservationRequired": None, "reservationNote": None, "feesApply": None,
        }
    season = raw.get("season") or []
    reserve = str(raw.get("isReservationRequired")).strip().lower() == "true"
    return {
        **common,
        "source": "nps_things_to_do",
        "description": _smart_truncate(_strip_html(raw.get("shortDescription") or ""), 320),
        "duration": duration_label(raw.get("duration")),
        "activities": cand["activities"][:4],
        "season": season if isinstance(season, list) else [],
        "amenities": [],
        "reservationRequired": reserve,
        "reservationNote": (_first_sentence(raw.get("reservationDescription") or "", 200) or None) if reserve else None,
        "feesApply": str(raw.get("doFeesApply")).strip().lower() == "true",
    }


def format_things_to_do(
    resp: dict[str, Any], *, park_code: str, park_name: str | None, query: str | None,
    max_hours: float | None, limit: int, alerts: list[dict[str, Any]] | None = None,
) -> tuple[dict[str, Any], str]:
    raw = _data(resp)
    items = raw if isinstance(raw, list) else []
    places = resp.get("places") if isinstance(resp, dict) and isinstance(resp.get("places"), list) else []
    # The backend says whether it read the park's whole places list; when it could
    # not, an empty answer must not claim NPS has nothing.
    places_checked = isinstance(resp, dict) and resp.get("placesComplete") is True
    name = park_name or _park_name_from_records(items, park_code) or _park_name_from_records(places, park_code) \
        or park_code.upper()
    chosen, applied = select_things_to_do(items, query=query, max_hours=max_hours, limit=limit, places=places,
                                          alerts=alerts, park_name=None if name == park_code.upper() else name)
    entries = [_entry(c) for c in chosen]

    lines = [f"# Things to do at {name}"]
    sources = f"{len(items)} NPS things-to-do records"
    if places:
        sources += f" and {len(places)} NPS places"
    if query:
        lines.append(f"Matching '{query}' in {sources} for this park.")
    if applied["hikesOnly"]:
        lines.append("Hikes are the places NPS lists with a trailhead or a hiking tag, and the things to do NPS "
                     "lists under Hiking.")
    if applied["accessibleOnly"]:
        lines.append("Only places NPS marks wheelchair accessible are listed.")
    if applied["shortFirst"]:
        lines.append("NPS gives no difficulty ratings. Entries with an NPS duration come first, shortest first, then "
                     "places NPS marks wheelchair accessible. Each description is NPS's own, so read it to judge "
                     "how hard a walk is.")
    if max_hours is not None:
        lines.append(f"Entries whose NPS duration is over {max_hours:g} hours are left out; entries with no "
                     f"listed duration are kept, so check their length on the NPS page.")
    if applied["reservationLast"] and any(c.get("reservation") for c in chosen):
        lines.append("Things NPS says need a reservation or permit are listed after the rest.")
    if applied.get("tagOnlyMatches") and entries:
        lines.append(f"No NPS place name or activity at this park mentions '{query}'; the entries below only carry "
                     f"those words in an NPS tag, so they may be loose matches.")
    out = applied["leftOut"]
    if out["hardWords"]:
        n = out["hardWords"]
        lines.append(f"Left out {n} {'entry' if n == 1 else 'entries'} whose NPS description calls "
                     f"{'it' if n == 1 else 'them'} moderate, difficult, challenging, strenuous or steep, because "
                     f"this search asked for short or gentle walks or gave a time limit.")
    if out["tagOnly"]:
        n = out["tagOnly"]
        lines.append(f"Left out {n} more NPS {'place' if n == 1 else 'places'} that only carry those words in an "
                     f"NPS tag, not in the name.")
    if out["services"]:
        n = out["services"]
        lines.append(f"Left out {n} NPS {'place' if n == 1 else 'places'} that {'is a' if n == 1 else 'are'} "
                     f"shuttle stop, picnic area, parking area, EV charger or FAQ page.")
    if out["otherSites"]:
        n = out["otherSites"]
        lines.append(f"Left out {n} NPS {'place' if n == 1 else 'places'} named as a separate NPS site.")
    # One reservation note NPS repeats on several records is shown once.
    notes = [e["reservationNote"] for e in entries if e.get("reservationNote")]
    repeated = {n for n in notes if notes.count(n) > 1}
    for note in sorted(repeated):
        n = notes.count(note)
        lines.append(f"NPS marks {n} of these as needing a reservation, with the same note: \"{note}\"")

    for e in entries:
        title = f"[{e['title']}]({e['url']})" if e["url"] else e["title"]
        facts = [f for f in (
            e["duration"],
            ", ".join(e["activities"][:3]) if e["activities"] else None,
            ", ".join(e["amenities"]) if e["amenities"] else None,
            f"{e['npsStops']} stops listed by NPS" if e.get("npsStops") else None,
            "park-wide, NPS gives no single location" if e.get("npsParkWide") else None,
            ("Season: " + ", ".join(e["season"])) if e["season"] else None,
            None if e.get("reservationNote") in repeated else (
                f"reservation: {e['reservationNote']}" if e.get("reservationNote")
                else "reservation required" if e.get("reservationRequired") else None),
            "fees apply" if e.get("feesApply") else None,
        ) if f]
        lines.append(f"\n**{title}**" + (f" — {'; '.join(facts)}" if facts else ""))
        if e["alert"]:
            a = e["alert"]
            alert_title = f"[{a['title']}]({a['url']})" if a.get("url") else a["title"]
            when = f" ({a['staleCaveat']})" if a.get("staleCaveat") else (
                f" (posted {a['postedLabel']})" if a.get("postedLabel") else "")
            lines.append(f"NPS alert naming it: {alert_title}{when}")
        if e["description"]:
            lines.append(e["description"])

    if not places_checked and (query or not entries):
        lines.append("\nNPS places (named trails, lakes and viewpoints) could not be read just now, so named trails "
                     "may be missing here; asking again later may find them.")
    if not entries:
        what = f"'{query}'" if query else "that"
        if query and (items or places):
            lead = "Nothing in the NPS records read for this park" if not places_checked else \
                "Nothing in the NPS records for this park"
            lines.append(f"\n{lead} is listed as {what}.")
        elif items or places:
            lines.append("\nNo NPS record for this park fits that time limit.")
        elif places_checked:
            lines.append("\nNPS lists no things-to-do records or places for this park.")
        else:
            lines.append("\nNPS lists no things-to-do records for this park.")
    if applied.get("asksForTours") and (not entries or applied.get("tagOnlyMatches")):
        lines.append("NPS lists most guided and ranger-led tours as scheduled events, not as things to do, so "
                     "find_events may show them with dates.")
    lines.append(
        f"\n_From NPS things-to-do and places records via TrailVerse (cached; can be several days old). Whether a "
        f"trail or road is open today is not in these records: get_live_conditions checks the park's own pages._\n\n"
        f"More on [TrailVerse]({WEB_BASE}/parks/{park_code})"
    )
    structured = {"kind": "things_to_do", "parkCode": park_code, "park": name, "query": query,
                  "applied": applied, "totalListed": len(items), "placesListed": len(places),
                  "placesChecked": places_checked, "items": entries}
    return structured, "\n".join(lines)

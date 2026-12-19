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
    camp = _campground_links(campgrounds)[:5]
    permit = _permit_links(permits)[:5]

    structured = {
        "kind": "booking_links",
        "parkCode": data.get("parkCode"),
        "park": name,
        "flights": flights,
        "lodging": lodging,
        "rentalCars": cars,
        "officialReservations": {"campgrounds": camp, "permits": permit},
        "omitted": omitted,
        "tripDetailsUsed": used,
    }

    lines = [f"# Booking searches for {name}"]
    details = []
    if used.get("dates"):
        details.append(f"{used['dates'].get('start')} to {used['dates'].get('end') or '?'}")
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
        timed = any(p["type"].lower() in ("timed entry", "timed-entry") for p in permit)
        for p in permit:
            label = "check whether it is needed for your dates" if p["type"].lower() in ("timed entry", "timed-entry") else "details"
            lines.append(f"- [{p['name']}]({p['url']}) ({label})")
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
    resp: dict[str, Any], *, nps_alerts: list[str | dict[str, Any]] | None = None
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
    if findings:
        lines.append("\n## From the park's official pages")
        for f in findings:
            label = TOPIC_LABELS.get(f.get("topic"), "Conditions")
            title = f.get("title") or f.get("url")
            lines.append(f"\n**{label}** — [{_smart_truncate(_strip_html(title), 90)}]({f.get('url')}), read {f.get('observedAt')}")
            lines.append(f"> {f.get('excerpt')}")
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
# duration, season and reservation flag) and the places records (named lakes,
# trailheads, viewpoints), which hold most named trails. A result is a "real"
# match only when the asked-for kind is in its title, activities, tags or
# amenities; a word that only turns up in a description is a passing mention.

_DURATION_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:-|–|to)?\s*(\d+(?:\.\d+)?)?\s*(minute|min|hour|hr|day)", re.I)
_SHORT_WORDS = {"easy", "short", "quick", "easier", "beginner", "kids", "kid", "family", "families",
                "accessible", "stroller", "wheelchair", "flat"}
_SYNONYMS = {
    "hike": "hiking", "hikes": "hiking", "hiking": "hiking", "trail": "hiking", "trails": "hiking",
    "walk": "walking", "walks": "walking", "stroll": "walking",
    "view": "viewpoint", "views": "viewpoint", "viewpoints": "viewpoint", "overlook": "viewpoint",
    "overlooks": "viewpoint", "scenic": "scenic", "drive": "driving", "drives": "driving",
    "tour": "tour", "tours": "tour", "waterfall": "waterfall", "waterfalls": "waterfall",
    "lake": "lake", "lakes": "lake", "bike": "biking", "biking": "biking", "paddle": "paddling",
    "kayak": "paddling", "kayaking": "paddling", "star": "astronomy", "stars": "astronomy",
    "stargazing": "astronomy", "wildlife": "wildlife", "birds": "birding", "birding": "birding",
    "snowshoe": "snowshoeing", "snowshoeing": "snowshoeing", "ski": "skiing", "skiing": "skiing",
}
# What each kind looks like in NPS text (matched at word starts, so "hik" finds hike/hiking/hikers).
_TERM_FORMS = {
    "hiking": ("hik", "trail", "trailhead"),
    "walking": ("walk", "stroll", "nature trail", "boardwalk", "loop"),
    "viewpoint": ("viewpoint", "overlook", "vista", "view"),
    "scenic": ("scenic",),
    "driving": ("drive", "driving", "road"),
    "tour": ("tour",),
    "waterfall": ("waterfall", "falls", "cascade"),
    "lake": ("lake",),
    "biking": ("bik", "bicycl", "cycling"),
    "paddling": ("paddl", "kayak", "canoe"),
    "astronomy": ("astronom", "star", "night sky"),
    "wildlife": ("wildlife",),
    "birding": ("bird",),
    "snowshoeing": ("snowsho",),
    "skiing": ("ski",),
}
_FILLER = {"best", "good", "great", "things", "thing", "to", "do", "in", "at", "the", "a", "an", "for", "with",
           "near", "park", "national", "and", "or", "of", "some", "any", "top", "fun", "what", "are", "me",
           "show", "list", "find", "recommend", "options", "ideas"}
# Places that are services, not things to do (entrances, offices, transit stops).
_FACILITY_RE = re.compile(
    r"\b(entrance(?: station)?|visitor cent(?:er|re)|information (?:office|station|center)|ranger station|"
    r"office|headquarters|fee (?:booth|station)|restrooms?|park (?:&|and) ride|transit|shuttles?(?: stops?| routes?)?|"
    r"bus stop|post office|gas station|maintenance)\b",
    re.I,
)
# NPS wording that says a walk is short, gentle or open to everyone. Quoted, never inferred.
# Words that describe the walk itself. "Accessible", "level" and "paved" count
# only next to a trail word: NPS also writes "accessible only while the road is
# open", "accessible parking", "above sea level", "water level" and "paved road".
_TRAIL_NOUN = r"(?:trail|trails|path|paths|walk|walkway|loop|route|boardwalk)"
_EASY_RE = re.compile(
    r"\b(fully accessible|wheelchair[- ]accessible|accessible " + _TRAIL_NOUN + r"|stroller|easy(?! access)|"
    r"short walk|short hike|short trail|flat|level " + _TRAIL_NOUN + r"|gentle|all abilities|"
    r"family[- ]friendly|paved " + _TRAIL_NOUN + r")\b",
    re.I,
)
_HARD_RE = re.compile(r"\b(strenuous|difficult|very steep|steep|challenging|technical|scrambl\w*)\b", re.I)
_TIMED_ENTRY_RE = re.compile(r"\btimed[- ]entry\b", re.I)
_USEFUL_AMENITY_RE = re.compile(r"trailhead|accessib|wheelchair|parking", re.I)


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


def _query_terms(query: str | None) -> tuple[list[str], bool]:
    words = re.findall(r"[a-z]+", (query or "").lower())
    short = any(w in _SHORT_WORDS for w in words)
    terms = [_SYNONYMS.get(w, w) for w in words if w not in _FILLER and w not in _SHORT_WORDS and len(w) > 2]
    return list(dict.fromkeys(terms)), short


# A road named with "Trail" (Trail Ridge Road) is not a trail.
_ROAD_NAMED_TRAIL_RE = re.compile(
    r"\btrails?(?:\s+(?!(?:to|the|a|near|by|along|off|from|on|at|and|or)\b)[a-z'-]+){0,2}"
    r"\s+(?:road|rd|highway|hwy|parkway|pkwy|drive|pass)\b",
    re.I,
)


def _has_form(text: str, term: str) -> bool:
    forms = _TERM_FORMS.get(term, (term.rstrip("s"),))
    if term in ("hiking", "walking"):
        text = _ROAD_NAMED_TRAIL_RE.sub(" road ", text)
    return any(re.search(rf"\b{re.escape(f)}", text) for f in forms)


def _first_sentence(text: str, limit: int = 160) -> str:
    clean = _strip_html(text or "")
    m = re.match(r"(.+?[.!?])(?:\s|$)", clean)
    return _smart_truncate(m.group(1) if m else clean, limit)


# "not wheelchair accessible", "isn't easy", "inaccessible": wording that denies
# the easy word is not evidence for it.
_NEGATION_RE = re.compile(r"\b(?:not|no|isn't|aren't|never|neither|nor|without)\b(?:\s+[\w-]+){0,3}\s*$", re.I)


def _easy_sentence(text: str) -> str | None:
    """The NPS sentence that calls a walk accessible, short or easy, as written."""
    for sentence in re.split(r"(?<=[.!?])\s+", _strip_html(text or "")):
        if not 20 <= len(sentence) <= 300:
            continue
        for m in _EASY_RE.finditer(sentence):
            if _NEGATION_RE.search(sentence[: m.start()]):
                continue
            return sentence.strip()
    return None


def _candidates(things: list[Any], places: list[Any]) -> list[dict[str, Any]]:
    """Both NPS sources as one list; a place that a things-to-do record already
    names (Holzwarth Historic Site) is left out so it is not listed twice."""
    out: list[dict[str, Any]] = []
    thing_titles: list[str] = []
    for item in things:
        if not isinstance(item, dict) or not item.get("title"):
            continue
        acts = [a.get("name", "") for a in item.get("activities") or [] if isinstance(a, dict)]
        tags = [str(t) for t in item.get("tags") or []]
        desc = " ".join([_strip_html(item.get("shortDescription") or ""), _strip_html(item.get("longDescription") or "")])
        thing_titles.append(_strip_html(item["title"]).lower())
        out.append({
            "source": "things_to_do", "raw": item, "title": _strip_html(item["title"]),
            "strong": " ".join([item["title"], *acts, *tags]).lower(),
            "weak": desc.lower(),
            "easyText": " ".join([desc, _strip_html(item.get("durationDescription") or ""),
                                  _strip_html(item.get("accessibilityInformation") or "")]),
            "hours": duration_hours(item.get("duration")),
        })
    # NPS lists each stop of a self-guided walk as its own place ("Big Trees Loop -
    # Anatomy of a Giant", "Big Trees Loop - Stages of Life", ...): one entry per walk.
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
        if prefix and prefixes.get(prefix.lower(), 0) >= 2:
            group = grouped.get(prefix.lower())
            if group:
                group["stops"] += 1
                group["strong"] += " " + " ".join(str(t) for t in place.get("tags") or []).lower()
                group["weak"] += " " + _strip_html(place.get("listingDescription") or "").lower()
                continue
            title = prefix
        tags = [str(t) for t in place.get("tags") or []]
        if _FACILITY_RE.search(title) or any("safety" in t.lower() for t in tags):
            continue
        low = title.lower()
        if any(low == t or low in t for t in thing_titles):
            continue
        amenities = [str(a) for a in place.get("amenities") or []]
        body = " ".join([_strip_html(place.get("listingDescription") or ""), _strip_html(place.get("bodyText") or "")])
        cand = {
            "source": "places", "raw": place, "title": title,
            "strong": " ".join([title, *tags, *amenities]).lower(),
            "weak": body.lower(),
            "easyText": body,
            "hours": None,
            "stops": 1,
        }
        if prefix and prefixes.get(prefix.lower(), 0) >= 2:
            grouped[prefix.lower()] = cand
        out.append(cand)
    return out


# A things-to-do page about an activity in general ("Hiking in Yosemite",
# "Snowshoeing in Rocky Mountain National Park") is an overview, not a place
# to go: it is listed after the named trails and places.
_GENERAL_PAGE_RE = re.compile(
    r"^(?:(?:go|try|enjoy|learn about)\s+)?(?:day\s+)?(?:hiking|hikes|walking|walks|biking|bicycling|cycling|fishing|"
    r"snowshoeing|cross-country skiing|skiing|stargazing|birding|bird watching|wildlife viewing|wildlife watching|"
    r"picnicking|picnicing|camping|climbing|rock climbing|paddling|boating|scenic driving|winter driving|"
    r"backpacking|horseback riding)\s+(?:in|at|around|with|for)\b",
    re.I,
)
# NPS place text that limits when it can be reached ("Accessible only while
# Tioga Road is open to vehicles, from late May or June").
_SEASONAL_ACCESS_RE = re.compile(
    r"\b(?:accessible|open|reachable|available)\s+only\s+(?:while|when|during|from|in)\b", re.I)
_ROAD_IN_ALERT_RE = re.compile(r"^(.*?)\b(roads?)\b", re.I)


def _is_general_page(cand: dict[str, Any]) -> bool:
    return cand["source"] == "things_to_do" and bool(_GENERAL_PAGE_RE.search(cand["title"]))


def _seasonal_access_sentence(text: str) -> str | None:
    for sentence in re.split(r"(?<=[.!?])\s+", _strip_html(text or "")):
        if _SEASONAL_ACCESS_RE.search(sentence):
            clean = re.sub(r"^\s*hours\s*:\s*", "", sentence.strip(), flags=re.I)
            return _smart_truncate(clean, 200)
    return None


def closed_roads(alerts: list[dict[str, Any]] | None) -> list[tuple[str, dict[str, Any]]]:
    """Road names an NPS alert title says are closed, with the alert:
    "Tioga and Glacier Point Roads are closed due to snow" -> Tioga Road,
    Glacier Point Road. Titles that name no road before "Road" give none."""
    out: list[tuple[str, dict[str, Any]]] = []
    for alert in alerts or []:
        title = str(alert.get("title") or "")
        if not re.search(r"\bclos(?:ed|ure|ures|ing)\b", title, re.I):
            continue
        m = _ROAD_IN_ALERT_RE.search(title)
        if not m or not m.group(1).strip():
            continue
        for part in re.split(r",\s*|\s+and\s+|\s*&\s*", m.group(1).strip()):
            words = [w for w in part.split() if w[:1].isupper()][-3:]
            if words:
                out.append((" ".join(words) + " Road", alert))
    return out


def select_things_to_do(
    items: list[dict[str, Any]], *, query: str | None, max_hours: float | None, limit: int,
    places: list[dict[str, Any]] | None = None, alerts: list[dict[str, Any]] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Matching entries, best first. Each returned entry is the candidate dict
    (title, source, raw record, easy sentence, hours). Overview pages and places
    reached by a road an NPS alert calls closed come after the rest."""
    terms, short = _query_terms(query)
    roads = closed_roads(alerts)
    scored = []
    passing = 0
    for index, cand in enumerate(_candidates(items, places or [])):
        hours = cand["hours"]
        if max_hours is not None and hours is not None and hours > max_hours:
            continue
        strong = sum(1 for t in terms if _has_form(cand["strong"], t))
        weak = sum(1 for t in terms if _has_form(cand["weak"], t))
        if terms and not strong:
            if weak:
                passing += 1
            continue
        easy = _easy_sentence(cand["easyText"]) if short else None
        hard = bool(short and not easy and _HARD_RE.search(cand["easyText"]))
        all_text = " ".join([cand["title"], cand["easyText"]])
        road_alert = next(((name, a) for name, a in roads if re.search(rf"\b{re.escape(name)}\b", all_text, re.I)), None)
        cand = {**cand, "easySentence": easy, "seasonalAccess": _seasonal_access_sentence(cand["easyText"]),
                "closedRoad": road_alert, "generalPage": _is_general_page(cand)}
        later = cand["generalPage"] or road_alert is not None
        scored.append((strong * 3 + weak, bool(easy), hours, index, cand, hard, later))
    if short:
        # Entries NPS itself calls accessible, short or easy first, then any with a
        # listed duration (shortest first), then the rest in NPS order; entries NPS
        # calls strenuous or steep go last.
        scored.sort(key=lambda r: (r[6], r[5], not r[1], r[2] is None, r[2] if r[2] is not None else 0, -r[0], r[3]))
    else:
        scored.sort(key=lambda r: (r[6], -r[0], r[3]))
    chosen = [r[4] for r in scored[:limit]]
    applied = {
        "terms": terms, "shortFirst": short, "maxHours": max_hours,
        "passingMentionsLeftOut": passing,
        "withDuration": sum(1 for c in chosen if c["hours"] is not None),
        "withEasyWording": sum(1 for c in chosen if c.get("easySentence")),
        "behindClosedRoad": sum(1 for c in chosen if c.get("closedRoad")),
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


def _access_fields(cand: dict[str, Any]) -> dict[str, Any]:
    road = cand.get("closedRoad")
    alert = road[1] if road else None
    return {
        "generalPage": bool(cand.get("generalPage")),
        "seasonalAccess": cand.get("seasonalAccess"),
        "closedRoad": road[0] if road else None,
        "closedRoadAlert": {"title": alert.get("title"), "url": alert.get("url"),
                            "postedLabel": alert.get("postedLabel"), "staleCaveat": alert.get("staleCaveat")}
        if alert else None,
    }


def _entry(cand: dict[str, Any]) -> dict[str, Any]:
    raw = cand["raw"]
    if cand["source"] == "places":
        return {
            "title": cand["title"],
            "source": "nps_places",
            "summary": _smart_truncate(_strip_html(raw.get("listingDescription") or raw.get("bodyText") or ""), 260),
            "duration": None,
            "activities": [],
            "amenities": [str(a) for a in raw.get("amenities") or [] if _USEFUL_AMENITY_RE.search(str(a))][:4],
            "season": [],
            "reservationRequired": None,
            "reservationNote": None,
            "feesApply": None,
            "petsAllowed": None,
            "easyWording": cand.get("easySentence"),
            "npsStops": cand.get("stops", 1) if cand.get("stops", 1) > 1 else None,
            **_access_fields(cand),
            "url": raw.get("url") or None,
        }
    acts = [a.get("name") for a in raw.get("activities") or [] if isinstance(a, dict) and a.get("name")]
    season = raw.get("season") or []
    reserve = str(raw.get("isReservationRequired")).strip().lower() == "true"
    note = _first_sentence(raw.get("reservationDescription") or "", 200) if reserve else ""
    return {
        "title": cand["title"],
        "source": "nps_things_to_do",
        "summary": _smart_truncate(_strip_html(raw.get("shortDescription") or ""), 260),
        "duration": duration_label(raw.get("duration")),
        "activities": acts[:4],
        "amenities": [],
        "season": season if isinstance(season, list) else [],
        "reservationRequired": reserve,
        "reservationNote": note or None,
        "reservationIsParkTimedEntry": bool(reserve and _TIMED_ENTRY_RE.search(raw.get("reservationDescription") or "")),
        "feesApply": str(raw.get("doFeesApply")).strip().lower() == "true",
        "petsAllowed": raw.get("arePetsPermitted"),
        "easyWording": cand.get("easySentence"),
        **_access_fields(cand),
        "url": raw.get("url") or None,
    }


def format_things_to_do(
    resp: dict[str, Any], *, park_code: str, park_name: str | None, query: str | None,
    max_hours: float | None, limit: int, alerts: list[dict[str, Any]] | None = None,
) -> tuple[dict[str, Any], str]:
    raw = _data(resp)
    items = raw if isinstance(raw, list) else []
    places = resp.get("places") if isinstance(resp, dict) and isinstance(resp.get("places"), list) else []
    # The backend says whether it read the park's whole places list; when it could
    # not (slow or failed NPS read), an empty answer must not claim NPS has nothing.
    places_checked = isinstance(resp, dict) and resp.get("placesComplete") is True
    chosen, applied = select_things_to_do(items, query=query, max_hours=max_hours, limit=limit, places=places,
                                          alerts=alerts)
    name = park_name or _park_name_from_records(items, park_code) or _park_name_from_records(places, park_code) \
        or park_code.upper()
    entries = [_entry(c) for c in chosen]
    timed = [e for e in entries if e.get("reservationIsParkTimedEntry")]

    lines = [f"# Things to do at {name}"]
    sources = f"{len(items)} NPS things-to-do records"
    if places:
        sources += f" and {len(places)} NPS places"
    if query:
        lines.append(f"Matching '{query}' in {sources} for this park.")
    if max_hours is not None:
        lines.append(f"Entries whose NPS duration is over {max_hours:g} hours are left out; entries with no "
                     f"listed duration are kept, so check their length on the NPS page.")
    if applied["shortFirst"] and entries:
        if applied["withEasyWording"] or applied["withDuration"]:
            lines.append("NPS gives no difficulty ratings. Entries whose NPS text calls them accessible, short or easy "
                         "come first (quoted), then any with a listed duration, shortest first.")
        else:
            lines.append("NPS gives no difficulty ratings or durations for these, so they are not ordered by length; "
                         "check each NPS page for distance and elevation.")
    if applied.get("behindClosedRoad"):
        lines.append("Places whose NPS text names a road that a current NPS alert calls closed come last, "
                     "with the alert.")
    if timed:
        lines.append(f"NPS marks {len(timed)} of these as needing a reservation because of the park's timed-entry "
                     f"system, not a booking for the activity itself: \"{timed[0]['reservationNote']}\"")

    for e in entries:
        title = f"[{e['title']}]({e['url']})" if e["url"] else e["title"]
        facts = [f for f in (
            e["duration"],
            ", ".join(e["activities"][:3]) if e["activities"] else None,
            ", ".join(e["amenities"][:3]) if e["amenities"] else None,
            f"{e['npsStops']} stops listed by NPS" if e.get("npsStops") else None,
            ("Season: " + ", ".join(e["season"])) if e["season"] else None,
            None if e.get("reservationIsParkTimedEntry") else (
                f"reservation: {e['reservationNote']}" if e["reservationRequired"] and e["reservationNote"]
                else "reservation required" if e["reservationRequired"] else None),
            "fees apply" if e["feesApply"] else None,
        ) if f]
        lines.append(f"\n**{title}**" + (f" — {'; '.join(facts)}" if facts else ""))
        if e["closedRoadAlert"]:
            a = e["closedRoadAlert"]
            alert_title = f"[{a['title']}]({a['url']})" if a.get("url") else a["title"]
            when = f" ({a['staleCaveat']})" if a.get("staleCaveat") else (f" (posted {a['postedLabel']})" if a.get("postedLabel") else "")
            lines.append(f"Its NPS text names {e['closedRoad']}; NPS alert: {alert_title}{when}")
        if e["seasonalAccess"]:
            lines.append(f"Access (NPS): \"{e['seasonalAccess']}\"")
        if e["generalPage"]:
            lines.append("An NPS overview page for this activity, not a single trail.")
        if e["easyWording"]:
            lines.append(f"NPS: \"{_smart_truncate(e['easyWording'], 220)}\"")
        if e["summary"]:
            lines.append(e["summary"])

    unchecked = (
        "NPS places (named trails, lakes and viewpoints) could not be read just now, so named trails "
        "may be missing here; asking again later may find them."
    )
    if not places_checked and (query or not entries):
        lines.append(f"\n{unchecked}")
    if not entries:
        what = f"'{query}'" if query else "that"
        if query and (items or places):
            lead = "Nothing in the NPS records read for this park" if not places_checked else \
                "Nothing in the NPS records for this park"
            lines.append(f"\n{lead} is listed as {what}.")
            if applied["passingMentionsLeftOut"]:
                n = applied["passingMentionsLeftOut"]
                lines.append(f"{n} record{'s' if n != 1 else ''} only mention{'s' if n == 1 else ''} it in passing, so "
                             f"{'it was' if n == 1 else 'they were'} left out. Ask without a filter to see the full list.")
        elif items or places:
            lines.append("\nNo NPS record for this park fits that time limit.")
        elif places_checked:
            lines.append("\nNPS lists no things-to-do records or places for this park.")
        else:
            lines.append("\nNPS lists no things-to-do records for this park.")
    lines.append(
        f"\n_From NPS things-to-do and places records via TrailVerse (cached; can be several days old). "
        f"Whether a trail is open today is not in these records: get_live_conditions checks the park's own pages._\n\n"
        f"More on [TrailVerse]({WEB_BASE}/parks/{park_code})"
    )
    structured = {"kind": "things_to_do", "parkCode": park_code, "park": name, "query": query,
                  "applied": applied, "totalListed": len(items), "placesListed": len(places),
                  "placesChecked": places_checked, "items": entries}
    return structured, "\n".join(lines)

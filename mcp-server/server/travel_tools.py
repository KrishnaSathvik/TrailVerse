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

from .formatters import WEB_BASE, _smart_truncate, _strip_html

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
                lines.append(f"- {l.get('place')}: " + " · ".join(links))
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


def format_live_conditions(resp: dict[str, Any], *, nps_alerts: list[str] | None = None) -> tuple[dict[str, Any], str]:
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
    }
    lines = [f"# Current conditions: {park}"]
    if nps_alerts:
        lines.append("\n## NPS alerts")
        lines.extend(f"- {a}" for a in nps_alerts)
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


def alert_titles(alerts_resp: Any, limit: int = 5) -> list[str]:
    raw = _data(alerts_resp) if alerts_resp else []
    if isinstance(raw, dict):
        raw = raw.get("alerts") or []
    out = []
    for a in raw if isinstance(raw, list) else []:
        if isinstance(a, dict) and a.get("title"):
            title = _strip_html(a["title"])
            url = a.get("url")
            out.append(f"[{title}]({url})" if url else title)
    return out[:limit]


# ---------- find_things_to_do ----------

_DURATION_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:-|–|to)?\s*(\d+(?:\.\d+)?)?\s*(minute|min|hour|hr|day)", re.I)
_SHORT_WORDS = {"easy", "short", "quick", "easier", "beginner", "kids", "kid", "family", "families"}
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
_FILLER = {"best", "good", "great", "things", "thing", "to", "do", "in", "at", "the", "a", "an", "for", "with",
           "near", "park", "national", "and", "or", "of", "some", "any", "top", "fun", "what", "are"}


def duration_hours(value: str | None) -> float | None:
    """Upper end of an NPS duration ("1-2 Hours" -> 2.0, "30-45 Minutes" -> 0.75)."""
    m = _DURATION_RE.search(value or "")
    if not m:
        return None
    high = float(m.group(2) or m.group(1))
    unit = m.group(3).lower()
    return high / 60 if unit.startswith("min") else high * 24 if unit.startswith("day") else high


def _query_terms(query: str | None) -> tuple[list[str], bool]:
    words = re.findall(r"[a-z]+", (query or "").lower())
    short = any(w in _SHORT_WORDS for w in words)
    terms = [_SYNONYMS.get(w, w) for w in words if w not in _FILLER and w not in _SHORT_WORDS and len(w) > 2]
    return list(dict.fromkeys(terms)), short


def _haystack(item: dict[str, Any]) -> str:
    acts = " ".join(a.get("name", "") for a in item.get("activities") or [] if isinstance(a, dict))
    tags = " ".join(str(t) for t in item.get("tags") or [])
    return " ".join([item.get("title") or "", item.get("shortDescription") or "", acts, tags]).lower()


def select_things_to_do(
    items: list[dict[str, Any]], *, query: str | None, max_hours: float | None, limit: int
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    terms, short = _query_terms(query)
    scored = []
    for index, item in enumerate(items):
        if not isinstance(item, dict) or not item.get("title"):
            continue
        hours = duration_hours(item.get("duration"))
        if max_hours is not None and (hours is None or hours > max_hours):
            continue
        hay = _haystack(item)
        hits = sum(1 for t in terms if t in hay or t.rstrip("s") in hay)
        if terms and not hits:
            continue
        scored.append((hits, hours, index, item))
    if short:
        scored.sort(key=lambda r: (-r[0], r[1] if r[1] is not None else 999, r[2]))
    else:
        scored.sort(key=lambda r: (-r[0], r[2]))
    applied = {"terms": terms, "shortFirst": short, "maxHours": max_hours}
    return [r[3] for r in scored[:limit]], applied


def _park_name_from_records(items: list[Any], park_code: str) -> str | None:
    """The park's full name as NPS gives it in the records' relatedParks."""
    code = park_code.lower()
    for item in items:
        for park in (item.get("relatedParks") or []) if isinstance(item, dict) else []:
            if isinstance(park, dict) and str(park.get("parkCode", "")).lower() == code and park.get("fullName"):
                return str(park["fullName"]).strip()
    return None


def format_things_to_do(
    resp: dict[str, Any], *, park_code: str, park_name: str | None, query: str | None,
    max_hours: float | None, limit: int,
) -> tuple[dict[str, Any], str]:
    raw = _data(resp)
    items = raw if isinstance(raw, list) else []
    chosen, applied = select_things_to_do(items, query=query, max_hours=max_hours, limit=limit)
    name = park_name or _park_name_from_records(items, park_code) or park_code.upper()
    out_items = []
    lines = [f"# Things to do at {name}"]
    if query:
        lines.append(f"Matching '{query}' in the NPS things-to-do records ({len(items)} listed for this park).")
    if applied["shortFirst"]:
        lines.append("Shortest first: NPS gives durations, not difficulty ratings.")
    for item in chosen:
        acts = [a.get("name") for a in item.get("activities") or [] if isinstance(a, dict) and a.get("name")]
        season = item.get("season") or []
        entry = {
            "title": item.get("title"),
            "summary": _smart_truncate(_strip_html(item.get("shortDescription") or ""), 260),
            "duration": item.get("duration") or None,
            "activities": acts[:4],
            "season": season if isinstance(season, list) else [],
            "reservationRequired": str(item.get("isReservationRequired")).lower() == "true",
            "feesApply": str(item.get("doFeesApply")).lower() == "true",
            "petsAllowed": item.get("arePetsPermitted"),
            "url": item.get("url") or None,
        }
        out_items.append(entry)
        title = f"[{entry['title']}]({entry['url']})" if entry["url"] else entry["title"]
        facts = [f for f in (
            entry["duration"],
            ", ".join(entry["activities"][:3]) if entry["activities"] else None,
            ("Season: " + ", ".join(entry["season"])) if entry["season"] else None,
            "reservation required" if entry["reservationRequired"] else None,
            "fees apply" if entry["feesApply"] else None,
        ) if f]
        lines.append(f"\n**{title}**" + (f" — {'; '.join(facts)}" if facts else ""))
        if entry["summary"]:
            lines.append(entry["summary"])
    if not chosen:
        if items:
            lines.append("\nNo NPS things-to-do record for this park matches that. Ask without a filter to see the full list.")
        else:
            lines.append("\nNPS lists no things-to-do records for this park.")
    lines.append(
        f"\n_From NPS records via TrailVerse (cached; can be several days old). Whether a trail is open "
        f"today is not in these records: get_live_conditions checks the park's own pages._\n\n"
        f"More on [TrailVerse]({WEB_BASE}/parks/{park_code})"
    )
    structured = {"kind": "things_to_do", "parkCode": park_code, "park": name, "query": query,
                  "applied": applied, "totalListed": len(items), "items": out_items}
    return structured, "\n".join(lines)

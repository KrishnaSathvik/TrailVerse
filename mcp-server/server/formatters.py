"""
Formatters that convert raw TrailVerse backend responses into the
structuredContent shape our widgets expect, plus rich text for LLMs.

Each formatter returns a tuple: (structured_content_dict, text_for_llm).
- structured_content: optional JSON payload (only sent when MCP_ENABLE_WIDGETS=true)
- text_for_llm: full Trailie markdown — primary output for ChatGPT, Claude, and all MCP clients
"""
from __future__ import annotations

import os
import json
import html
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote, urlparse

from .client import extract_itinerary, strip_itinerary_block

# Text-only hosts get the lossless canonical plan as compact JSON after the
# readable itinerary (the architecture contract). Set to false to send only the
# readable view in text; structuredContent always carries the full plan.
TEXT_INCLUDES_CANONICAL_JSON = os.getenv("MCP_TEXT_CANONICAL_JSON", "true").lower() not in ("0", "false", "no")
from .plan_trip_service import DEFAULT_UNVERIFIED, build_plan_trip_structured

WEB_BASE = os.getenv(
    "TRAILVERSE_WEB_BASE", "https://www.nationalparksexplorerusa.com"
).rstrip("/")

def _normalize_event_date(value: str | None) -> str | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return dt.date().isoformat()
    except (ValueError, AttributeError, TypeError):
        text = str(value).strip()
        return text or None


def _normalize_event_time(event: dict[str, Any]) -> str | None:
    raw = event.get("time") or event.get("startTime") or event.get("timeinfo")
    if raw is None:
        return None
    text = str(raw).strip()
    if not text or text.lower() in {"unknown", "tbd", "n/a", "na"}:
        return None
    return text


def _format_forecast_date(date_str: str | None) -> str:
    """Convert an ISO date string to a readable format like 'Thu May 08'."""
    if not date_str:
        return "Upcoming"
    try:
        dt = datetime.fromisoformat(date_str.replace("Z", "+00:00"))
        return dt.strftime("%a %b %d")
    except (ValueError, AttributeError):
        return date_str


def _format_precipitation(day: dict[str, Any]) -> str:
    """'40% chance of rain or snow, about 0.12 in of rain', from whatever the backend has."""
    parts = []
    low = day.get("lowF") if day.get("lowF") is not None else day.get("highF")
    words = f"{day.get('description')} {day.get('night')}".lower()
    snowy = day.get("snow") or "snow" in words
    kind = "rain" if low is not None and low >= 45 and not snowy else "rain or snow"
    if day.get("precipChance") is not None:
        parts.append(f"{day['precipChance']}% chance of {kind}")
    if (day.get("rainIn") or 0) >= 0.01:
        parts.append(f"about {day['rainIn']} in of rain")
    if day.get("snow"):
        parts.append("snow possible")
    if day.get("night"):
        parts.append(f"at night: {day['night']}")
    return ", ".join(parts)


def _smart_truncate(text: str, max_len: int = 200) -> str:
    """Truncate text on a sentence boundary when possible."""
    if not text or len(text) <= max_len:
        return text
    cutoff = text[:max_len].rsplit(". ", 1)[0]
    if cutoff and len(cutoff) > max_len // 2:
        return cutoff + "."
    return text[:max_len].rsplit(" ", 1)[0] + "..."


_HIGH_PRIORITY_KEYWORDS = (
    "closure", "closed", "fire", "water", "flood", "flash flood",
    "permit required", "danger", "warning", "hazard", "restricted",
    "evacuation", "avalanche", "rescue",
)


def _is_high_priority_alert(alert: dict) -> bool:
    """Check if an alert is safety-critical based on keywords in its text."""
    text = (
        (alert.get("title") or "")
        + " " + (alert.get("category") or "")
        + " " + (alert.get("description") or "")
    ).lower()
    return any(k in text for k in _HIGH_PRIORITY_KEYWORDS)


def _google_maps_point_url(lat: float | str | None, lng: float | str | None, name: str = "") -> str | None:
    """Build a Google Maps URL for a single point (park location)."""
    if name:
        return f"https://www.google.com/maps/search/?api=1&query={quote(name)}"
    if lat is not None and lng is not None:
        return f"https://www.google.com/maps/search/?api=1&query={lat},{lng}"
    return None


def _google_maps_directions_url(parks: list[dict[str, Any]]) -> str | None:
    """Build a Google Maps directions URL between multiple parks."""
    waypoints = []
    for p in parks:
        name = p.get("fullName") or p.get("name") or ""
        if name:
            waypoints.append(quote(name))
        else:
            lat = p.get("latitude")
            lng = p.get("longitude")
            if lat is not None and lng is not None:
                waypoints.append(f"{lat},{lng}")
    if len(waypoints) < 2:
        return None
    return f"https://www.google.com/maps/dir/{'/'.join(waypoints)}"

_TAG_RE = re.compile(r"<[^>]+>")

# Patterns the backend AI uses to end responses with offers — strip these.
_OFFER_RE = re.compile(
    r"\n+(?:Want me to|Should I|Would you like me to|Let me know if|I can also|"
    r"If you'd like|If you want me to|Happy to|Shall I)[^\n]*(?:\?[^\n]*)?\s*$",
    re.IGNORECASE,
)


def _strip_trailing_offers(text: str) -> str:
    """Remove trailing 'Want me to...' style offers from backend AI responses."""
    # Repeatedly strip — sometimes there are multiple trailing questions
    for _ in range(3):
        cleaned = _OFFER_RE.sub("", text).rstrip()
        if cleaned == text.rstrip():
            break
        text = cleaned
    return text


def _strip_html(text: str) -> str:
    """Remove HTML tags, decode HTML entities (&amp; -> &) and collapse whitespace."""
    return " ".join(html.unescape(_TAG_RE.sub("", text)).split())


def _is_link_placeholder_description(desc: str) -> bool:
    """NPS alerts often say 'Visit this link…' with the real content on the URL."""
    if not desc:
        return True
    lower = desc.lower()
    placeholders = (
        "visit this link",
        "click here",
        "see link",
        "follow this link",
        "check this link",
        "read more at",
        "more information",
    )
    return any(p in lower for p in placeholders) or len(desc) < 45


# NPS alerts carry no expiry. ``lastIndexedDate`` ("2026-12-11 14:02:05.0") is
# when NPS last published or edited the alert; its timestamps carry no zone and
# are read as US Eastern. Alerts are never dropped for their wording or age:
# each one shows its date, and wording that may have gone stale gets a caveat.
_ALERT_DATE_KEYS = ("lastIndexedDate", "lastUpdated", "updatedAt", "datePosted", "createdAt")
_ALERT_TZ_NAME = "America/New_York"

_RELATIVE_TIME_RE = re.compile(
    r"\b(?:today|tonight|tomorrow|yesterday|this (?:morning|afternoon|evening|weekend)|later today)\b",
    re.IGNORECASE,
)
_MONTHS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6, "jul": 7,
    "aug": 8, "sep": 9, "sept": 9, "oct": 10, "nov": 11, "dec": 12,
}
_MONTH_DAY_RE = re.compile(
    r"\b(jan|feb|mar|apr|may|jun|jul|aug|sept|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(\d{4}))?",
    re.IGNORECASE,
)
# Numeric dates need a year: a bare "1/2" is as often half a mile as January 2.
_NUMERIC_DATE_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{4}|\d{2})\b")


def _alert_today(now: datetime | None = None) -> date:
    """Today's calendar date in the zone NPS alert timestamps are read in."""
    try:
        from zoneinfo import ZoneInfo
        tz: Any = ZoneInfo(_ALERT_TZ_NAME)
    except Exception:  # tz database missing: fixed Eastern offset is close enough
        tz = timezone(timedelta(hours=-5))
    if now is None:
        return datetime.now(tz).date()
    if now.tzinfo is None:
        return now.date()
    return now.astimezone(tz).date()


def _parse_alert_date(raw: dict[str, Any]) -> date | None:
    for key in _ALERT_DATE_KEYS:
        value = raw.get(key)
        if not isinstance(value, str) or not value.strip():
            continue
        m = re.match(r"\s*(\d{4})-(\d{2})-(\d{2})", value)
        if not m:
            continue
        try:
            return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        except ValueError:
            continue
    return None


def _format_alert_date(d: date, today: date) -> str:
    label = f"{d.strftime('%b')} {d.day}"
    return label if d.year == today.year else f"{label}, {d.year}"


# A date that only says when something began ("Effective November 7",
# "Starting Sept 21", "as of 3/2/2026") does not end anything, so its passing
# never makes the alert stale: the closure or rule it starts may still hold.
_START_WORDS_RE = re.compile(
    r"\b(?:effective|starting|beginning|begins|began|as of|since|commencing|"
    r"in effect (?:from|on|since)|started)\b[^.;:]{0,20}$",
    re.IGNORECASE,
)


# The day after a dash in "Dec 14-31" (a time like "9-11 am" is not a day).
_DAY_RANGE_END_RE = re.compile(
    r"\s*[-\u2013]\s*(\d{1,2})(?:st|nd|rd|th)?(?!\s*(?:a\.?m|p\.?m|:|\d))(?:,?\s+(\d{4}))?\b",
    re.IGNORECASE,
)


def _mentioned_dates_with_kind(text: str, ref: date) -> list[tuple[date, bool]]:
    """Calendar dates written in an alert, each with whether it only marks a start.

    A missing year is read near ``ref``."""
    found: list[tuple[int, int, int | None, int]] = []
    for m in _MONTH_DAY_RE.finditer(text):
        year = int(m.group(3)) if m.group(3) else None
        month = _MONTHS[m.group(1).lower()]
        rng = None if m.group(3) else _DAY_RANGE_END_RE.match(text, m.end())
        if rng:
            # "December 14-31, 2026": the range ends on the second day.
            year = int(rng.group(2)) if rng.group(2) else None
            found.append((month, int(rng.group(1)), year, m.start()))
        found.append((month, int(m.group(2)), year, m.start()))
    for m in _NUMERIC_DATE_RE.finditer(text):
        year = int(m.group(3))
        if year < 100:
            year += 2000
        found.append((int(m.group(1)), int(m.group(2)), year, m.start()))
    out: list[tuple[date, bool]] = []
    for month, day, year, pos in found:
        start_only = bool(_START_WORDS_RE.search(text[max(0, pos - 40):pos]))
        try:
            if year is not None:
                out.append((date(year, month, day), start_only))
                continue
            d = date(ref.year, month, day)
            # "Jan 5" in an alert posted Dec 11 means next January.
            if (ref - d).days > 180:
                d = date(ref.year + 1, month, day)
            out.append((d, start_only))
        except ValueError:
            continue
    return out


def _mentioned_dates(text: str, ref: date) -> list[date]:
    """Calendar dates written in an alert, a missing year read near ``ref``."""
    return [d for d, _ in _mentioned_dates_with_kind(text, ref)]


# An alert NPS has not touched for longer than this gets a caveat even when its
# wording reads current: it is kept and shown, only marked.
_ALERT_OLD_DAYS = 365


def _alert_staleness(
    text: str, posted: date | None, today: date
) -> str | None:
    """Why an alert's wording may be out of date, or None when it reads current."""
    if _RELATIVE_TIME_RE.search(text):
        if posted is None:
            return "relative_undated"
        if posted < today:
            return "relative"
    dates = _mentioned_dates_with_kind(text, posted or today)
    # Only dates that end or mark something can pass; a start date alone cannot.
    ending = [d for d, start_only in dates if not start_only]
    if ending and max(ending) < today and not _OPEN_ENDED_RE.search(text):
        # A start date later than the passed ones means the alert still runs.
        starts = [d for d, start_only in dates if start_only]
        if not starts or max(starts) <= max(ending):
            return "dates_passed"
    if posted is not None and (today - posted).days > _ALERT_OLD_DAYS:
        return "old"
    return None


# A closure "until further notice" stays in force however old the dates it cites
# (e.g. the date of the event that caused it), so those dates never make it stale.
_OPEN_ENDED_RE = re.compile(
    r"\b(until further notice|until further|indefinite(?:ly)?|remains? (?:closed|in effect)|"
    r"ongoing|until (?:it is|conditions)|no (?:re)?opening date)\b",
    re.IGNORECASE,
)


def nps_alerts_url(park_code: str) -> str:
    return f"https://www.nps.gov/{park_code.lower()}/planyourvisit/conditions.htm"


def _normalize_alert(
    raw: dict[str, Any], *, park_code: str = "", today: date | None = None
) -> dict[str, Any]:
    today = today or _alert_today()
    title = _strip_html(raw.get("title") or "") or "Alert"
    category = _strip_html(raw.get("category") or "")
    url = (raw.get("url") or "").strip() or None
    full_desc = _strip_html(raw.get("description") or "")
    desc = full_desc
    if url and _is_link_placeholder_description(desc):
        desc = ""
    elif desc:
        desc = _smart_truncate(desc, 650)

    posted = _parse_alert_date(raw)
    posted_label = _format_alert_date(posted, today) if posted else None
    reason = _alert_staleness(f"{title} {full_desc}", posted, today)
    caveat = None
    if reason:
        when = f"Posted {posted_label}" if posted_label else "NPS gave no posting date"
        if reason == "dates_passed":
            why = "the dates it mentions have passed, so it may be outdated"
        elif reason == "old":
            why = "NPS hasn't updated it in over a year, so it may be outdated"
        else:
            why = "it may be outdated"
        caveat = f"{when}; {why}. Check the NPS page for current status."
    return {
        "title": title,
        "category": category,
        "description": desc,
        "url": url,
        "postedDate": posted.isoformat() if posted else None,
        "postedLabel": posted_label,
        "staleCaveat": caveat,
        "conditionsUrl": nps_alerts_url(park_code) if park_code else None,
    }


def _sort_alerts_newest_first(alerts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Newest first; alerts without a date keep NPS order after the dated ones."""
    dated = [a for a in alerts if a.get("postedDate")]
    undated = [a for a in alerts if not a.get("postedDate")]
    return sorted(dated, key=lambda a: a["postedDate"], reverse=True) + undated


def _format_alert_markdown(alert: dict[str, Any], *, high_priority: bool = False) -> str:
    """One alert as markdown with a working NPS link when the API only teases a URL."""
    title = alert.get("title") or "Alert"
    category = alert.get("category") or ""
    desc = alert.get("description") or ""
    url = alert.get("url")
    prefix = "⚠️" if high_priority else "📋"
    cat = f" ({category})" if category else ""
    posted = alert.get("postedLabel")
    caveat = alert.get("staleCaveat")
    # The caveat line already opens with the posted date.
    head = f"{prefix} **{title}**{cat}" + (f" — posted {posted}" if posted and not caveat else "")

    if url and not desc:
        line = f"{head}: [Read full details on NPS.gov]({url})"
    elif url and desc:
        line = f"{head}: {desc} [Full alert on NPS.gov]({url})"
    elif desc:
        line = f"{head}: {desc}"
    else:
        line = head

    if caveat:
        link = alert.get("conditionsUrl") or url
        if link:
            caveat = caveat.replace("Check the NPS page", f"Check the [NPS alerts page]({link})")
        line += f"\n   _{caveat}_"
    return line


def _format_images_markdown(park: dict[str, Any], limit: int = 5) -> str:
    """Hero + gallery as markdown for LLM clients (ChatGPT renders ![alt](url))."""
    hero = _pick_image(park)
    gallery = _pick_images(park, limit=8)
    lines: list[str] = []
    seen: set[str] = set()

    def _alt_for(img: dict[str, str | None] | None, fallback: str) -> str:
        raw = (img or {}).get("altText") or (img or {}).get("title") or fallback
        return raw.replace("[", "(").replace("]", ")")

    park_name = park.get("fullName") or park.get("name") or "National Park"

    if hero:
        first = gallery[0] if gallery else None
        lines.append(f"![{_alt_for(first, park_name)}]({hero})")
        seen.add(hero)

    for img in gallery:
        url = img.get("url")
        if not url or url in seen:
            continue
        seen.add(url)
        lines.append(f"![{_alt_for(img, park_name)}]({url})")
        if len(lines) >= limit:
            break

    if not lines:
        return ""
    return "## Photos\n\n" + "\n\n".join(lines)


def _build_day_maps_url(stops: list[dict[str, Any]]) -> str | None:
    """Build a Google Maps directions URL from a day's stops.

    Uses stop names when available, falls back to lat,lng coordinates.
    Returns None if fewer than 1 stop has location data.
    """
    waypoints = []
    for s in stops:
        lat = s.get("latitude")
        lng = s.get("longitude")
        name = s.get("name") or ""
        if lat is not None and lng is not None:
            # Prefer name for readability in Google Maps, fall back to coords
            waypoints.append(quote(name) if name else f"{lat},{lng}")
        elif name:
            waypoints.append(quote(name))
    if len(waypoints) < 1:
        return None
    return f"https://www.google.com/maps/dir/{'/'.join(waypoints)}"




# ── Booking links ────────────────────────────────────────────────────────────
# Trailie's accepted plan already carries every link it may show: the backend
# guard admits only URLs its research returned (official reservation pages and
# plain flight / lodging / rental car searches). This lists those links again
# as data, so hosts can present them as clickable links without parsing prose.
_MD_LINK = re.compile(r"\[([^\]\n]{1,200})\]\(\s*<?(https://[^\s)>]+)>?(?:\s+\"[^\"]*\")?\s*\)")


def _booking_kind(url: str) -> str | None:
    try:
        parsed = urlparse(url)
    except ValueError:
        return None
    host = (parsed.hostname or "").lower()
    path = parsed.path or ""
    if host == "www.google.com" and path.startswith("/travel/flights"):
        return "flights"
    if host in {"www.booking.com", "booking.com"} and path.startswith("/searchresults"):
        return "lodging_search"
    if host in {"www.airbnb.com", "airbnb.com"} and path.startswith("/s/"):
        return "lodging_search"
    if (host in {"www.kayak.com", "kayak.com"} and path.startswith("/cars")) or (
        host in {"www.expedia.com", "expedia.com"} and path.startswith("/carsearch")
    ):
        return "rental_car_search"
    if host == "recreation.gov" or host.endswith(".recreation.gov"):
        if path.startswith("/permits/"):
            return "permit"
        if path.startswith("/camping/"):
            return "campground"
        return "reservation"
    if host == "nps.gov" or host.endswith(".nps.gov"):
        return "official_info"
    return None


def extract_booking_links(itinerary: dict[str, Any] | None, narrative: str = "") -> list[dict[str, str]]:
    sources: list[str] = []
    if isinstance(itinerary, dict):
        for section in itinerary.get("narrativeSections") or []:
            if isinstance(section, dict) and isinstance(section.get("markdown"), str):
                sources.append(section["markdown"])
    if narrative:
        sources.append(narrative)
    links: list[dict[str, str]] = []
    seen: set[str] = set()
    for text in sources:
        for label, url in _MD_LINK.findall(text):
            kind = _booking_kind(url)
            if not kind or url in seen:
                continue
            seen.add(url)
            links.append({"label": label.strip(), "url": url, "kind": kind})
            if len(links) >= 20:
                return links
    return links


def format_plan_trip(
    resp: dict[str, Any],
    *,
    user_message: str,
    park_code_hint: str = "",
    park_name_hint: str = "",
    canonical_json_in_text: bool | None = None,
) -> tuple[dict[str, Any], str]:
    """Format an AI planner response into widget + text.

    canonical_json_in_text: append the canonical plan as JSON to the text.
    Text-only hosts (Claude) need it; ChatGPT already receives it as
    structuredContent, so the server passes False there. None = env default.
    """
    include_json = TEXT_INCLUDES_CANONICAL_JSON if canonical_json_in_text is None else canonical_json_in_text
    data = resp.get("data", resp)  # support both wrapped and unwrapped shapes
    content = data.get("content") or ""
    # The backend now returns the parsed itinerary directly (stripped from content).
    # Fall back to extracting from content only if the backend didn't provide it.
    itinerary = (data["canonicalPlan"] if "canonicalPlan" in data else
                 data.get("itineraryData") or data.get("itinerary") or extract_itinerary(content))
    clean_text = strip_itinerary_block(content)

    confidence = data.get("confidence") or {}
    plan_score = data.get("planScore") or {}
    park_name = (
        data.get("parkName")
        or (itinerary.get("parkName") if itinerary else None)
        or park_name_hint
        or None
    )
    park_code = (itinerary.get("parkCode") if itinerary else None) or park_code_hint or ""

    # Park images for visual richness (backend returns up to 12)
    raw_images = data.get("parkImages") or []
    park_images = [
        {"url": img.get("url"), "altText": img.get("altText") or img.get("title")}
        for img in raw_images[:4]
        if isinstance(img, dict) and img.get("url")
    ]

    outcome = {key: data[key] for key in (
        "artifactStatus", "mutationStatus", "mutationIssues", "correctionAttempted", "correctionIssues"
    ) if key in data}
    save_failed = (data.get("artifactStatus") or {}).get("status") == "save_failed" or data.get("mutationStatus") in ("rejected", "rejected_answered", "not_saved")
    structured = build_plan_trip_structured(
        status="save_failed" if save_failed else "success",
        park_code=park_code,
        park_name=park_name,
        itinerary=itinerary,
        critical_notices=[],
        unverified=list(DEFAULT_UNVERIFIED),
        extra={
            **outcome,
            "replyStatus": "success",
            "canonicalPlan": itinerary,
            "parkImages": park_images,
            "persona": "trailie",
            "provider": data.get("provider") or "claude",
            "model": data.get("model"),
            "hasItinerary": bool(itinerary),
            "plannerMode": data.get("plannerMode") or data.get("planner_mode"),
            "intent": data.get("intent"),
            "confidence": {
                "level": confidence.get("level"),
                "score": confidence.get("score"),
            },
            "planScore": {
                "overall": plan_score.get("overall"),
                "label": plan_score.get("label"),
                "dimensions": plan_score.get("dimensions") or {},
            },
            "narrative": clean_text,
            "itinerary": itinerary,
            "links": {
                "continueOnWebsite": f"{WEB_BASE}/plan-ai",
                "parkDetail": f"{WEB_BASE}/parks/{park_code}" if park_code else None,
            },
            # Backward-compatible flat keys for widget consumers
            "parkName": park_name,
            "parkCode": park_code,
        },
    )

    # Text content the model sees — include the full narrative so LLMs that
    # don't render structuredContent widgets (e.g. Claude) can still give a
    # rich response.  ChatGPT will render the widget and may summarize.
    text = ""
    if clean_text:
        text = clean_text
    else:
        summary_parts = []
        if park_name:
            summary_parts.append(f"Trip plan for {park_name}")
        if itinerary and itinerary.get("days"):
            summary_parts.append(f"{len(itinerary['days'])}-day itinerary")
        text = ", ".join(summary_parts) if summary_parts else "Trip planning response"

    # Readable first: a day-by-day view built only from canonical fields, then a
    # plain save sentence. The lossless canonical JSON follows for text-only hosts
    # (Claude passes text, not structuredContent, to the model), compacted: the
    # indented dump was ~10k characters for a two-day trip.
    if itinerary:
        summary = render_trip_summary(itinerary)
        if summary:
            text += "\n\n### Itinerary\n\n" + summary
    if outcome:
        text += "\n\n### Trip save state\n\n" + describe_save_state(outcome)
    not_provided = plan_not_provided(itinerary)
    structured["notProvided"] = not_provided
    if not_provided:
        text += "\n\n### Not in this plan\n\n" + describe_not_provided(not_provided)
    if itinerary and include_json:
        text += (
            "\n\n### Canonical trip (machine-readable)\n\n```json\n"
            + json.dumps(itinerary, ensure_ascii=False, separators=(",", ":"))
            + "\n```"
        )
    if outcome and include_json:
        text += "\n\n```json\n" + json.dumps(outcome, ensure_ascii=False, separators=(",", ":")) + "\n```"
    structured["dayMaps"] = []
    booking_links = extract_booking_links(itinerary, clean_text)
    structured["bookingLinks"] = booking_links
    narrative_urls = {url for _, url in _MD_LINK.findall(clean_text)}
    missing = [link for link in booking_links if link["url"] not in narrative_urls]
    if missing:
        text += "\n\n### Booking and reservation links\n\n" + "\n".join(
            f"- [{link['label']}]({link['url']})" for link in missing
        ) + "\n\nSearch links open the provider's own search; they show no prices or availability from Trailie."

    text += f"\n\nContinue planning at {WEB_BASE}/plan-ai"
    if park_code:
        text += f" | Park details: {WEB_BASE}/parks/{park_code}"

    return structured, text


_COST_KEY_RE = re.compile(r"(cost|price|fee|budget|usd|dollar)", re.IGNORECASE)


def _has_cost_keys(value: Any) -> bool:
    if isinstance(value, dict):
        return any(_COST_KEY_RE.search(str(k)) or _has_cost_keys(v) for k, v in value.items())
    if isinstance(value, list):
        return any(_has_cost_keys(v) for v in value)
    return False


def plan_not_provided(plan: dict[str, Any] | None) -> list[str]:
    """What the canonical plan does not contain, so a host can't pass its own guesses off as Trailie's."""
    if not plan or not plan.get("days"):
        return []
    missing: list[str] = []
    days = [d for d in plan.get("days") or [] if isinstance(d, dict)]
    timed = [st for d in days for st in d.get("stops") or [] if isinstance(st, dict)]
    # Exact commitments (a ferry, a reservation) can sit on day-structure blocks instead of stops.
    timed += [b for d in days for b in ((d.get("dayStructure") or {}).get("blocks") or []) if isinstance(b, dict)]
    if not any(str(item.get("startTime") or "").strip() for item in timed):
        missing.append("clock_times")
    if not _has_cost_keys(plan):
        missing.append("prices_and_costs")
    return missing


def describe_not_provided(missing: list[str]) -> str:
    lines = []
    if "clock_times" in missing:
        lines.append("- Clock times: Trailie planned this trip by time of day (morning, midday, afternoon, evening), not by the clock.")
    if "prices_and_costs" in missing:
        lines.append("- Prices and costs: Trailie did not calculate any prices, fees or trip cost estimates.")
    lines.append(
        "If the traveler asks for these, say TrailVerse did not provide them. Any figure added in this "
        "conversation is the assistant's own estimate and needs to be labeled that way, not as TrailVerse "
        "or Trailie information. Entrance fees for an NPS site are available from get_park_details."
    )
    return "\n".join(lines)


def _stop_line(stop: dict[str, Any]) -> str:
    name = stop.get("displayName") or stop.get("name") or "Stop"
    when = stop.get("startTime") or ""
    if when and stop.get("timingReason"):
        when = f"{when} ({stop['timingReason']})"
    head = f"**{name}**" + (f" — {when}" if when else "")
    note = (stop.get("note") or "").strip()
    return f"{head}: {note}" if note else head


SEASONAL_ROAD_EDGE_TEXT = (
    "drive time depends on seasonal road openings (a long detour on today's roads); "
    "no time is given, so confirm it once dates are set"
)
SEASONAL_ROAD_DATED_EDGE_TEXT = (
    "drive time depends on seasonal road openings for your dates (a long detour on today's roads); "
    "no time is given because those roads can't be confirmed open for your trip yet"
)


def _seasonal_road_edge(edge: dict[str, Any]) -> bool:
    timing = edge.get("routeTiming")
    return isinstance(timing, dict) and timing.get("seasonalRoadAccess") is True and edge.get("status") != "verified"


def drive_time_notes(plan: dict[str, Any]) -> list[str]:
    """What the trip's drive times describe, from the server's per-edge routeTiming.

    Undated trips are routed on today's roads; month-only trips for that month.
    A dated trip carries routeTiming only for a seasonal detour. Nothing is
    estimated here.
    """
    current_roads = False
    months: list[str] = []
    closures: list[str] = []
    for day in plan.get("days") or []:
        if not isinstance(day, dict):
            continue
        names = {s.get("id"): s.get("name") for s in (day.get("stops") or []) if isinstance(s, dict)}
        for edge in day.get("travelEdges") or []:
            timing = edge.get("routeTiming") if isinstance(edge, dict) else None
            if not isinstance(timing, dict) or edge.get("status") != "verified":
                continue
            if timing.get("seasonalClosureApplies") is True:
                a, b = names.get(edge.get("sourceStopId")), names.get(edge.get("targetStopId"))
                if a and b and f"{a} to {b}" not in closures:
                    closures.append(f"{a} to {b}")
            if timing.get("basis") == "current_roads":
                current_roads = True
            elif timing.get("basis") == "travel_month" and isinstance(timing.get("month"), str):
                if timing["month"] not in months:
                    months.append(timing["month"])
    notes: list[str] = []
    if closures:
        shown = " and ".join(closures[:2]) + (f" (and {len(closures) - 2} more)" if len(closures) > 2 else "")
        notes.append(
            f"Drive time from {shown} takes the long way around seasonal road closures that are in effect now "
            "and expected to last through your dates. Check road status before you go."
        )
    if current_roads:
        notes.append(
            "Drive times were measured on today's roads because this trip has no dates; "
            "seasonal road openings and closures can change them."
        )
    if months:
        notes.append(f"Drive times are estimated for {' and '.join(months)}, not exact dates.")
    return notes


def render_trip_summary(plan: dict[str, Any]) -> str:
    """Day-by-day Markdown view of a canonical TripPlan.

    Uses only fields Trailie returned: labels, dayparts, stop names and notes,
    exact times with their reason, and edge labels as written ("37 min by road").
    Nothing is added: no clocks for untimed stops, no meals, no drive estimates.
    """
    lines: list[str] = []
    for day in plan.get("days") or []:
        if not isinstance(day, dict):
            continue
        number = day.get("dayNumber") or day.get("day")
        title = f"**Day {number}" + (f" — {day['label']}" if day.get("label") else "") + "**"
        if day.get("overnightLocation"):
            title += f" · overnight {day['overnightLocation']}"
        lines.append(title)
        stops = {st.get("id"): st for st in day.get("stops") or [] if isinstance(st, dict)}
        used: set[Any] = set()
        blocks = (day.get("dayStructure") or {}).get("blocks") or []
        for block in blocks:
            if not isinstance(block, dict):
                continue
            periods = ", ".join(p.capitalize() for p in block.get("periods") or [] if isinstance(p, str))
            label = block.get("label") or ""
            block_stops = [stops[i] for i in block.get("stopIds") or [] if i in stops]
            used.update(st.get("id") for st in block_stops)
            if block_stops:
                for st in block_stops:
                    same = label.strip().lower() == str(st.get("name") or "").strip().lower()
                    lead = f"{label} → " if label and not same and len(block_stops) == 1 else ""
                    lines.append(f"- {periods + ': ' if periods else ''}{lead}{_stop_line(st)}")
            elif label:
                note = (block.get("note") or "").strip()
                lines.append(f"- {periods + ': ' if periods else ''}{label}" + (f" — {note}" if note else ""))
        for st in (day.get("stops") or []):
            if isinstance(st, dict) and st.get("id") not in used:
                window = st.get("timeWindow") or ""
                lines.append(f"- {window + ': ' if window else ''}{_stop_line(st)}")
        for edge in day.get("travelEdges") or []:
            if isinstance(edge, dict) and edge.get("label"):
                a = stops.get(edge.get("fromStopId") or edge.get("sourceStopId"), {}).get("name")
                b = stops.get(edge.get("toStopId") or edge.get("targetStopId"), {}).get("name")
                lines.append(f"- Between {a} and {b}: {edge['label']}" if a and b else f"- {edge['label']}")
            elif isinstance(edge, dict) and _seasonal_road_edge(edge):
                a = stops.get(edge.get("sourceStopId"), {}).get("name")
                b = stops.get(edge.get("targetStopId"), {}).get("name")
                if a and b:
                    dated = edge["routeTiming"].get("basis") != "current_roads"
                    text = SEASONAL_ROAD_DATED_EDGE_TEXT if dated else SEASONAL_ROAD_EDGE_TEXT
                    lines.append(f"- Between {a} and {b}: {text}")
        lines.append("")
    lines.extend(f"_{note}_" for note in drive_time_notes(plan))
    if lines and lines[-1].startswith("_"):
        lines.append("")
    for section in plan.get("narrativeSections") or []:
        if isinstance(section, dict) and section.get("markdown"):
            if section.get("heading"):
                lines.append(f"**{section['heading']}**")
            lines.append(section["markdown"].strip())
            lines.append("")
    return "\n".join(lines).strip()


def describe_save_state(outcome: dict[str, Any]) -> str:
    """One plain sentence on persistence; generation success is reported separately."""
    artifact = outcome.get("artifactStatus") or {}
    status = artifact.get("status") or outcome.get("status")
    if status == "save_failed" or str(outcome.get("mutationStatus", "")).startswith("rejected"):
        notice = artifact.get("notice") or "The answer above is usable, but the trip was not saved."
        return f"**Not saved** (save_failed): {notice}"
    if outcome.get("mutationStatus") == "accepted":
        return "Saved to this TrailVerse planning session; pass session_id to revise it."
    return "Save status was not reported."


# ---------- get_park_details ----------

def _fee_cost(value: Any) -> str:
    try:
        return f"${float(value):.2f}"
    except (TypeError, ValueError):
        return f"${value}" if value not in (None, "") else "?"


def _fee_qualifier(description: str) -> str:
    """First clause of NPS's own fee description, kept short."""
    text = _strip_html(description or "").strip()
    if not text:
        return ""
    first = re.split(r"(?<=[.;])\s", text, maxsplit=1)[0].rstrip(".;").strip()
    return _smart_truncate(first, 110)


def fee_lines(fees: list[Any]) -> list[str]:
    """Fee lines; fees that share a title carry NPS's description to tell them apart.

    Rocky Mountain lists two "Entrance - Private Vehicle" fees ($30 and $35):
    without the description they read as a contradiction.
    """
    rows = [f for f in fees if isinstance(f, dict) and f.get("title")]
    titles = [str(f["title"]).strip() for f in rows]
    lines = []
    for f, title in zip(rows, titles):
        line = f"{title}: {_fee_cost(f.get('cost'))}"
        if titles.count(title) > 1:
            qualifier = _fee_qualifier(f.get("description") or "")
            if qualifier:
                line += f" ({qualifier})"
        lines.append(line)
    return lines


def format_park_details(
    details: dict[str, Any],
    alerts: dict[str, Any] | None = None,
    weather: dict[str, Any] | None = None,
    campgrounds: dict[str, Any] | None = None,
    permits: dict[str, Any] | None = None,
    park_of_day: dict[str, Any] | None = None,
    *,
    now: datetime | None = None,
) -> tuple[dict[str, Any], str]:
    """Combine park details, alerts, weather, and daily-feed editorial into one payload.

    ``now`` exists for tests; alert freshness is judged against today in US Eastern.
    """
    outer = details.get("data") or details
    # The /details endpoint wraps the park object inside a "park" key
    park = outer.get("park") or outer
    park_code = park.get("parkCode") or park.get("code") or ""
    name = park.get("fullName") or park.get("name") or park_code

    # Normalize alert data
    # Normalize every alert first so the six shown are the newest, then put
    # safety-critical ones ahead (newest first within each group).
    alert_list = []
    if alerts:
        raw_alerts = alerts.get("data") or alerts.get("alerts") or alerts
        if isinstance(raw_alerts, list):
            today = _alert_today(now)
            normalized = [
                _normalize_alert(a, park_code=park_code, today=today)
                for a in raw_alerts
                if isinstance(a, dict)
            ]
            alert_list = _sort_alerts_newest_first(normalized)[:6]
            alert_list = (
                [a for a in alert_list if _is_high_priority_alert(a)]
                + [a for a in alert_list if not _is_high_priority_alert(a)]
            )

    # Normalize campground data
    campground_list: list[dict[str, Any]] = []
    if campgrounds:
        raw_cg = campgrounds.get("data") or campgrounds.get("campgrounds") or campgrounds
        if isinstance(raw_cg, list):
            for cg in raw_cg:
                if not isinstance(cg, dict):
                    continue
                fees = cg.get("fees") or []
                first_fee = None
                if isinstance(fees, list) and fees:
                    f = fees[0]
                    if isinstance(f, dict):
                        first_fee = f"${f.get('cost', '?')}/night"
                campground_list.append({
                    "name": cg.get("name"),
                    "totalSites": cg.get("campsites", {}).get("totalSites") if isinstance(cg.get("campsites"), dict) else None,
                    "fee": first_fee,
                    "reservationInfo": _smart_truncate(
                        _strip_html(cg.get("reservationInfo") or ""), 500
                    ) if cg.get("reservationInfo") else "",
                    "reservationUrl": cg.get("reservationUrl"),
                    "operatingHours": cg.get("operatingHours"),
                })

    # Normalize permit data (from RIDB / Recreation.gov)
    permit_list: list[dict[str, Any]] = []
    if permits:
        raw_permits = permits.get("data") or permits.get("permits") or permits
        if isinstance(raw_permits, list):
            for p in raw_permits:
                if not isinstance(p, dict):
                    continue
                permit_list.append({
                    "name": p.get("name"),
                    "type": p.get("type"),
                    "reservationUrl": p.get("reservationUrl"),
                    "lottery": "lottery" in str(p.get("description") or "").lower(),
                })

    # Normalize weather — backend nests current conditions inside data.current
    current = {}
    forecast = []
    precipitation: list[str] = []
    seasonal = {}
    if weather:
        w = weather.get("data") or weather
        # Current conditions may be at top level or nested in a "current" key
        cur = w.get("current") or w
        current = {
            "tempF": cur.get("tempF") or cur.get("temperature") or cur.get("temp"),
            "description": cur.get("description") or cur.get("condition"),
            "humidity": cur.get("humidity"),
            "windMph": cur.get("windMph") or cur.get("windSpeed") or cur.get("wind"),
            "feelsLike": cur.get("feelsLike"),
            "uvIndex": cur.get("uvIndex"),
        }
        # Seasonal averages (summer/winter/spring/fall highs and lows)
        seasonal = w.get("seasonal") or {}
        # Forecast if available: only the days the backend has in full
        fc = w.get("forecast") or []
        if isinstance(fc, list):
            forecast = [
                {
                    "date": f.get("date"),
                    # 0°F is a temperature, not a missing one
                    "highF": f.get("highF") if f.get("highF") is not None else f.get("high"),
                    "lowF": f.get("lowF") if f.get("lowF") is not None else f.get("low"),
                    "description": f.get("description") or f.get("condition"),
                }
                for f in fc[:7]
            ]
            precipitation = [_format_precipitation(f) for f in fc[:7]]

    # Daily feed editorial (only surface if the feed is actually about this park)
    editorial: dict[str, Any] | None = None
    if park_of_day:
        pod = park_of_day.get("data") or park_of_day
        pod_code = (pod.get("parkCode") or "").lower()
        # Only include if the feed is about the requested park. This prevents
        # surfacing stale "park of the day" content for an unrelated park.
        if not pod_code or pod_code == park_code.lower():
            editorial = {
                "leadInsight": pod.get("leadInsight") or pod.get("summary"),
                "weatherInsight": pod.get("weatherAnalysis") or pod.get("weatherInsight"),
                "skyInsight": pod.get("skyAnalysis") or pod.get("skyInsight"),
                "atAGlance": pod.get("atAGlance"),
            }
            # Drop the dict if every value is None
            if not any(editorial.values()):
                editorial = None

    maps_url = _google_maps_point_url(park.get("latitude"), park.get("longitude"), name)
    directions_info = park.get("directionsInfo") or ""
    directions_for_widget = (
        _smart_truncate(_strip_html(directions_info), 480) if directions_info else ""
    )

    structured = {
        "kind": "park_details",
        "parkCode": park_code,
        "name": name,
        "designation": park.get("designation"),
        "states": park.get("states"),
        "description": park.get("description") or park.get("summary"),
        "heroImage": _pick_image(park),
        "images": _pick_images(park, 6),
        "activities": _pick_activities(park),
        "entranceFees": park.get("entranceFees") or [],
        "operatingHours": park.get("operatingHours") or [],
        "addresses": park.get("addresses") or [],
        "weather": {"current": current, "forecast": forecast, "seasonal": seasonal},
        "alerts": alert_list,
        "campgrounds": campground_list,
        "permits": permit_list,
        "editorial": editorial,
        "directionsInfo": directions_for_widget or None,
        "links": {
            "trailverse": f"{WEB_BASE}/parks/{park_code}",
            "planTrip": f"{WEB_BASE}/plan-ai?parkCode={park_code}",
            "maps": maps_url,
        },
    }

    # Build a COMPLETE pre-formatted response in the Trailie voice.
    # Claude should relay this as-is rather than reformat it.
    text_lines = [f"# {name}"]
    if park.get("states"):
        text_lines[0] += f" — {park['states']}"

    # One photo: every extra image line is tokens the model reads and rarely uses.
    photos_md = _format_images_markdown(park, limit=1)
    if photos_md:
        text_lines.append("")
        text_lines.append(photos_md)

    # Lead with alerts — they affect the trip (NPS often only links out for full text)
    if alert_list:
        text_lines.append("\n## Active Alerts")
        closures = [a for a in alert_list if _is_high_priority_alert(a)]
        info_alerts = [a for a in alert_list if a not in closures]
        for a in closures:
            text_lines.append(_format_alert_markdown(a, high_priority=True))
        if info_alerts:
            if closures:
                text_lines.append("")
            for a in info_alerts:
                text_lines.append(_format_alert_markdown(a, high_priority=False))

    # None means the check itself failed; an empty list means NPS lists none.
    if alerts is None:
        text_lines.append("\n## Active Alerts")
        text_lines.append(
            "The NPS alerts check failed just now, so alerts and closures are unknown. "
            f"Check the [NPS alerts page]({nps_alerts_url(park_code)}) before going."
        )
    elif not alert_list:
        text_lines.append("\nNPS lists no active alerts for this park right now.")

    text_lines.append(
        "\n_These are the alerts NPS has posted. Whether a specific road, trail or parking "
        "area is open today can be on the park's own conditions pages: get_live_conditions "
        "reads those._"
    )

    # Weather section — cite actual numbers, or note unavailability
    has_weather = current and current.get("tempF") is not None
    if not has_weather and not forecast and not seasonal:
        text_lines.append(f"\n## Weather")
        text_lines.append("Live weather data is temporarily unavailable. Check [current conditions on NPS.gov](https://www.nps.gov/{}/planyourvisit/conditions.htm) before your trip.".format(park_code))
    if has_weather:
        text_lines.append(f"\n## Right Now")
        wx = f"**{current['tempF']}°F**"
        if current.get("description"):
            wx += f", {current['description']}"
        if current.get("feelsLike") is not None:
            wx += f" (feels like {current['feelsLike']}°F)"
        text_lines.append(wx)
        details = []
        if current.get("humidity"):
            details.append(f"Humidity: {current['humidity']}%")
        if current.get("windMph"):
            details.append(f"Wind: {current['windMph']} mph")
        if current.get("uvIndex") is not None:
            details.append(f"UV: {current['uvIndex']}")
        if details:
            text_lines.append(" | ".join(details))

    if forecast:
        text_lines.append("\n**Forecast:**")
        for f, wet in zip(forecast, precipitation):
            fc_line = f"- {_format_forecast_date(f.get('date'))}: "
            if f.get("highF") is not None and f.get("lowF") is not None:
                fc_line += f"{f['highF']}°F / {f['lowF']}°F"
            elif f.get("highF") is not None:
                fc_line += f"high {f['highF']}°F"
            details = [d for d in (f.get("description"), wet) if d]
            if details:
                fc_line += f" — {', '.join(details)}"
            text_lines.append(fc_line)
        text_lines.append(
            f"_The forecast ends on {_format_forecast_date(forecast[-1].get('date'))}. "
            "For later dates, give these days and say where the forecast ends._"
        )
    elif seasonal:
        text_lines.append("\n**Seasonal temps** (plan accordingly):")
        for season in ("spring", "summer", "fall", "winter"):
            s = seasonal.get(season)
            if isinstance(s, dict) and s.get("high") is not None:
                text_lines.append(f"- {season.capitalize()}: {s['high']}°F high / {s['low']}°F low")

    # Crowd level
    if editorial and editorial.get("atAGlance"):
        glance = editorial["atAGlance"]
        if isinstance(glance, dict) and glance.get("crowdLevel"):
            text_lines.append(f"\n**Estimated crowds:** {glance['crowdLevel']} ({CROWD_ESTIMATE_NOTE})")

    # The park itself
    desc = park.get("description") or park.get("summary")
    if desc:
        text_lines.append(f"\n## The Park")
        text_lines.append(desc)

    # Activities
    activities = _pick_activities(park)
    if activities:
        text_lines.append(f"\n## What You Can Do")
        text_lines.append(", ".join(activities))

    # Fees & hours
    fees = park.get("entranceFees") or []
    hours = park.get("operatingHours") or []
    if fees or hours:
        text_lines.append(f"\n## Logistics")
    if fees:
        text_lines.append("**Entrance fees:**")
        for line in fee_lines(fees[:6]):
            text_lines.append(f"- {line}")
    if hours:
        text_lines.append("\n**Hours:**")
        for h in hours:
            if isinstance(h, dict):
                hname = h.get("name") or "Standard"
                hdesc = _strip_html(h.get("description") or "")
                if hdesc:
                    text_lines.append(f"- {hname}: {_smart_truncate(hdesc, 500)}")
                else:
                    text_lines.append(f"- {hname}")

    # Campgrounds — real reservation data from NPS API (top 5, most sites first)
    if campground_list:
        sorted_cg = sorted(
            campground_list,
            key=lambda c: int(c.get("totalSites") or 0),
            reverse=True,
        )
        top_cg = sorted_cg[:5]
        text_lines.append(f"\n## Campgrounds ({len(campground_list)} total — top {len(top_cg)} shown)")
        for cg in top_cg:
            cg_name = cg.get("name") or "Unnamed"
            parts = [f"**{cg_name}**"]
            if cg.get("totalSites"):
                parts.append(f"{cg['totalSites']} sites")
            if cg.get("fee"):
                parts.append(cg["fee"])
            line = " — ".join(parts)
            text_lines.append(line)
            if cg.get("reservationInfo"):
                text_lines.append(f"  {cg['reservationInfo']}")
            if cg.get("reservationUrl"):
                text_lines.append(f"  [Book on Recreation.gov]({cg['reservationUrl']})")

    # Permits & timed entry — from Recreation.gov (RIDB)
    # NOTE: RIDB lists facilities that may not be active every year.
    # Timed entry policies change annually (e.g. Yosemite, Arches, Glacier
    # dropped timed entry for 2026). We use cautious wording accordingly.
    if permit_list:
        has_timed = any(
            (p.get("type") or "").lower() in ("timed entry", "timed-entry")
            for p in permit_list
        )
        text_lines.append(f"\n## Permits & Reservations")
        if has_timed:
            text_lines.append("⚠️ Timed-entry listings below come from Recreation.gov and do NOT confirm the requirement is active for your dates. Do not state timed entry is required — say \"check Recreation.gov to see if timed entry is currently needed\" and link the URL.")
        for p in permit_list:
            pname = p.get("name") or "Permit"
            ptype = p.get("type") or ""
            url = p.get("reservationUrl") or ""
            is_timed = ptype.lower() in ("timed entry", "timed-entry")
            # Surface the allocation method only when the Recreation.gov text states it.
            method = " — Recreation.gov lists this as a lottery permit" if p.get("lottery") else ""
            if url:
                if is_timed:
                    text_lines.append(f"- **{pname}** [Timed Entry — STATUS UNKNOWN]: [Check if needed on Recreation.gov]({url})")
                else:
                    text_lines.append(f"- **{pname}** [Permit]{method}: [Details on Recreation.gov]({url})")
            else:
                text_lines.append(f"- **{pname}** [{ptype}]")
    else:
        text_lines.append(f"\n## Permits & Reservations")
        text_lines.append("No permit or timed-entry requirements found on Recreation.gov for this park.")

    # Getting there — Google Maps link
    if maps_url:
        text_lines.append(f"\n## Getting There")
        text_lines.append(f"[Open in Google Maps]({maps_url})")
        if directions_for_widget:
            text_lines.append(
                _smart_truncate(_strip_html(directions_info), 1200)
            )

    # Editorial insight
    if editorial and editorial.get("leadInsight"):
        text_lines.append(f"\n## Insider Tip")
        text_lines.append(editorial["leadInsight"])

    # TrailVerse link
    text_lines.append(f"\n---\nExplore more on [TrailVerse]({WEB_BASE}/parks/{park_code}) | [Plan a trip]({WEB_BASE}/plan-ai?parkCode={park_code})")

    text = "\n".join(text_lines)
    return structured, text


def _pick_image(park: dict[str, Any]) -> str | None:
    images = park.get("images") or []
    if isinstance(images, list) and images:
        first = images[0]
        if isinstance(first, dict):
            return first.get("url")
    return park.get("heroImage") or park.get("image")


def _pick_images(park: dict[str, Any], limit: int = 6) -> list[dict[str, str | None]]:
    """Return up to `limit` gallery images as lightweight dicts (deduped by URL)."""
    images = park.get("images") or []
    result: list[dict[str, str | None]] = []
    seen: set[str] = set()
    if isinstance(images, list):
        for img in images:
            if isinstance(img, dict) and img.get("url"):
                url = img["url"]
                if url in seen:
                    continue
                seen.add(url)
                result.append({
                    "url": url,
                    "altText": img.get("altText") or img.get("title"),
                    "title": img.get("title"),
                })
                if len(result) >= limit:
                    break
    return result


# NPS lists activities alphabetically, umbrella categories included, so taking
# the first few produced "Known for arts and culture, auto and ATV" for
# Yellowstone and dropped hiking from Glacier entirely. Signature visitor
# activities come first; umbrella categories and amenities go last.
_ACTIVITY_PRIORITY = [
    "hiking", "wildlife watching", "scenic driving", "camping", "backcountry camping",
    "stargazing", "astronomy", "paddling", "kayaking", "canoeing", "boating", "boat tour",
    "fishing", "birdwatching", "horseback riding", "biking", "mountain biking",
    "swimming", "snorkeling", "climbing", "rock climbing", "caving",
    "snowshoeing", "cross-country skiing", "downhill skiing", "guided tours",
    "ranger programs", "junior ranger program", "museum exhibits", "living history",
    "historic sites", "picnicking",
]
_ACTIVITY_RANK = {name: i for i, name in enumerate(_ACTIVITY_PRIORITY)}
_ACTIVITY_LAST = frozenset({
    "arts and culture", "auto and atv", "cultural demonstrations", "live music",
    "shopping", "food", "dining", "gift shop and souvenirs", "bookstore and park store",
    "park film", "self-guided tours - auto", "self-guided tours - walking",
    "craft demonstrations", "theater", "pet friendly",
})


def rank_activity_names(names: list[str]) -> list[str]:
    """Order activity names by visitor relevance, keeping NPS order as tiebreak."""
    seen: set[str] = set()
    unique = []
    for name in names:
        key = (name or "").strip().lower()
        if key and key not in seen:
            seen.add(key)
            unique.append(name.strip())

    def key(item: tuple[int, str]) -> tuple[int, int, int]:
        idx, name = item
        lower = name.lower()
        if lower in _ACTIVITY_RANK:
            return (0, _ACTIVITY_RANK[lower], idx)
        if lower in _ACTIVITY_LAST:
            return (2, 0, idx)
        return (1, 0, idx)

    return [name for _, name in sorted(enumerate(unique), key=key)]


def _pick_activities(park: dict[str, Any]) -> list[str]:
    acts = park.get("activities") or []
    if isinstance(acts, list):
        names = [a.get("name") if isinstance(a, dict) else str(a) for a in acts]
        return rank_activity_names([n for n in names if n])[:12]
    return []


# ---------- compare_parks ----------

# For the 64 national parks the crowd level is the usual one for the month, from
# visitor counts. Elsewhere it is an estimate from the park's type, the season, the
# weekday and holidays. Neither is live, so it always says which one it is.
CROWD_COUNT_NOTE = "usual for this month, from National Park Service visitor counts for 2021 to 2025, not live"
CROWD_ESTIMATE_NOTE = "TrailVerse estimate from season, weekday and holidays, not a visitor count"


def _crowd_note(parks: list[dict[str, Any]], counted: set[str]) -> str:
    """Where the crowd levels in the table come from. ``counted``: names of parks with visitor counts."""
    names = [p["name"] for p in parks if p.get("crowdLevel")]
    from_counts = [n for n in names if n in counted]
    if len(from_counts) == len(names):
        return CROWD_COUNT_NOTE
    if not from_counts:
        return CROWD_ESTIMATE_NOTE
    others = [n for n in names if n not in counted]
    return f"{_join_names(from_counts)}: {CROWD_COUNT_NOTE}. {_join_names(others)}: {CROWD_ESTIMATE_NOTE}"


_CROWD_ORDER = {"very low": 1, "low": 2, "moderate": 3, "high": 4, "very high": 5}


def _join_names(names: list[str]) -> str:
    names = [n for n in names if n]
    if len(names) <= 1:
        return "".join(names)
    if len(names) == 2:
        return f"{names[0]} and {names[1]}"
    return ", ".join(names[:-1]) + f", and {names[-1]}"


def _numeric_temp(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    try:
        return float(str(value).replace("°F", "").strip())
    except (TypeError, ValueError):
        return None


def _unique_extreme(parks: list[dict[str, Any]], key, *, lowest: bool) -> dict[str, Any] | None:
    """Return the single park strictly better than every other on ``key``.

    None when any value is missing or the best value is shared (a tie) — the
    old formatter crowned the first park on ties ("less crowded than …" when
    every park was Moderate).
    """
    values = [(key(p), p) for p in parks]
    if len(values) < 2 or any(v is None for v, _ in values):
        return None
    best = min(v for v, _ in values) if lowest else max(v for v, _ in values)
    winners = [p for v, p in values if v == best]
    return winners[0] if len(winners) == 1 else None


def _crowd_rank(p: dict[str, Any]) -> int | None:
    return _CROWD_ORDER.get(str(p.get("crowdLevel") or "").strip().lower())


def _shared_names(shared: Any) -> list[str]:
    out: list[str] = []
    for item in shared if isinstance(shared, list) else []:
        name = item.get("name") if isinstance(item, dict) else item
        if name:
            out.append(str(name))
    return out


# ---- compare strengths: only what sets one park apart from the others ----

# Amenities and umbrella categories every park lists; never a reason to pick one.
_GENERIC_STRENGTH_ACTIVITIES = _ACTIVITY_LAST | frozenset({
    "junior ranger program", "picnicking", "park film", "guided tours",
    "ranger programs", "museum exhibits", "hands-on", "self-guided tours",
})
_FEATURE_TOPIC_WORDS = (
    "night sky", "dark sk", "geolog", "canyon", "arch", "hoodoo", "cave",
    "waterfall", "glacier", "volcan", "lake", "river", "forest", "desert",
    "mountain", "fossil", "coast", "ocean", "dune", "wilderness", "wildlife",
    "rock", "hot spring", "geyser", "reef", "island", "swamp", "wetland",
)


_FEE_PASS = re.compile(r"america the beautiful|annual pass|interagency|senior pass|military pass|access pass|lifetime", re.I)
_FEE_BOOKING = re.compile(r"reservation|timed[\s-]*entry|day-use[\s-]*permit", re.I)
_FEE_NOT_VISITOR = re.compile(r"^commercial|education/academic|^nonresident", re.I)
_FEE_VEHICLE = re.compile(r"\b(private\s+vehicle|vehicle\s+pass|automobile|per\s+vehicle)\b", re.I)
_FEE_MOTORCYCLE = re.compile(r"\bmotorcycle\b", re.I)
_FEE_PERSON = re.compile(r"\bper\s+person\b", re.I)


def _entry_fee(fees: Any) -> dict[str, Any] | None:
    """The fee a family pays to drive in, the one the website shows as the entrance fee.

    NPS lists fees in no useful order: Acadia's first is a $6 car booking for Cadillac road.
    None when a park lists only tour tickets or bookings, which are not a price to get in.
    """
    rows = [f for f in fees if isinstance(f, dict) and f.get("cost") is not None] if isinstance(fees, list) else []

    def title(f: dict[str, Any]) -> str:
        return str(f.get("title") or "").strip()

    def is_entry(f: dict[str, Any]) -> bool:
        if _FEE_NOT_VISITOR.search(title(f)):
            return False
        if _FEE_VEHICLE.search(title(f)) or _FEE_PERSON.search(title(f)):
            return True
        return not (_FEE_PASS.search(title(f)) or _FEE_BOOKING.search(f"{title(f)} {f.get('description') or ''}"))

    def rank(f: dict[str, Any]) -> tuple[int, float]:
        kind = next((n for n, p in ((3, _FEE_VEHICLE), (2, _FEE_MOTORCYCLE), (1, _FEE_PERSON)) if p.search(title(f))), 0)
        try:
            return kind, float(str(f.get("cost")).replace("$", "").replace(",", ""))
        except ValueError:
            return kind, 0.0

    return max(filter(is_entry, rows), key=rank, default=None)


def _fee_value(raw_park: dict[str, Any], shown_fee: Any) -> float | None:
    """The same entry fee the comparison table shows, or None when unknown.

    Never the largest of all listed fees (commercial or annual-pass rows would
    make a cheaper park look dearer), and never guessed as free.
    """
    if shown_fee not in (None, ""):
        try:
            return float(str(shown_fee).replace("$", "").replace(",", "").strip())
        except (TypeError, ValueError):
            pass
    fees = raw_park.get("entranceFees")
    if isinstance(fees, list):
        for f in fees:
            if isinstance(f, dict) and "private vehicle" in str(f.get("title") or "").lower():
                try:
                    return float(str(f.get("cost")).replace("$", "").replace(",", ""))
                except (TypeError, ValueError):
                    return None
    return None


def _topic_names(raw_park: dict[str, Any]) -> list[str]:
    out: list[str] = []
    for t in raw_park.get("topics") or []:
        name = t.get("name") if isinstance(t, dict) else t
        if name and str(name).strip() not in out:
            out.append(str(name).strip())
    return out


def _rank_topics(names: list[str]) -> list[str]:
    def key(item: tuple[int, str]) -> tuple[int, int]:
        idx, name = item
        lower = name.lower()
        return (0 if any(w in lower for w in _FEATURE_TOPIC_WORDS) else 1, idx)
    return [n for _, n in sorted(enumerate(names), key=key)]


def _join_lower(names: list[str]) -> str:
    return _join_names([n.lower() for n in names])


def _compare_strengths(ctx: list[dict[str, Any]]) -> list[list[str]]:
    """Per-park strength phrases built only from data the compare call returned.

    Each phrase describes what one park has that the others do not, so two parks
    with the same activity list no longer both read "Known for hiking, …". A
    phrase that comes out the same for every park is dropped.
    """
    n = len(ctx)
    if n < 2:
        return [[] for _ in ctx]
    slots: list[list[str | None]] = []

    # Designation (National Park vs National Monument, …)
    slots.append([(c.get("designation") or None) for c in ctx])

    # Activities and NPS themes one park lists and at least one other does not.
    def distinct(field: str, i: int) -> list[str]:
        others = [ctx[j][field] for j in range(n) if j != i]
        if not ctx[i][field] or any(not o for o in others):
            return []  # no data for some park: "missing" would read as "absent"
        common = set.intersection(*[{x.lower() for x in o} for o in others])
        return [x for x in ctx[i][field] if x.lower() not in common]

    def others_phrase(i: int) -> str:
        if n == 2:
            return f"not for {ctx[1 - i]['name']}"
        return "not for every other park compared"

    acts_slot: list[str | None] = []
    topics_slot: list[str | None] = []
    for i in range(n):
        acts = [a for a in distinct("activities", i)
                if a.lower() not in _GENERIC_STRENGTH_ACTIVITIES][:3]
        acts_slot.append(f"NPS lists {_join_lower(acts)} here ({others_phrase(i)})" if acts else None)
        topics = _rank_topics(distinct("topics", i))[:2]
        topics_slot.append(f"NPS themes include {_join_names(topics)}" if topics else None)
    slots.extend([acts_slot, topics_slot])

    # Fees: free entry, or the single lowest fee.
    fees = [c.get("feeValue") for c in ctx]
    fee_slot: list[str | None] = [None] * n
    if all(f is not None for f in fees) and len(set(fees)) > 1:
        lowest = min(fees)
        winners = [i for i, f in enumerate(fees) if f == lowest]
        if len(winners) == 1:
            i = winners[0]
            fee_slot[i] = "free entry" if lowest == 0 else f"lowest entry fee here (${lowest:.2f})"
    slots.append(fee_slot)

    # TrailVerse rating, only when one park is strictly ahead with real reviews.
    rating_slot: list[str | None] = [None] * n
    rated = [(_numeric_temp(c.get("rating")), c.get("reviewCount") or 0) for c in ctx]
    if all(r is not None and r > 0 and cnt >= 3 for r, cnt in rated):
        best = max(r for r, _ in rated)
        winners = [i for i, (r, _) in enumerate(rated) if r == best]
        if len(winners) == 1:
            i = winners[0]
            rating_slot[i] = f"highest TrailVerse rating here ({best:g} from {rated[i][1]} reviews)"
    slots.append(rating_slot)

    out: list[list[str]] = [[] for _ in range(n)]
    for slot in slots:
        if all(v is not None for v in slot) and len(set(slot)) == 1:
            continue  # the same for every park: not a strength
        for i, v in enumerate(slot):
            if v:
                out[i].append(v)
    return out


def straight_line_gaps(parks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Great-circle miles between consecutive parks, from catalog coordinates."""
    from .geo import haversine_miles, park_coords

    gaps: list[dict[str, Any]] = []
    for a, b in zip(parks, parks[1:]):
        ca, cb = park_coords(a), park_coords(b)
        if ca is None or cb is None:
            continue
        miles = haversine_miles(ca[0], ca[1], cb[0], cb[1])
        gaps.append({"from": a.get("name") or a.get("parkCode"), "to": b.get("name") or b.get("parkCode"),
                     "miles": int(round(miles)) if miles >= 10 else round(miles, 1)})
    return gaps


def format_compare(
    compare: dict[str, Any],
    summary: dict[str, Any] | None = None,
    unresolved: list[dict[str, Any]] | None = None,
) -> tuple[dict[str, Any], str]:
    """Format the compare response into a table-ready widget payload.

    ``unresolved`` lists requested parks that could not be matched; they are
    reported at the top so a partial comparison is never presented as complete.
    """
    parks_raw = compare.get("data") or compare.get("parks") or []
    if isinstance(parks_raw, dict) and "parks" in parks_raw:
        parks_raw = parks_raw["parks"]

    parks: list[dict[str, Any]] = []
    strength_ctx: list[dict[str, Any]] = []
    counted: set[str] = set()
    for p in parks_raw if isinstance(parks_raw, list) else []:
        code = p.get("parkCode") or p.get("code")

        # crowdLevel: nested object → string
        crowd = p.get("crowdLevel")
        if isinstance(crowd, dict):
            if crowd.get("source") == "visitor_counts":
                counted.add(p.get("fullName") or p.get("name"))
            crowd = crowd.get("level") or crowd.get("crowdLevel") or "Unknown"

        # rating: nested in reviews object
        reviews = p.get("reviews") or {}
        rating = p.get("rating") or (reviews.get("averageRating") if isinstance(reviews, dict) else None)
        review_count = p.get("reviewCount") or (reviews.get("totalReviews") if isinstance(reviews, dict) else None)

        # temperature: nested in weather.current
        weather = p.get("weather") or {}
        # When its weather service fails, the backend sends an estimate marked "fallback".
        # That is not a reading, so the temperature is left out.
        real_wx = isinstance(weather, dict) and weather.get("source") != "fallback"
        current_wx = weather.get("current") or {} if real_wx else {}
        temp = p.get("currentTempF") or current_wx.get("temperature")

        # entrance fee: nested in entranceFees array
        fee = p.get("entranceFee")
        if not fee:
            primary = _entry_fee(p.get("entranceFees"))
            if primary:
                cost = primary.get("cost")
                if cost is not None:
                    try:
                        fee = f"${float(cost):.2f}"
                    except (ValueError, TypeError):
                        fee = str(cost)

        # activities: nested in activities array or topActivities
        top_acts = list(p.get("topActivities") or [])
        if not top_acts:
            acts_arr = p.get("activities") or []
            if isinstance(acts_arr, list):
                for a in acts_arr:
                    name = a.get("name") if isinstance(a, dict) else str(a)
                    if name:
                        top_acts.append(name)
        top_acts = rank_activity_names([str(a) for a in top_acts if a])

        strength_ctx.append({
            "name": p.get("fullName") or p.get("name") or code or "this park",
            "designation": (p.get("designation") or "").strip(),
            "activities": top_acts,
            "topics": _topic_names(p),
            "feeValue": _fee_value(p, fee),
            "rating": rating,
            "reviewCount": review_count,
        })
        parks.append({
            "parkCode": code,
            "name": p.get("fullName") or p.get("name"),
            "designation": p.get("designation"),
            "states": p.get("states"),
            "latitude": p.get("latitude"),
            "longitude": p.get("longitude"),
            "rating": rating,
            "reviewCount": review_count,
            "currentTempF": temp,
            "crowdLevel": crowd,
            "entranceFee": fee,
            "topActivities": top_acts[:5],
            "heroImage": _pick_image(p),
            "link": f"{WEB_BASE}/parks/{code}" if code else None,
        })

    for park, strengths in zip(parks, _compare_strengths(strength_ctx)):
        park["strengths"] = strengths
    for park, ctx in zip(parks, strength_ctx):
        others = {a.lower() for o in strength_ctx if o is not ctx for a in o["activities"]}
        park["uniqueActivities"] = [
            a for a in ctx["activities"]
            if a.lower() not in others and a.lower() not in _GENERIC_STRENGTH_ACTIVITIES
        ][:5]

    shared: list[str] = []
    if summary:
        s_data = summary.get("data") or summary
        shared = _shared_names(s_data.get("sharedHighlights") or s_data.get("commonActivities") or [])

    # Leads are computed here from the per-park values in the table, and only
    # when one park is strictly ahead. The backend summary's bestOverall /
    # leastCrowded pick the first park on ties, so they are not used for text.
    least_crowded = _unique_extreme(parks, _crowd_rank, lowest=True)
    warmest = _unique_extreme(parks, lambda p: _numeric_temp(p.get("currentTempF")), lowest=False)
    highlights = {
        "bestOverall": None,
        "lowerCrowd": least_crowded.get("name") if least_crowded else None,
        "warmest": warmest.get("name") if warmest else None,
        "crowdTie": least_crowded is None,
        "sharedHighlights": shared,
    }

    codes = [p["parkCode"] for p in parks if p.get("parkCode")]
    directions_url = _google_maps_directions_url(parks)
    unresolved = [u for u in (unresolved or []) if u]
    structured = {
        "kind": "compare",
        "parks": parks,
        "highlights": highlights,
        "unresolved": unresolved,
        "complete": not unresolved,
        "links": {
            "continueOnWebsite": f"{WEB_BASE}/compare?parks={','.join(codes)}" if codes else f"{WEB_BASE}/compare",
            "planRoadTrip": f"{WEB_BASE}/plan-ai?parks={','.join(codes)}" if codes else None,
            "directionsUrl": directions_url,
        },
    }

    names = [p["name"] for p in parks if p.get("name")]
    text_lines: list[str] = []

    if unresolved:
        missing = "; ".join(
            f"'{u.get('input')}' — {u.get('reason')}" for u in unresolved
        )
        text_lines.append(
            f"⚠️ **Partial comparison:** {len(unresolved)} requested park(s) could not be "
            f"matched and are NOT included: {missing}"
        )
        text_lines.append("")

    text_lines.append(f"Here's how {_join_names(names)} compare right now:")
    leads: list[str] = []
    if least_crowded:
        others = [p for p in parks if p is not least_crowded]
        detail = ", ".join(f"{p['name']}: {p.get('crowdLevel')}" for p in others)
        leads.append(
            f"**Lightest estimated crowds: {least_crowded['name']}** "
            f"({least_crowded.get('crowdLevel')}; {detail})."
        )
    elif all(_crowd_rank(p) is not None for p in parks) and len({_crowd_rank(p) for p in parks}) == 1:
        leads.append(f"Estimated crowd levels are the same ({parks[0].get('crowdLevel')} at every park).")
    if warmest:
        leads.append(f"Warmest right now: {warmest['name']} ({warmest.get('currentTempF')}°F).")
    text_lines.extend(leads)

    # Comparison table
    text_lines.append("\n## Side-by-Side")
    header = "| | " + " | ".join(p.get("name") or "?" for p in parks) + " |"
    sep = "|---|" + "|".join(["---"] * len(parks)) + "|"
    text_lines.append(header)
    text_lines.append(sep)
    text_lines.append("| **Temp** | " + " | ".join(
        f"{p['currentTempF']}°F" if p.get("currentTempF") is not None else "—" for p in parks
    ) + " |")
    text_lines.append("| **Estimated crowds** | " + " | ".join(
        str(p.get("crowdLevel") or "—") for p in parks
    ) + " |")
    text_lines.append("| **Entry fee** | " + " | ".join(
        str(p.get("entranceFee") or "—") for p in parks
    ) + " |")
    # Activities NPS lists for one park and not the others. The same top three
    # ("Hiking, Wildlife Watching, Camping") in every column told the reader nothing.
    text_lines.append("| **Activities NPS lists only for this park** | " + " | ".join(
        ", ".join(p.get("uniqueActivities", [])[:3]) or "—" for p in parks
    ) + " |")
    text_lines.append("| **Location** | " + " | ".join(
        p.get("states") or "—" for p in parks
    ) + " |")
    if any(p.get("crowdLevel") for p in parks):
        text_lines.append(f"\n_Estimated crowds: {_crowd_note(parks, counted)}._")

    apart = straight_line_gaps(parks)
    structured["straightLineMiles"] = apart
    if directions_url or apart:
        text_lines.append("\n## Getting Between Them")
        for gap in apart:
            text_lines.append(
                f"- {gap['from']} to {gap['to']}: about {gap['miles']} miles in a straight line (driving is longer)."
            )
        if directions_url:
            text_lines.append(
                f"[Route on Google Maps]({directions_url}) — open for drive times; TrailVerse does not compute them here."
            )

    # Strengths say what sets each park apart; a line every park would share
    # (e.g. "Known for hiking" for Zion and Bryce alike) is not printed.
    if any(p.get("strengths") for p in parks):
        text_lines.append("\n## Strengths")
        for p in parks:
            pname = p.get("name") or "Unknown"
            facts = p.get("strengths") or []
            if facts:
                body = "; ".join(facts)
                text_lines.append(f"- **{pname}**: {body[0].upper()}{body[1:]}.")
            else:
                text_lines.append(f"- **{pname}**: Nothing in the NPS data returned sets it apart from the others here.")

    if shared:
        lead = "Both offer" if len(parks) == 2 else f"All {len(parks)} offer"
        text_lines.append(f"\n{lead}: {', '.join(shared)}")

    both = "both" if len(parks) == 2 else "these parks"
    text_lines.append(f"\n---\nFull comparison on [TrailVerse]({structured['links']['continueOnWebsite']})")
    if structured["links"].get("planRoadTrip"):
        text_lines.append(f" | [Plan a trip covering {both}]({structured['links']['planRoadTrip']})")

    text = "\n".join(text_lines)
    return structured, text


# ---------- search_parks ----------

def _search_framing_sentence(query: str | None, park_count: int) -> str:
    """One-line intro: what this list is optimized for."""
    if not query or not query.strip():
        return (
            f"TrailVerse ranked **{park_count}** NPS sites from live data. "
            "Best fits first."
        )
    q = query.lower()
    goals: list[str] = []
    if re.search(r"\b(quiet|peaceful|calm|less crowded|underrated)\b", q):
        goals.append("peaceful pace over headline-park crowds")
    if re.search(r"\b(couples?|romantic|honeymoon)\b", q):
        goals.append("scenery and shared experiences for two")
    if re.search(r"\b(beginners?|first[- ]?time|first visit)\b", q):
        goals.append("easier trails and low-stress planning")
    if re.search(r"\b(photography|photo spots?|scenic shots?)\b", q):
        goals.append("views and photo-friendly landscapes")
    if re.search(r"\bnational\s+parks?\b", q) and not re.search(
        r"\b(lakeshores?|seashores?|monuments?)\b", q
    ):
        goals.append("National Park designations only")
    if re.search(
        r"\b(cool|cooler|beat the heat|escape the heat|mild)\b", q
    ) and re.search(r"\b(july|summer|june|august)\b", q):
        goals.append("cooler summer weather")
    # Describe the result only. Tool output must not tell the host model how to
    # present it (directory review rejects instructions embedded in results).
    if not goals:
        return f"TrailVerse ranked **{park_count}** NPS sites from live data, best fits first."
    return f"TrailVerse ranked **{park_count}** parks for **{', '.join(goals)}**, best fits first."


def _search_headline(query: str | None) -> str:
    if not query or not query.strip():
        return "NPS sites for you"
    headline = query.strip().rstrip("?").strip()
    if len(headline) > 80:
        headline = headline[:77] + "…"
    return headline[0].upper() + headline[1:] if headline else "NPS sites for you"


_PARK_LOGISTICS_NOTES: dict[str, str] = {
    "wrst": "Alaska bush country — usually fly or long drive from Anchorage; multi-day trip.",
    "glba": "Southeast Alaska — most visitors arrive by cruise or floatplane.",
    "katm": "Alaska interior — bush plane or long drive; short summer window.",
    "dena": "Alaska — one road in; book lodges and transit early.",
    "isro": "Lake Superior island — ferry or seaplane; reserve boats early.",
    "chis": "California islands — boat or plane from Ventura/Oxnard only.",
    "dryv": "Florida Keys reef — boat or seaplane; check weather.",
    "glac": "Going-to-the-Sun Road opens mid-summer only; lodging books early.",
}


def _miles(value: Any) -> str:
    return f"about {value:,} mi" if isinstance(value, int) else f"about {value} mi"


def _search_park_block(
    p: dict[str, Any],
    rank: int,
    generic_reasons: frozenset[str] = frozenset(),
    origin: dict[str, Any] | None = None,
) -> list[str]:
    """One park entry for search tool text — complete enough to send as the user reply."""
    pname = p.get("name", "Unknown")
    states = p.get("states") or ""
    state_bit = f" ({states})" if states else ""
    code = (p.get("parkCode") or "").lower()
    logistics = _PARK_LOGISTICS_NOTES.get(code)
    title_suffix = " · Logistics" if logistics else ""
    lines = [f"### {rank}. {pname}{state_bit}{title_suffix}"]
    match_reason = p.get("matchReason")
    if match_reason in generic_reasons:
        match_reason = None
    summary = p.get("summary") or ""
    # The park's own description first: a reason shared by every result
    # ("Low-stress and peaceful…" five times) says nothing about this park.
    if origin is not None and p.get("distanceMiles") is not None:
        lines.append(
            f"**Distance:** {_miles(p['distanceMiles'])} from {origin.get('name')} (straight line)"
        )
    if summary:
        lines.append(summary)
    if match_reason:
        lines.append(f"**Why it matches:** {match_reason}")
    if logistics:
        lines.append(f"**Planning:** {logistics}")
    link_parts = []
    if p.get("link"):
        link_parts.append(f"[Details on TrailVerse]({p['link']})")
    if p.get("mapsUrl"):
        link_parts.append(f"[Google Maps]({p['mapsUrl']})")
    if link_parts:
        lines.append(" | ".join(link_parts))
    lines.append("")
    return lines


def _search_vibe_guide_links(query: str | None) -> list[str]:
    """Editorial ranked lists that match common search intents."""
    if not query:
        return []
    q = query.lower()
    links: list[str] = []
    if re.search(r"\b(quiet|peaceful|calm|less crowded|underrated|low crowd)\b", q):
        links.append(f"[Quiet national parks]({WEB_BASE}/quiet-national-parks)")
    if re.search(r"\b(beginners?|first[- ]?time|first visit|new to)\b", q):
        links.append(f"[Parks for first-timers]({WEB_BASE}/parks-for-first-timers)")
    if re.search(r"\b(couples?|romantic|honeymoon)\b", q):
        links.append(f"[Parks for couples]({WEB_BASE}/parks-for-couples)")
    return links


def format_search(
    resp: dict[str, Any],
    query: str | None = None,
    origin: dict[str, Any] | None = None,
    note: str | None = None,
    interpreted: dict[str, Any] | None = None,
) -> tuple[dict[str, Any], str]:
    """Search result → (structured, text).

    ``origin`` marks a distance search ("parks near Denver"): parks carry
    ``distanceMiles`` (great-circle) and are already sorted nearest first.
    ``note`` is one plain sentence shown above the list (e.g. a corrected name).
    """
    results = resp.get("data") or resp.get("results") or []
    if isinstance(results, dict) and "parks" in results:
        results = results["parks"]

    parks = []
    for p in results if isinstance(results, list) else []:
        code = p.get("parkCode") or p.get("code")
        pname = p.get("fullName") or p.get("name") or ""
        maps_url = _google_maps_point_url(p.get("latitude"), p.get("longitude"), pname)
        parks.append({
            "parkCode": code,
            "name": p.get("fullName") or p.get("name"),
            "designation": p.get("designation"),
            "states": p.get("states"),
            "matchReason": p.get("matchReason"),
            "matchedTraits": p.get("matchedTraits"),
            "summary": _smart_truncate(p.get("description") or "", 220),
            "heroImage": _pick_image(p),
            "rating": p.get("rating"),
            "link": f"{WEB_BASE}/parks/{code}" if code else None,
            "mapsUrl": maps_url,
        })
        if origin is not None and p.get("distanceMiles") is not None:
            parks[-1]["distanceMiles"] = p["distanceMiles"]

    # Preserve API relevance order (token score from backend); no NPS designation bias.

    structured = {
        "kind": "park_list",
        "parks": parks,
        "count": len(parks),
        "links": {"exploreAll": f"{WEB_BASE}/explore"},
    }
    if origin is not None:
        structured["origin"] = origin
        structured["sortedBy"] = "distance"
        structured["distanceUnit"] = "miles (straight-line)"
    if interpreted is not None:
        structured["interpretedAs"] = interpreted
    if note:
        structured["note"] = note

    # Finished Trailie reply — ChatGPT should pass this through, not invent a new list.
    text_lines: list[str] = []

    if not parks:
        if note:
            text_lines.extend([note, ""])
        label = f" for '{query.strip()}'" if query and query.strip() else ""
        if origin is not None:
            text_lines.append(
                f"No National Park Service sites matched{label} near {origin.get('name')}. "
                "Try a wider distance or fewer keywords."
            )
            return structured, "\n".join(text_lines)
        text_lines.append(
            f"No National Park Service sites matched{label}. TrailVerse search covers US NPS "
            "sites only (not cities abroad, state parks, or private venues). Try a different "
            "keyword, a state, or an activity."
        )
        return structured, "\n".join(text_lines)

    headline = _search_headline(query)
    text_lines.append(f"# {headline}")
    text_lines.append("")
    if origin is not None:
        text_lines.append(
            f"TrailVerse ranked **{len(parks)}** NPS sites by distance from **{origin.get('name')}**, "
            "nearest first. Distances are straight-line miles; driving distances are longer."
        )
    else:
        text_lines.append(_search_framing_sentence(query, len(parks)))
    text_lines.append("")
    if note:
        text_lines.extend([note, ""])

    top = parks[:5]
    rest = parks[5:]

    text_lines.append("## Nearest" if origin is not None else "## Top picks")
    text_lines.append("")
    reason_counts: dict[str, int] = {}
    for p in parks:
        if p.get("matchReason"):
            reason_counts[p["matchReason"]] = reason_counts.get(p["matchReason"], 0) + 1
    generic_reasons = frozenset(
        r for r, n in reason_counts.items() if n > 1 or r == "Matches what you searched for."
    )
    for i, p in enumerate(top, 1):
        text_lines.extend(_search_park_block(p, i, generic_reasons, origin))

    if rest:
        text_lines.append("## Also consider")
        text_lines.append("")
        for p in rest:
            pname = p.get("name", "Unknown")
            states = p.get("states") or ""
            line = f"- **{pname}** ({states})"
            if origin is not None and p.get("distanceMiles") is not None:
                line += f" · {_miles(p['distanceMiles'])}"
            match_reason = p.get("matchReason")
            if match_reason and match_reason not in generic_reasons:
                line += f" — {match_reason}"
            elif p.get("summary"):
                line += f": {_smart_truncate(p['summary'], 120)}"
            link = p.get("link")
            if link:
                line += f" — [TrailVerse]({link})"
            text_lines.append(line)
        text_lines.append("")

    more = [m for m in (resp.get("moreMatches") or []) if isinstance(m, str) and m.strip()]
    shown = {p.get("name") for p in parks}
    more = [m for m in dict.fromkeys(more) if m not in shown]
    try:
        total = int(resp.get("count"))
    except (TypeError, ValueError):
        total = 0
    if more:
        listed = more[:30]
        beyond = max(total - len(parks) - len(listed), len(more) - len(listed), 0)
        line = "Also matching: " + ", ".join(listed)
        line += f", and {beyond} more." if beyond else "."
        text_lines.append(line)
        text_lines.append("")
        structured["moreMatches"] = listed

    footer = [f"[Explore all parks]({WEB_BASE}/explore)"]
    footer.extend(_search_vibe_guide_links(query))
    footer.append(f"[Planning guides]({WEB_BASE}/guides)")
    text_lines.append("---")
    text_lines.append(" | ".join(footer))

    return structured, "\n".join(text_lines)


# ---------- find_events ----------

def _event_identity(e: dict[str, Any]) -> tuple[str, str, str, str]:
    loc = re.split(r"[,.;]", e.get("location") or "", maxsplit=1)[0]
    norm = lambda v: re.sub(r"\s+", " ", str(v or "")).strip().lower()
    return (norm(e.get("title")), norm(e.get("parkCode") or e.get("parkName")), norm(loc), norm(e.get("time")))


def _merge_duplicate_events(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Merge NPS records that describe one program on different dates.

    NPS publishes a ranger walk as a multi-date record plus separate single-date
    records (Capitol Reef "Guided Walk": Nov 19–23, Nov 15, Nov 16). Listing them
    separately printed the same walk three times. Same title, park, meeting point
    and time → one entry carrying every date.
    """
    merged: dict[tuple[str, str, str, str], dict[str, Any]] = {}
    order: list[tuple[str, str, str, str]] = []
    for e in events:
        key = _event_identity(e)
        if not key[0]:
            key = (f"__id:{e.get('id')}:{len(order)}", "", "", "")
        if key not in merged:
            merged[key] = {**e, "dates": list(e.get("dates") or [])}
            order.append(key)
            continue
        target = merged[key]
        target["dates"].extend(d for d in e.get("dates") or [] if d not in target["dates"])
        for field in ("description", "registrationUrl", "location"):
            if not target.get(field) and e.get(field):
                target[field] = e[field]
    out = []
    for key in order:
        e = merged[key]
        dates = sorted(set(e.get("dates") or []))
        e["dates"] = dates
        if len(dates) > 1:
            e.update(recurring=True, date=dates[0], dateEnd=dates[-1], totalDates=len(dates))
        out.append(e)
    return out


def _compact_dates(dates: list[str]) -> str:
    """["2026-11-15","2026-11-16","2026-11-19",…,"2026-11-23"] → "Nov 15–16, 19–23"."""
    from datetime import date as _date, timedelta
    parsed = []
    for d in dates:
        try:
            parsed.append(_date.fromisoformat(d[:10]))
        except ValueError:
            continue
    if not parsed:
        return ", ".join(dates)
    parsed = sorted(set(parsed))
    runs: list[list[_date]] = [[parsed[0], parsed[0]]]
    for d in parsed[1:]:
        if d - runs[-1][1] == timedelta(days=1):
            runs[-1][1] = d
        else:
            runs.append([d, d])
    parts, last_month = [], None
    for start, end in runs:
        month = start.strftime("%b")
        head = f"{month} {start.day}" if month != last_month else f"{start.day}"
        if end == start:
            parts.append(head)
        elif end.month == start.month:
            parts.append(f"{head}–{end.day}")
        else:
            parts.append(f"{head}–{end.strftime('%b')} {end.day}")
        last_month = end.strftime("%b")
    return ", ".join(parts)


def format_events(resp: dict[str, Any], park_name: str | None = None) -> tuple[dict[str, Any], str]:
    events_raw = resp.get("data") or resp.get("events") or []
    if isinstance(events_raw, dict) and "events" in events_raw:
        events_raw = events_raw["events"]

    events = []
    for e in events_raw if isinstance(events_raw, list) else []:
        eid = e.get("id") or e.get("_id")
        # Capture all dates for recurring events
        all_dates = e.get("dates") or []
        if isinstance(all_dates, list) and len(all_dates) > 1:
            recurring = True
            date_start = all_dates[0]
            date_end = all_dates[-1]
        else:
            recurring = False
            date_start = e.get("date") or e.get("startDate") or (all_dates[0] if all_dates else None)
            date_end = None
        normalized_dates = [d for d in (_normalize_event_date(x) for x in (all_dates if isinstance(all_dates, list) else [])) if d]
        if not normalized_dates and _normalize_event_date(date_start):
            normalized_dates = [_normalize_event_date(date_start)]
        events.append({
            "id": eid,
            "dates": normalized_dates,
            "title": e.get("title") or e.get("name"),
            "parkCode": e.get("parkCode"),
            "parkName": e.get("parkName"),
            "date": _normalize_event_date(date_start),
            "dateEnd": _normalize_event_date(date_end) if date_end else None,
            "recurring": recurring,
            "totalDates": len(all_dates) if recurring else 1,
            "time": _normalize_event_time(e),
            "timezone": e.get("timezone") or e.get("timeZone") or None,
            "duration": e.get("duration"),
            "category": e.get("category") or e.get("type"),
            "description": _smart_truncate(_strip_html(e.get("description") or ""), 320),
            "location": e.get("location"),
            "registrationUrl": e.get("registrationUrl") or e.get("regresurl") or e.get("url"),
            "isFree": e.get("isfree"),
        })

    events = _merge_duplicate_events(events)

    structured = {
        "kind": "events_list",
        "events": events,
        "count": len(events),
        "links": {"browseAll": f"{WEB_BASE}/events"},
    }

    # Build a COMPLETE pre-formatted events response in Trailie voice.
    text_lines = []

    if not events:
        where = f" at {park_name}" if park_name else " for that search"
        text_lines.append(
            f"No upcoming scheduled events are listed{where} in the NPS events feed right now. "
            "That does not mean the park is closed — check the park page for regular programs."
        )
        return structured, "\n".join(text_lines)

    unique_parks = {e.get("parkName") for e in events if e.get("parkName")}
    multi_park = len(unique_parks) > 1
    if len(unique_parks) == 1:
        park_name = events[0].get("parkName") or "the park"
        text_lines.append(f"Here's what's happening at {park_name}:\n")
    elif len(unique_parks) > 1:
        text_lines.append(f"Upcoming events across {len(unique_parks)} parks:\n")
    else:
        text_lines.append("Upcoming events:\n")

    # Separate recurring (daily/weekly) from one-time events
    recurring_events = [e for e in events if e.get("recurring")]
    onetime_events = [e for e in events if not e.get("recurring")]

    def _format_event(e: dict[str, Any]) -> list[str]:
        lines = []
        title = e.get("title", "Untitled")
        time_str = e.get("time")
        category = e.get("category") or ""
        is_special = category.lower() in ("special event", "festival") if category else False
        already_says_free = "free" in title.lower()
        free_tag = " (free)" if e.get("isFree") and not already_says_free else ""

        line = f"- {'⭐ ' if is_special else ''}**{title}**{free_tag}"
        if multi_park and e.get("parkName"):
            line += f" · {e['parkName']}"
        if time_str:
            line += f" — {time_str}"
        elif e.get("date"):
            line += " — time not provided"
        lines.append(line)

        # The real dates, not "runs daily": NPS schedules have gaps (Nov 15, 16, 19–23).
        if e.get("recurring") and len(e.get("dates") or []) > 1:
            lines.append(f"  Dates: {_compact_dates(e['dates'])}")

        if e.get("description"):
            lines.append(f"  {e['description']}")
        if e.get("location"):
            short_loc = re.split(r"[,.;]", e["location"], maxsplit=1)[0].strip()
            if len(short_loc) > 80:
                short_loc = short_loc[:80].rsplit(" ", 1)[0].rstrip("( ") + "…"
            park_ctx = e.get("parkName") or ""
            loc_query = quote(f"{short_loc}, {park_ctx}")
            maps_link = f"https://www.google.com/maps/search/?api=1&query={loc_query}"
            lines.append(f"  📍 [{short_loc}]({maps_link})")
        reg_url = e.get("registrationUrl") or ""
        # A bare site root (https://www.recreation.gov/) is not a registration page.
        if reg_url and urlparse(reg_url).path.strip("/"):
            lines.append(f"  [Register/Details]({reg_url})")
        return lines

    if recurring_events:
        text_lines.append("### Ongoing Programs")
        for e in recurring_events:
            text_lines.extend(_format_event(e))
        text_lines.append("")

    if onetime_events:
        # Group one-time events by date
        from collections import defaultdict
        by_date: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for e in onetime_events:
            date_key = e.get("date") or "Date TBD"
            by_date[date_key].append(e)
        for date, date_events in sorted(by_date.items()):
            text_lines.append(f"### {_format_forecast_date(date) if date != 'Date TBD' else date}")
            for e in date_events:
                text_lines.extend(_format_event(e))
            text_lines.append("")

    text_lines.append(f"---\nBrowse all events on [TrailVerse]({WEB_BASE}/events)")

    return structured, "\n".join(text_lines)

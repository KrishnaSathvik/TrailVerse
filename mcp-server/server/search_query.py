"""
Natural-language query expansion for search_parks.

Expands travel-intent keywords (ocean, relax, photography, etc.) into
synonym sets so backend text search matches more relevant parks.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from .search_ranking import normalize_state

INTENT_KEYWORDS: dict[str, list[str]] = {
    "ocean": ["ocean", "coast", "coastal", "beach", "shore", "island", "seashore"],
    "relax": ["relax", "relaxing", "peaceful", "quiet", "calm", "easy", "chill"],
    "nature": ["nature", "scenic", "wildlife", "forest", "mountains", "views"],
    "romantic": ["romantic", "couples", "sunset", "peaceful", "scenic"],
    "photography": ["photography", "photo", "viewpoint", "sunrise", "sunset", "scenic"],
    "hiking": ["hiking", "hike", "trails", "trail", "backcountry"],
    "camping": ["camping", "campground", "backcountry"],
    "family": ["family", "kids", "children", "kid-friendly", "accessible"],
    "beginner": ["beginner", "beginners", "first-time", "first-timer", "easy", "newbie"],
    "winter": ["winter", "snow", "ski", "cold"],
    "waterfall": ["waterfall", "falls", "cascade"],
}

# Filler words common in natural-language queries (not useful for backend search)
_STOP_WORDS = frozenset({
    "a", "an", "the", "and", "or", "for", "with", "to", "in", "on", "at", "of",
    "best", "good", "great", "some", "any", "park", "parks", "national", "place",
    "places", "looking", "want", "need", "vibe", "vibes", "like", "something",
})

_TOKEN_RE = re.compile(r"[a-z0-9]+")


def _query_tokens(query: str) -> set[str]:
    return set(_TOKEN_RE.findall(query.lower()))


def expand_search_query(query: str | None) -> str | None:
    """Expand travel-intent tokens into synonym keywords for backend search."""
    if not query or not query.strip():
        return query

    tokens = _query_tokens(query)
    if not tokens:
        return query.strip()

    expanded = tokens - _STOP_WORDS
    if not expanded:
        expanded = tokens

    for key, synonyms in INTENT_KEYWORDS.items():
        synonym_set = set(synonyms)
        if key in tokens or tokens & synonym_set:
            expanded.update(synonym_set)

    return " ".join(sorted(expanded))


def count_search_results(resp: dict) -> int:
    """Return number of parks in a /api/parks/search response."""
    results = resp.get("data") or resp.get("results") or []
    if isinstance(results, dict) and "parks" in results:
        results = results["parks"]
    return len(results) if isinstance(results, list) else 0


# "near Chicago", "close to Denver", "within 3 hours of Atlanta", "outside Seattle".
_PROXIMITY_RE = re.compile(
    r"\b(?:near(?:by)?|close\s+to|around|outside(?:\s+of)?|driving\s+distance\s+(?:of|from)|"
    r"(?:with)?in\s+(?:an?\s+|\d+\s*(?:-|to)?\s*\d*\s*)?(?:hours?|hrs?|miles?|mi|minutes?|mins?)\s+(?:of|from)|"
    r"(?:a\s+)?(?:short\s+)?drive\s+from|(?:day|weekend)\s+trips?\s+from)\s+"
    r"(?P<place>[a-z][a-z .'-]{1,40}?)(?=\s+(?:for|with|in|on|that|this|next|during)\b|[?.!,]|$)",
    re.IGNORECASE,
)


def detect_proximity(query: str | None) -> str | None:
    """Return the place in a distance phrase ("parks near Chicago" → "Chicago").

    The catalog search is keyword-only: "near Chicago" matched Port Chicago Naval
    Magazine in California, so the place must never be sent as a keyword.
    search_parks uses parse_proximity() and ranks by distance (see geo.py).
    """
    if not query:
        return None
    match = _PROXIMITY_RE.search(query)
    if not match:
        return None
    place = re.sub(r"\s+", " ", match.group("place")).strip(" .'-")
    place = re.sub(r"^(the|downtown)\s+", "", place, flags=re.IGNORECASE)
    return place or None


_REGION_TAIL_RE = re.compile(
    r"^\s*(?:,\s*|\s+in\s+)(?P<region>[a-z]{2}\b|[a-z][a-z ]{2,24}?)(?=\s+(?:for|with|in|on|that|this|next|during)\b|[?.!,]|\s*$)",
    re.IGNORECASE,
)
_RADIUS_RE = re.compile(r"\bwithin\s+(?P<n>\d{1,4})\s*(?:miles?|mi)\b", re.IGNORECASE)


@dataclass
class ProximityPhrase:
    place: str
    region: str | None
    rest: str  # the query with the distance phrase removed
    radius_miles: int | None


def parse_proximity(query: str | None) -> ProximityPhrase | None:
    """Split "hiking parks near Las Vegas, NV" into place, state and the rest.

    The state after the place is optional ("Portland, ME", "Jackson in
    Mississippi"); ``radius_miles`` is set only for an explicit "within N miles".
    """
    if not query:
        return None
    match = _PROXIMITY_RE.search(query)
    if not match:
        return None
    place = re.sub(r"\s+", " ", match.group("place")).strip(" .'-")
    place = re.sub(r"^(the|downtown)\s+", "", place, flags=re.IGNORECASE)
    if not place:
        return None
    end = match.end()
    region = None
    tail = _REGION_TAIL_RE.match(query[end:])
    if tail and normalize_state(tail.group("region"))[0]:
        region = tail.group("region").strip()
        end += tail.end()
    rest = re.sub(r"\s+", " ", (query[: match.start()] + " " + query[end:])).strip(" ,.?!")
    radius = _RADIUS_RE.search(query)
    return ProximityPhrase(
        place=place,
        region=region,
        rest=rest,
        radius_miles=int(radius.group("n")) if radius else None,
    )


# Words that only frame a distance request ("best parks for a weekend drive").
_PROXIMITY_FILLER = _STOP_WORDS | frozenset({
    "nps", "site", "sites", "unit", "units", "top", "closest", "nearest", "nearby", "near",
    "weekend", "weekends", "day", "days", "trip", "trips", "getaway", "getaways", "drive",
    "drives", "driving", "road", "hour", "hours", "hr", "hrs", "mile", "miles", "mi",
    "minute", "minutes", "visit", "visiting", "list", "few", "me", "us", "from", "what",
    "which", "are", "is", "there", "can", "could", "i", "we", "go", "see", "around",
    "within", "short", "quick", "monument", "monuments", "show", "find", "all", "other",
    "my", "our", "worth", "nps", "outside", "close", "by", "away",
})


def proximity_keywords(rest: str | None) -> str | None:
    """Content words left after the distance phrase, or None ("parks" alone)."""
    words = [w for w in _TOKEN_RE.findall((rest or "").lower()) if not w.isdigit()]
    kept = [w for w in words if w not in _PROXIMITY_FILLER and len(w) > 1]
    return " ".join(kept) or None


def wants_national_parks_only(text: str | None) -> bool:
    return bool(re.search(r"\bnational\s+parks?\b", text or "", re.IGNORECASE))

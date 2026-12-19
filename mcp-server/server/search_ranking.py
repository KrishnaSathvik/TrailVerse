"""
MCP-side search result re-ranking for park-name queries.
"""
from __future__ import annotations

import re
from typing import Any


def _park_name(park: dict[str, Any]) -> str:
    return (park.get("fullName") or park.get("name") or "").strip()


def _normalize_query(q: str | None) -> str:
    return re.sub(r"\s+", " ", (q or "").strip().lower())


def rerank_search_results(resp: dict[str, Any], query: str | None, limit: int | None = None) -> dict[str, Any]:
    """
    Boost exact / prefix park-name matches and demote substring false positives
    (e.g. Acadian sites when searching for Acadia).
    """
    if not query:
        return resp

    data = resp.get("data", resp)
    # /api/parks/search returns {"data": [...]}; older shapes nest {"parks": [...]}.
    parks = data.get("parks") if isinstance(data, dict) else data
    if not isinstance(parks, list) or not parks:
        return resp

    q = _normalize_query(query)
    if not q:
        return resp

    q_tokens = [t for t in re.split(r"[^a-z0-9]+", q) if len(t) >= 3]
    if not q_tokens:
        return resp

    order = {id(p): i for i, p in enumerate(parks)}
    # Name boosts are for a query that names a park ("acadia", "wind cave").
    # A topic query that no park's name fully carries ("civil war battlefields")
    # keeps the backend's relevance order, so a name sharing only its first word
    # (Birmingham Civil Rights) does not jump ahead of the battlefields.
    names_a_park = any(_name_has_all_tokens(_park_name(p).lower(), q_tokens) for p in parks)

    def score(park: dict[str, Any]) -> tuple:
        name = _park_name(park).lower()
        name_words = [w for w in re.split(r"[^a-z0-9]+", name) if w]
        primary = q_tokens[0]
        if not names_a_park:
            # The backend's relevance score decides first, when it sends one;
            # among equally relevant sites, national parks come first and trails
            # or heritage areas last, as for trait queries.
            tier = _designation_tier(park)
            bucket = 0 if tier == 0 else 2 if tier == 3 else 1
            return (9, -_score(park), bucket, tier > 0 and _state_count(park) > 1, order[id(park)])

        if name == q:
            return (0, -len(name), name)
        if name.startswith(q):
            return (1, -len(name), name)
        if any(word == primary for word in name_words):
            return (2, -len(name), name)
        if any(word.startswith(primary) for word in name_words):
            return (3, -len(name), name)
        if primary in name and not _is_false_substring_match(primary, name):
            return (4, -len(name), name)
        # Trait/intent queries ("dark sky", "kayaking") match descriptions, not
        # names. Keep the backend's relevance order, but within it put national
        # parks before monuments, and multi-state historic trails last — they
        # were outranking Bryce and Canyonlands for "dark sky" in Utah.
        tier = _designation_tier(park)
        return (9, -_score(park), tier, tier > 0 and _state_count(park) > 1, order[id(park)])

    ranked = sorted(parks, key=score)
    more: list[str] = []
    if limit:
        # The matches past the limit are kept by name, so an answer can say
        # which other sites fit (the 11th Civil War battlefield is still one).
        more = [n for n in (_park_name(p) for p in ranked[limit:]) if n]
        ranked = ranked[:limit]
    if isinstance(data, dict):
        data = {**data, "parks": ranked}
        if "data" in resp:
            return {**resp, "data": data, "moreMatches": more}
        return {**data, "moreMatches": more}
    return {**resp, "data": ranked, "moreMatches": more}


def _score(park: dict[str, Any]) -> float:
    """The backend's relevance score, or 0 when it sends none (all ties)."""
    try:
        return float(park.get("searchScore") or 0)
    except (TypeError, ValueError):
        return 0.0


def _singular(word: str) -> str:
    if len(word) <= 3 or word.endswith(("ss", "us", "is")):
        return word
    if re.search(r"(ches|shes|xes|sses|zes)$", word):
        return word[:-2]
    if word.endswith("ies") and len(word) > 4:
        return word[:-3] + "y"
    return word[:-1] if word.endswith("s") else word


def _name_has_all_tokens(name: str, tokens: list[str]) -> bool:
    """Whether every query word is a park-name word or the start of one, plural or not."""
    words = [w for w in re.split(r"[^a-z0-9]+", name) if w]
    def hit(tok: str) -> bool:
        forms = {tok, _singular(tok)}
        return any(w.startswith(f) or _singular(w) == f for w in words for f in forms)
    return bool(tokens) and all(hit(t) for t in tokens)


def _is_false_substring_match(token: str, name: str) -> bool:
    """Reject token matches where token is a strict substring of a longer word."""
    for word in re.split(r"[^a-z0-9]+", name):
        if token in word and word != token and word.startswith(token):
            return True
    return False


# ---------- State filters ----------

US_STATES: dict[str, str] = {
    "alabama": "AL", "alaska": "AK", "arizona": "AZ", "arkansas": "AR", "california": "CA",
    "colorado": "CO", "connecticut": "CT", "delaware": "DE", "florida": "FL", "georgia": "GA",
    "hawaii": "HI", "idaho": "ID", "illinois": "IL", "indiana": "IN", "iowa": "IA",
    "kansas": "KS", "kentucky": "KY", "louisiana": "LA", "maine": "ME", "maryland": "MD",
    "massachusetts": "MA", "michigan": "MI", "minnesota": "MN", "mississippi": "MS",
    "missouri": "MO", "montana": "MT", "nebraska": "NE", "nevada": "NV", "new hampshire": "NH",
    "new jersey": "NJ", "new mexico": "NM", "new york": "NY", "north carolina": "NC",
    "north dakota": "ND", "ohio": "OH", "oklahoma": "OK", "oregon": "OR", "pennsylvania": "PA",
    "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", "tennessee": "TN",
    "texas": "TX", "utah": "UT", "vermont": "VT", "virginia": "VA", "washington": "WA",
    "west virginia": "WV", "wisconsin": "WI", "wyoming": "WY",
    "district of columbia": "DC", "washington dc": "DC", "washington d c": "DC",
    "puerto rico": "PR", "us virgin islands": "VI", "virgin islands": "VI", "guam": "GU",
    "american samoa": "AS", "northern mariana islands": "MP",
}
STATE_CODES = frozenset(US_STATES.values())


def normalize_state(value: str | None) -> tuple[str | None, bool]:
    """Return (two-letter code, ok). Accepts 'UT', 'ut', 'Utah', 'New Mexico'."""
    if value is None or not str(value).strip():
        return None, True
    raw = re.sub(r"[^a-z ]+", " ", str(value).strip().lower())
    raw = re.sub(r"\s+", " ", raw).strip()
    if len(raw) == 2 and raw.upper() in STATE_CODES:
        return raw.upper(), True
    code = US_STATES.get(raw)
    if code:
        return code, True
    return None, False


# ---------- Catalog ranking for filter-only searches ----------
# With no text query the backend returns its catalog in alphabetical order, so a
# small limit on state=UT dropped Zion behind a multi-state historic trail.

_FLAGSHIP_RE = re.compile(r"\bnational\s+(and\s+state\s+)?parks?\b", re.IGNORECASE)
_LOW_TIER_RE = re.compile(
    r"\b(trail|heritage|affiliated|wild\s*&?\s*scenic|scenic\s+river|parkway|"
    r"part of|commission|international)\b",
    re.IGNORECASE,
)
_MID_TIER_RE = re.compile(
    r"\b(monument|preserve|seashore|lakeshore|recreation\s+area|national\s+river|reserve)\b",
    re.IGNORECASE,
)


def _designation_tier(park: dict[str, Any]) -> int:
    designation = (park.get("designation") or "").strip()
    name = _park_name(park)
    label = designation or name
    if _FLAGSHIP_RE.search(label) and not re.search(r"historical|military", label, re.IGNORECASE):
        return 0
    if _LOW_TIER_RE.search(label):
        return 3
    if _MID_TIER_RE.search(label):
        return 1
    return 2  # historic sites, memorials, battlefields, historical parks


def _state_count(park: dict[str, Any]) -> int:
    states = park.get("states") or ""
    parts = [s for s in re.split(r"[,\s]+", str(states)) if s]
    return len(parts) or 99


def rank_catalog_results(resp: dict[str, Any], limit: int | None = None) -> dict[str, Any]:
    """Order a filter-only result set: national parks first (by name — there is
    no popularity signal in the catalog), then monuments/preserves/seashores,
    historic sites, and finally trails/heritage areas; outside the national-park
    tier, units located in one state come before multi-state ones. Truncate to
    ``limit`` after ranking."""
    data = resp.get("data", resp)
    parks = data.get("parks") if isinstance(data, dict) else data
    if not isinstance(parks, list):
        return resp
    ranked = sorted(
        parks,
        key=lambda p: (
            _designation_tier(p),
            _designation_tier(p) > 0 and _state_count(p) > 1,
            _park_name(p).lower(),
        ),
    )
    if limit:
        ranked = ranked[:limit]
    if isinstance(data, dict):
        new_data = {**data, "parks": ranked}
        return {**resp, "data": new_data} if "data" in resp else new_data
    return {**resp, "data": ranked}

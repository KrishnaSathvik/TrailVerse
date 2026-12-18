"""
Confidence-gated park name → NPS code resolution.

The old resolver fell back to "first token prefix" or "first search hit", which
silently turned "Valley of Fire" into Valley Forge NHP. This module only
returns a park when the match is unambiguous:

  1. exact full-name match              ("Statue of Liberty National Monument")
  2. exact core-name match              ("Glacier" → Glacier National Park,
                                          not Glacier Bay)
  3. every core query token is a whole word in exactly one candidate name
                                         ("Kings Canyon" → Sequoia & Kings Canyon)

Anything weaker is reported as ``not_found`` / ``ambiguous`` / ``non_nps`` with
candidate suggestions so the tool can say so instead of guessing.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable

# Designation and filler words ignored when comparing the "core" of a name.
GENERIC_NAME_TOKENS = frozenset({
    "national", "park", "parks", "monument", "monuments", "preserve", "historical",
    "historic", "site", "sites", "memorial", "battlefield", "military", "recreation",
    "area", "seashore", "lakeshore", "parkway", "trail", "scenic", "wild", "part",
    "np", "nm", "nhp", "nhs", "nra", "nps", "nmp", "nb", "us", "usa", "natl", "nat",
    "and", "of", "the", "at", "in", "a", "to",
})

# Short strings that look like 4-letter codes but are ordinary words.
# Never list a word that is itself a real NPS code: "arch" is Arches National
# Park and "cave" is Carlsbad Caverns. Listing "arch" here sent park_code="arch"
# through name matching, where the only whole-word hit was Gateway Arch (jeff),
# so Arches trips were planned against the wrong park and failed to save.
NOT_CODES = frozenset({
    "utah", "mesa", "bend", "park", "lake", "reef", "fire",
    "teton", "peak", "fort", "gulf", "bear", "hill", "rock", "isle", "dune",
})

# Explicit non-NPS destination markers. These places are not in the NPS catalog.
NON_NPS_RE = re.compile(
    r"\b(state\s+(park|parks|forest|beach|recreation\s+area|natural\s+area|historic\s+site|reserve)"
    r"|national\s+forests?|county\s+park|regional\s+park|city\s+park|provincial\s+park)\b",
    re.IGNORECASE,
)

_CODE_RE = re.compile(r"^[a-z0-9]{2,4}$")


def normalize_text(value: str) -> str:
    """Lowercase, strip accents/okina/apostrophes, collapse punctuation to spaces."""
    text = unicodedata.normalize("NFKD", value or "")
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = re.sub(r"[ʻʼ‘’'`]", "", text)
    text = text.lower().replace("&", " and ")
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def name_tokens(value: str) -> list[str]:
    return normalize_text(value).split()


# Abbreviations written either way in names and queries ("Mt Rainier",
# "Wrangell - St Elias"); compared in their long form.
_TOKEN_CANON = {"mt": "mount", "mtn": "mountain", "mtns": "mountains", "ft": "fort", "st": "saint"}


def core_tokens(value: str, canonical: bool = True) -> list[str]:
    tokens = [t for t in name_tokens(value) if t not in GENERIC_NAME_TOKENS]
    return [_TOKEN_CANON.get(t, t) for t in tokens] if canonical else tokens


def looks_like_code(value: str) -> bool:
    cleaned = (value or "").strip().lower()
    return bool(_CODE_RE.fullmatch(cleaned)) and cleaned not in NOT_CODES


def _token_in(token: str, words: set[str]) -> bool:
    if token in words:
        return True
    # Tolerate a plural query ("tetons") against a singular name ("teton").
    return token.endswith("s") and len(token) > 3 and token[:-1] in words


@dataclass
class ParkResolution:
    """Outcome of resolving a user-supplied park name or code."""

    input: str
    status: str  # code | matched | ambiguous | not_found | non_nps | lookup_failed | invalid
    code: str | None = None
    name: str | None = None
    candidates: list[dict[str, str]] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return self.code is not None

    def candidate_text(self, limit: int = 5) -> str:
        return ", ".join(
            f"{c['name']} ({c['code']})" for c in self.candidates[:limit] if c.get("code")
        )

    def error_code(self) -> str:
        return {
            "ambiguous": "AMBIGUOUS_PARK",
            "non_nps": "NOT_AN_NPS_SITE",
            "lookup_failed": "PARK_LOOKUP_FAILED",
            "invalid": "INVALID_PARK",
        }.get(self.status, "UNKNOWN_PARK")

    def explain(self) -> str:
        """Human/model-readable reason this input did not resolve to one park."""
        label = self.input.strip() or "(empty)"
        if self.status == "ambiguous":
            return (
                f"'{label}' matches more than one NPS site: {self.candidate_text()}. "
                "Retry with the exact park code or full name."
            )
        if self.status == "non_nps":
            return (
                f"'{label}' is not a National Park Service site, so live NPS data is not "
                "available for it. plan_trip (with park_name) can still plan a trip there."
            )
        if self.status == "lookup_failed":
            return f"Could not look up '{label}' right now (TrailVerse backend unavailable). Try again shortly."
        if self.status == "invalid":
            return f"'{label}' is not a valid park name or NPS code."
        hint = (
            f" Closest NPS names: {self.candidate_text()}." if self.candidates else ""
        )
        return (
            f"No NPS site matched '{label}'.{hint} "
            "TrailVerse park tools only cover US National Park Service sites; if this is a "
            "state park or other non-NPS place, use plan_trip with park_name. "
            "Use search_parks to look up the right NPS site or code."
        )


SearchFn = Callable[[str], Awaitable[list[dict[str, Any]]]]


def _search_query_for(raw: str) -> str:
    core = core_tokens(raw, canonical=False)
    return " ".join(core) if core else normalize_text(raw)


def rank_candidates(raw: str, parks: list[dict[str, Any]]) -> ParkResolution:
    """Pure ranking step (no I/O) — exposed for tests."""
    q_full = name_tokens(raw)
    q_core = core_tokens(raw)
    q_norm = normalize_text(raw)
    non_nps = bool(NON_NPS_RE.search(raw or ""))

    scored: list[tuple[int, int, dict[str, str]]] = []
    partial: list[tuple[int, dict[str, str]]] = []
    seen: set[str] = set()
    for p in parks or []:
        code = (p.get("parkCode") or p.get("code") or "").strip().lower()
        pname = (p.get("fullName") or p.get("name") or "").strip()
        if not code or not pname or code in seen:
            continue
        seen.add(code)
        entry = {"code": code, "name": pname}
        c_full = name_tokens(pname)
        c_core = core_tokens(pname)
        c_words = set(c_full)
        if q_norm and q_norm == code:
            # The input is this unit's official NPS code: identity, not a name match.
            scored.append((-1, 0, entry))
        elif q_full and q_full == c_full:
            scored.append((0, len(pname), entry))
        elif q_core and set(q_core) == set(c_core):
            scored.append((1, len(pname), entry))
        elif q_core and all(_token_in(t, c_words) for t in q_core):
            scored.append((2, len(pname), entry))
        else:
            overlap = sum(1 for t in q_core if _token_in(t, c_words))
            # Suggest only near misses (most query words present). "Valley of
            # Fire" sharing just "valley" with Valley Forge is not a suggestion.
            if overlap and overlap * 2 > len(q_core):
                partial.append((overlap, entry))

    if non_nps and not any(rank <= 0 for rank, _, _ in scored):
        return ParkResolution(input=raw, status="non_nps")

    if not q_core and not any(rank <= 0 for rank, _, _ in scored):
        return ParkResolution(input=raw, status="invalid")

    if scored:
        best = min(rank for rank, _, _ in scored)
        tier = [entry for rank, _, entry in sorted(scored, key=lambda s: (s[0], s[1])) if rank == best]
        if len(tier) == 1 or best <= 0:
            top = tier[0]
            return ParkResolution(input=raw, status="matched", code=top["code"], name=top["name"])
        return ParkResolution(input=raw, status="ambiguous", candidates=tier)

    partial.sort(key=lambda s: -s[0])
    return ParkResolution(
        input=raw, status="not_found", candidates=[entry for _, entry in partial[:5]]
    )


CatalogFn = Callable[[], Awaitable[list[dict[str, Any]]]]


async def resolve_park(raw: str, search: SearchFn, catalog: CatalogFn | None = None) -> ParkResolution:
    """Resolve a park name or code. ``search`` returns park dicts for a query.

    ``catalog`` (optional) returns every NPS unit; it is read only when nothing
    matched by name, to recognise a misspelling of a less famous unit.
    """
    text = (raw or "").strip()
    if not text or len(text) > 100:
        return ParkResolution(input=text, status="invalid")
    # Website-style slugs: yellowstone-national-park → yellowstone national park
    if "-" in text and " " not in text and len(text) > 4:
        text = text.replace("-", " ")
    # Nicknames first: "RMNP" looks like a 4-letter code but is not one.
    alias = alias_for(text)
    if alias:
        return ParkResolution(input=raw, status="matched", code=alias[0], name=alias[1])
    if looks_like_code(text):
        # Existence is verified by the calling tool (404 / missing from compare).
        return ParkResolution(input=raw, status="code", code=text.lower())
    # Non-NPS markers ("State Park") are judged after the search so an exact
    # NPS name such as "Redwood National and State Parks" still resolves.
    try:
        parks = list(await search(_search_query_for(text)))
        result = rank_candidates(text, parks)
        if result.status == "not_found":
            # Backend search is not diacritic-aware ("Hawaiʻi", "Haleakalā") and
            # does not singularize. Retry once with the most specific token; the
            # strict ranking below still decides, so this cannot add a guess.
            core = sorted(core_tokens(text, canonical=False), key=len, reverse=True)
            if core:
                token = core[0]
                for q in dict.fromkeys([token, token[:-1] if len(token) > 5 else token]):
                    parks.extend(await search(q))
                result = rank_candidates(text, parks)
        if result.status == "not_found":
            # Misspellings ("Yosemitie", "Death Vally"): every word must be a
            # near-exact match of one park's name words (see fuzzy_match).
            fuzzy = fuzzy_match(text, [*_known_park_dicts(), *parks])
            if fuzzy is None and catalog is not None:
                fuzzy = fuzzy_match(text, await catalog())
            if fuzzy is not None:
                result = fuzzy
    except Exception:  # backend errors surface as a clear lookup failure
        return ParkResolution(input=raw, status="lookup_failed")
    result.input = raw
    return result


# ---------- Typo tolerance ----------


def _edit_distance(a: str, b: str, limit: int) -> int:
    """Optimal-string-alignment distance (adjacent swaps count once), capped at limit+1."""
    if abs(len(a) - len(b)) > limit:
        return limit + 1
    prev2: list[int] = []
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i] + [0] * len(b)
        for j, cb in enumerate(b, 1):
            cost = 0 if ca == cb else 1
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
            if i > 1 and j > 1 and ca == b[j - 2] and a[i - 2] == cb:
                cur[j] = min(cur[j], prev2[j - 2] + 1)
        if min(cur) > limit:
            return limit + 1
        prev2, prev = prev, cur
    return prev[-1]


def _typo_budget(token: str) -> int:
    # Short words get no slack: "fire" must not become "forge" or "fort".
    if len(token) <= 4:
        return 0
    return 1 if len(token) <= 7 else 2


def _token_distance(q: str, c: str, allow_plural: bool) -> int | None:
    if q == c:
        return 0
    if q.rstrip("s") == c.rstrip("s"):
        # "tetons" for "teton": a plural is the same word, but in a free-text
        # search "glaciers" asks about glaciers, not about Glacier NP.
        return 0 if allow_plural else None
    if q[0] != c[0]:
        return None
    budget = _typo_budget(q)
    d = _edit_distance(q, c, budget)
    return d if d <= budget else None


def fuzzy_match(
    raw: str, parks: list[dict[str, Any]], *, allow_plural: bool = True
) -> ParkResolution | None:
    """Match a misspelled park name, or None when no single park clearly fits.

    The query's name words and a park's name words must pair up one-to-one
    (same count), each pair equal or within a small typo budget that starts
    with the same letter. Ties between parks are reported as ambiguous.
    """
    q_core = core_tokens(raw)
    if not q_core or len(q_core) > 5 or NON_NPS_RE.search(raw or ""):
        return None
    best: dict[str, tuple[int, dict[str, str]]] = {}
    for p in parks or []:
        code = (p.get("parkCode") or p.get("code") or "").strip().lower()
        pname = (p.get("fullName") or p.get("name") or "").strip()
        if not code or not pname:
            continue
        c_core = core_tokens(pname)
        if len(c_core) != len(q_core):
            continue
        remaining = list(c_core)
        total = 0
        for q in q_core:
            options = [
                (d, i) for i, c in enumerate(remaining)
                if (d := _token_distance(q, c, allow_plural)) is not None
            ]
            if not options:
                break
            d, i = min(options)
            total += d
            remaining.pop(i)
        else:
            if code not in best or total < best[code][0]:
                best[code] = (total, {"code": code, "name": pname})
    if not best:
        return None
    low = min(score for score, _ in best.values())
    tier = [entry for score, entry in best.values() if score == low]
    if len(tier) == 1:
        return ParkResolution(input=raw, status="matched", code=tier[0]["code"], name=tier[0]["name"])
    return ParkResolution(input=raw, status="ambiguous", candidates=tier)


def alias_for(text: str) -> tuple[str, str] | None:
    """Nickname or abbreviation → (code, official name)."""
    for key in (normalize_text(text), " ".join(core_tokens(text, canonical=False)), " ".join(core_tokens(text))):
        if key and key in PARK_ALIASES:
            return PARK_ALIASES[key]
    return None


def match_known_park(text: str) -> ParkResolution | None:
    """Offline name match for a free-text search query that *is* a park name.

    Used by search_parks before it searches, so "Smokies", "Zion NP" and
    "Yosemitie" lead with that park. Only a whole-query match counts: "hiking
    in Zion" or "glaciers" stay ordinary keyword searches.
    """
    alias = alias_for(text)
    if alias:
        return ParkResolution(input=text, status="matched", code=alias[0], name=alias[1])
    found = fuzzy_match(text, _known_park_dicts(), allow_plural=False)
    return found if found is not None and found.ok else None


# A query that names a park only to ask for others ("parks like Zion",
# "alternatives to Arches") must not lead with that park.
_RELATIVE_PARK_RE = re.compile(
    r"\b(like|similar|other than|instead of|besides|except|alternatives? to|"
    r"compared? (to|with)|near|nearby|close to|around|not)\b"
)


def find_park_in_query(text: str) -> ParkResolution | None:
    """A known park named inside a longer query ("easy hikes in Rocky Mountain").

    match_known_park only accepts a query that *is* a park name. This finds
    one park named by a run of the query's words, exactly (no typo budget:
    inside free text a near-miss is more likely another word than a typo).
    Returns None when the query names several parks or asks for parks
    relative to one ("like Zion", "near Arches").
    """
    words = name_tokens(text or "")
    if len(words) < 2 or _RELATIVE_PARK_RE.search(" ".join(words)):
        return None
    known = {tuple(core_tokens(name)): (code, name) for code, name in KNOWN_PARKS}
    found: dict[str, str] = {}
    for size in range(min(6, len(words)), 0, -1):
        for start in range(len(words) - size + 1):
            span = " ".join(words[start:start + size])
            hit = PARK_ALIASES.get(span) if len(span) >= 4 else None
            core = tuple(core_tokens(span))
            if hit is None and core and len("".join(core)) >= 4:
                hit = known.get(core)
            if hit:
                found[hit[0]] = hit[1]
    if len(found) != 1:
        return None
    code, name = next(iter(found.items()))
    return ParkResolution(input=text, status="matched", code=code, name=name)


def _known_park_dicts() -> list[dict[str, str]]:
    return [{"parkCode": code, "fullName": name} for code, name in KNOWN_PARKS]


# Official names of the national parks and a few heavily visited units, for
# offline typo matching. Codes are authoritative; the backend supplies details.
KNOWN_PARKS: tuple[tuple[str, str], ...] = (
    ("acad", "Acadia National Park"),
    ("arch", "Arches National Park"),
    ("badl", "Badlands National Park"),
    ("bibe", "Big Bend National Park"),
    ("bisc", "Biscayne National Park"),
    ("blca", "Black Canyon Of The Gunnison National Park"),
    ("brca", "Bryce Canyon National Park"),
    ("cany", "Canyonlands National Park"),
    ("care", "Capitol Reef National Park"),
    ("cave", "Carlsbad Caverns National Park"),
    ("chis", "Channel Islands National Park"),
    ("cong", "Congaree National Park"),
    ("crla", "Crater Lake National Park"),
    ("cuva", "Cuyahoga Valley National Park"),
    ("deva", "Death Valley National Park"),
    ("dena", "Denali National Park & Preserve"),
    ("drto", "Dry Tortugas National Park"),
    ("ever", "Everglades National Park"),
    ("gaar", "Gates Of The Arctic National Park & Preserve"),
    ("jeff", "Gateway Arch National Park"),
    ("glac", "Glacier National Park"),
    ("glba", "Glacier Bay National Park & Preserve"),
    ("grca", "Grand Canyon National Park"),
    ("grte", "Grand Teton National Park"),
    ("grba", "Great Basin National Park"),
    ("grsa", "Great Sand Dunes National Park & Preserve"),
    ("grsm", "Great Smoky Mountains National Park"),
    ("gumo", "Guadalupe Mountains National Park"),
    ("hale", "Haleakalā National Park"),
    ("havo", "Hawaiʻi Volcanoes National Park"),
    ("hosp", "Hot Springs National Park"),
    ("indu", "Indiana Dunes National Park"),
    ("isro", "Isle Royale National Park"),
    ("jotr", "Joshua Tree National Park"),
    ("katm", "Katmai National Park & Preserve"),
    ("kefj", "Kenai Fjords National Park"),
    ("kova", "Kobuk Valley National Park"),
    ("lacl", "Lake Clark National Park & Preserve"),
    ("lavo", "Lassen Volcanic National Park"),
    ("maca", "Mammoth Cave National Park"),
    ("meve", "Mesa Verde National Park"),
    ("mora", "Mount Rainier National Park"),
    ("neri", "New River Gorge National Park & Preserve"),
    ("noca", "North Cascades National Park"),
    ("npsa", "National Park of American Samoa"),
    ("olym", "Olympic National Park"),
    ("pefo", "Petrified Forest National Park"),
    ("pinn", "Pinnacles National Park"),
    ("redw", "Redwood National and State Parks"),
    ("romo", "Rocky Mountain National Park"),
    ("sagu", "Saguaro National Park"),
    ("seki", "Sequoia & Kings Canyon National Parks"),
    ("shen", "Shenandoah National Park"),
    ("thro", "Theodore Roosevelt National Park"),
    ("viis", "Virgin Islands National Park"),
    ("voya", "Voyageurs National Park"),
    ("whsa", "White Sands National Park"),
    ("wica", "Wind Cave National Park"),
    ("wrst", "Wrangell - St Elias National Park & Preserve"),
    ("yell", "Yellowstone National Park"),
    ("yose", "Yosemite National Park"),
    ("zion", "Zion National Park"),
    ("lake", "Lake Mead National Recreation Area"),
    ("glca", "Glen Canyon National Recreation Area"),
    ("deto", "Devils Tower National Monument"),
    ("moru", "Mount Rushmore National Memorial"),
    ("muwo", "Muir Woods National Monument"),
    ("crmo", "Craters Of The Moon National Monument & Preserve"),
    ("slbe", "Sleeping Bear Dunes National Lakeshore"),
    ("caha", "Cape Hatteras National Seashore"),
    ("caco", "Cape Cod National Seashore"),
    ("pore", "Point Reyes National Seashore"),
    ("blri", "Blue Ridge Parkway"),
)


# Common nicknames and abbreviations the catalog search cannot infer. Keys are
# normalize_text() forms. Keep this exact: anything here wins over search.
_GRSM = ("grsm", "Great Smoky Mountains National Park")
_GRTE = ("grte", "Grand Teton National Park")
_SEKI = ("seki", "Sequoia & Kings Canyon National Parks")
PARK_ALIASES: dict[str, tuple[str, str]] = {
    "smokies": _GRSM,
    "great smokies": _GRSM,
    "the smokies": _GRSM,
    "smoky mountains": _GRSM,
    "smokey mountains": _GRSM,
    "the smoky mountains": _GRSM,
    "great smokey mountains": _GRSM,
    "gsmnp": _GRSM,
    "tetons": _GRTE,
    "the tetons": _GRTE,
    "grand tetons": _GRTE,
    "gtnp": _GRTE,
    "rmnp": ("romo", "Rocky Mountain National Park"),
    "jtnp": ("jotr", "Joshua Tree National Park"),
    "jtree": ("jotr", "Joshua Tree National Park"),
    "j tree": ("jotr", "Joshua Tree National Park"),
    "gcnp": ("grca", "Grand Canyon National Park"),
    "grand canyon south rim": ("grca", "Grand Canyon National Park"),
    "grand canyon north rim": ("grca", "Grand Canyon National Park"),
    "dvnp": ("deva", "Death Valley National Park"),
    "yosemite valley": ("yose", "Yosemite National Park"),
    "old faithful": ("yell", "Yellowstone National Park"),
    "sequoia": _SEKI,
    "kings canyon": _SEKI,
    "sequoia kings canyon": _SEKI,
    "sequoia and kings canyon": _SEKI,
    "haleakala": ("hale", "Haleakalā National Park"),
    "haleakala national park": ("hale", "Haleakalā National Park"),
    "hawaii volcanoes": ("havo", "Hawaiʻi Volcanoes National Park"),
    "hawaii volcanoes national park": ("havo", "Hawaiʻi Volcanoes National Park"),
}

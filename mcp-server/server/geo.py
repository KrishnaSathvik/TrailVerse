"""
Origin-city coordinates and great-circle distance for "parks near <city>".

search_parks ranks NPS sites by straight-line (great-circle) distance from a
known city. The TrailVerse backend keeps the same city table in
server/src/utils/cityCoordinates.js, but it has no HTTP endpoint for it and
the MCP server deploys separately, so the table is bundled here. A city that is
not in the table is reported back as unresolved: it is never replaced with a
state filter or a guessed nearby place.
"""
from __future__ import annotations

import math
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any

from .search_ranking import _designation_tier, _state_count, normalize_state

EARTH_RADIUS_MI = 3958.8

# name -> (lat, lon, state). Ported from server/src/utils/cityCoordinates.js
# (bare "washington" left out: as a place it usually means the state).
_BACKEND_CITIES: dict[str, tuple[float, float, str]] = {
    "new york": (40.71, -74.01, "NY"),
    "nyc": (40.71, -74.01, "NY"),
    "manhattan": (40.78, -73.97, "NY"),
    "brooklyn": (40.68, -73.94, "NY"),
    "boston": (42.36, -71.06, "MA"),
    "philadelphia": (39.95, -75.17, "PA"),
    "philly": (39.95, -75.17, "PA"),
    "pittsburgh": (40.44, -80, "PA"),
    "baltimore": (39.29, -76.61, "MD"),
    "washington dc": (38.91, -77.04, "DC"),
    "dc": (38.91, -77.04, "DC"),
    "richmond": (37.54, -77.44, "VA"),
    "virginia beach": (36.85, -75.98, "VA"),
    "newark": (40.74, -74.17, "NJ"),
    "hartford": (41.76, -72.68, "CT"),
    "providence": (41.82, -71.41, "RI"),
    "buffalo": (42.89, -78.88, "NY"),
    "rochester": (43.16, -77.61, "NY"),
    "syracuse": (43.05, -76.15, "NY"),
    "albany": (42.65, -73.76, "NY"),
    "portland": (45.52, -122.68, "OR"),
    "atlanta": (33.75, -84.39, "GA"),
    "miami": (25.76, -80.19, "FL"),
    "tampa": (27.95, -82.46, "FL"),
    "orlando": (28.54, -81.38, "FL"),
    "jacksonville": (30.33, -81.66, "FL"),
    "charlotte": (35.23, -80.84, "NC"),
    "raleigh": (35.78, -78.64, "NC"),
    "durham": (35.99, -78.9, "NC"),
    "charleston": (32.78, -79.93, "SC"),
    "savannah": (32.08, -81.09, "GA"),
    "nashville": (36.16, -86.78, "TN"),
    "knoxville": (35.96, -83.92, "TN"),
    "memphis": (35.15, -90.05, "TN"),
    "louisville": (38.25, -85.76, "KY"),
    "lexington": (38.04, -84.5, "KY"),
    "new orleans": (29.95, -90.07, "LA"),
    "birmingham": (33.52, -86.81, "AL"),
    "huntsville": (34.73, -86.59, "AL"),
    "columbia": (34, -81.03, "SC"),
    "chicago": (41.88, -87.63, "IL"),
    "detroit": (42.33, -83.05, "MI"),
    "minneapolis": (44.98, -93.27, "MN"),
    "st paul": (44.95, -93.09, "MN"),
    "twin cities": (44.96, -93.18, "MN"),
    "milwaukee": (43.04, -87.91, "WI"),
    "madison": (43.07, -89.4, "WI"),
    "indianapolis": (39.77, -86.16, "IN"),
    "columbus": (39.96, -82.99, "OH"),
    "cleveland": (41.5, -81.69, "OH"),
    "cincinnati": (39.1, -84.51, "OH"),
    "st louis": (38.63, -90.2, "MO"),
    "kansas city": (39.1, -94.58, "MO"),
    "omaha": (41.26, -95.94, "NE"),
    "des moines": (41.59, -93.62, "IA"),
    "grand rapids": (42.96, -85.67, "MI"),
    "ann arbor": (42.28, -83.74, "MI"),
    "dayton": (39.76, -84.19, "OH"),
    "fargo": (46.88, -96.79, "ND"),
    "sioux falls": (43.55, -96.73, "SD"),
    "wichita": (37.69, -97.34, "KS"),
    "denver": (39.74, -104.99, "CO"),
    "boulder": (40.01, -105.27, "CO"),
    "colorado springs": (38.83, -104.82, "CO"),
    "salt lake city": (40.76, -111.89, "UT"),
    "slc": (40.76, -111.89, "UT"),
    "boise": (43.62, -116.21, "ID"),
    "billings": (45.78, -108.5, "MT"),
    "missoula": (46.87, -114, "MT"),
    "bozeman": (45.68, -111.04, "MT"),
    "cheyenne": (41.14, -104.82, "WY"),
    "jackson": (43.48, -110.76, "WY"),
    "reno": (39.53, -119.81, "NV"),
    "phoenix": (33.45, -112.07, "AZ"),
    "scottsdale": (33.49, -111.93, "AZ"),
    "tucson": (32.22, -110.97, "AZ"),
    "flagstaff": (35.2, -111.65, "AZ"),
    "albuquerque": (35.08, -106.65, "NM"),
    "santa fe": (35.69, -105.94, "NM"),
    "las vegas": (36.17, -115.14, "NV"),
    "el paso": (31.76, -106.44, "TX"),
    "dallas": (32.78, -96.8, "TX"),
    "houston": (29.76, -95.37, "TX"),
    "san antonio": (29.42, -98.49, "TX"),
    "austin": (30.27, -97.74, "TX"),
    "fort worth": (32.75, -97.33, "TX"),
    "dfw": (32.9, -97.04, "TX"),
    "los angeles": (34.05, -118.24, "CA"),
    "la": (34.05, -118.24, "CA"),
    "san francisco": (37.77, -122.42, "CA"),
    "sf": (37.77, -122.42, "CA"),
    "san diego": (32.72, -117.16, "CA"),
    "san jose": (37.34, -121.89, "CA"),
    "sacramento": (38.58, -121.49, "CA"),
    "fresno": (36.74, -119.77, "CA"),
    "bakersfield": (35.37, -119.02, "CA"),
    "seattle": (47.61, -122.33, "WA"),
    "tacoma": (47.25, -122.44, "WA"),
    "spokane": (47.66, -117.43, "WA"),
    "eugene": (44.05, -123.09, "OR"),
    "bend": (44.06, -121.31, "OR"),
    "anchorage": (61.22, -149.9, "AK"),
    "honolulu": (21.31, -157.86, "HI"),
    "oklahoma city": (35.47, -97.52, "OK"),
    "tulsa": (36.15, -95.99, "OK"),
    "little rock": (34.75, -92.29, "AR"),
}

# Cities that are common trip origins but missing from the backend table.
_EXTRA_CITIES: dict[str, tuple[float, float, str]] = {
    "oakland": (37.80, -122.27, "CA"),
    "long beach": (33.77, -118.19, "CA"),
    "riverside": (33.95, -117.40, "CA"),
    "palm springs": (33.83, -116.55, "CA"),
    "santa barbara": (34.42, -119.70, "CA"),
    "san luis obispo": (35.28, -120.66, "CA"),
    "monterey": (36.60, -121.89, "CA"),
    "redding": (40.59, -122.39, "CA"),
    "bay area": (37.77, -122.42, "CA"),
    "medford": (42.33, -122.87, "OR"),
    "salem": (44.94, -123.04, "OR"),
    "olympia": (47.04, -122.90, "WA"),
    "bellingham": (48.75, -122.48, "WA"),
    "yakima": (46.60, -120.51, "WA"),
    "fairbanks": (64.84, -147.72, "AK"),
    "juneau": (58.30, -134.42, "AK"),
    "hilo": (19.71, -155.09, "HI"),
    "idaho falls": (43.49, -112.03, "ID"),
    "twin falls": (42.56, -114.46, "ID"),
    "helena": (46.59, -112.04, "MT"),
    "great falls": (47.50, -111.30, "MT"),
    "kalispell": (48.20, -114.31, "MT"),
    "casper": (42.87, -106.31, "WY"),
    "cody": (44.53, -109.06, "WY"),
    "jackson hole": (43.48, -110.76, "WY"),
    "rapid city": (44.08, -103.23, "SD"),
    "lincoln": (40.81, -96.70, "NE"),
    "topeka": (39.05, -95.68, "KS"),
    "green bay": (44.51, -88.01, "WI"),
    "duluth": (46.79, -92.10, "MN"),
    "toledo": (41.65, -83.54, "OH"),
    "akron": (41.08, -81.52, "OH"),
    "lansing": (42.73, -84.56, "MI"),
    "traverse city": (44.76, -85.62, "MI"),
    "fort wayne": (41.08, -85.14, "IN"),
    "chattanooga": (35.05, -85.31, "TN"),
    "gatlinburg": (35.71, -83.51, "TN"),
    "asheville": (35.60, -82.55, "NC"),
    "greenville": (34.85, -82.40, "SC"),
    "wilmington": (34.23, -77.94, "NC"),
    "norfolk": (36.85, -76.29, "VA"),
    "roanoke": (37.27, -79.94, "VA"),
    "charlottesville": (38.03, -78.48, "VA"),
    "mobile": (30.69, -88.04, "AL"),
    "montgomery": (32.37, -86.30, "AL"),
    "pensacola": (30.42, -87.22, "FL"),
    "tallahassee": (30.44, -84.28, "FL"),
    "fort myers": (26.64, -81.87, "FL"),
    "key west": (24.56, -81.78, "FL"),
    "fort lauderdale": (26.12, -80.14, "FL"),
    "west palm beach": (26.72, -80.05, "FL"),
    "baton rouge": (30.45, -91.19, "LA"),
    "shreveport": (32.53, -93.75, "LA"),
    "lubbock": (33.58, -101.86, "TX"),
    "amarillo": (35.22, -101.83, "TX"),
    "midland": (32.00, -102.08, "TX"),
    "corpus christi": (27.80, -97.40, "TX"),
    "waco": (31.55, -97.15, "TX"),
    "las cruces": (32.32, -106.76, "NM"),
    "durango": (37.28, -107.88, "CO"),
    "grand junction": (39.06, -108.55, "CO"),
    "fort collins": (40.59, -105.08, "CO"),
    "pueblo": (38.25, -104.61, "CO"),
    "ogden": (41.22, -111.97, "UT"),
    "provo": (40.23, -111.66, "UT"),
    "st george": (37.10, -113.58, "UT"),
    "cedar city": (37.68, -113.06, "UT"),
    "moab": (38.57, -109.55, "UT"),
    "yuma": (32.69, -114.63, "AZ"),
    "sedona": (34.87, -111.76, "AZ"),
    "prescott": (34.54, -112.47, "AZ"),
    "carson city": (39.16, -119.77, "NV"),
    "burlington": (44.48, -73.21, "VT"),
    "bangor": (44.80, -68.77, "ME"),
    "manchester": (42.99, -71.46, "NH"),
    "new haven": (41.31, -72.92, "CT"),
    "worcester": (42.26, -71.80, "MA"),
    "harrisburg": (40.27, -76.88, "PA"),
    "scranton": (41.41, -75.66, "PA"),
    "atlantic city": (39.36, -74.42, "NJ"),
    "annapolis": (38.98, -76.49, "MD"),
}

# Same name in another state. Used only when the traveler names that state
# ("Portland, ME"); names listed here alone ("Springfield") need a state.
_CITIES_BY_STATE: dict[tuple[str, str], tuple[float, float]] = {
    ("portland", "ME"): (43.66, -70.26),
    ("jackson", "MS"): (32.30, -90.18),
    ("kansas city", "KS"): (39.11, -94.63),
    ("columbia", "MO"): (38.95, -92.33),
    ("columbus", "GA"): (32.46, -84.99),
    ("charleston", "WV"): (38.35, -81.63),
    ("rochester", "MN"): (44.02, -92.47),
    ("wilmington", "DE"): (39.74, -75.55),
    ("las vegas", "NM"): (35.59, -105.22),
    ("springfield", "IL"): (39.78, -89.65),
    ("springfield", "MO"): (37.21, -93.29),
    ("springfield", "MA"): (42.10, -72.59),
}

CITIES: dict[str, tuple[float, float, str]] = {**_BACKEND_CITIES, **_EXTRA_CITIES}

# Words a traveler uses for their own location, which this server never knows.
_SELF_LOCATION = frozenset({
    "me", "here", "us", "home", "my location", "my house", "my home", "my area",
    "where i am", "where i live", "current location", "my current location",
})


def _normalize_place(value: str) -> str:
    text = unicodedata.normalize("NFKD", value or "")
    text = "".join(ch for ch in text if not unicodedata.combining(ch)).lower()
    text = re.sub(r"[^a-z0-9 ]+", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"^(the|downtown|greater|metro)\s+", "", text)
    text = re.sub(r"\b(saint)\b", "st", text)
    text = re.sub(r"\bft\b", "fort", text)
    text = re.sub(r"\s+(area|metro|region)$", "", text)
    return text.strip()


@dataclass
class Origin:
    """Outcome of resolving a "near <place>" phrase to coordinates."""

    input: str
    status: str  # resolved | not_found | ambiguous | self_location | state_mismatch
    name: str | None = None
    state: str | None = None
    lat: float | None = None
    lon: float | None = None
    options: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return self.status == "resolved"

    @property
    def label(self) -> str:
        return f"{self.name}, {self.state}" if self.name and self.state else (self.name or self.input)

    def as_dict(self) -> dict[str, Any]:
        return {"name": self.label, "latitude": self.lat, "longitude": self.lon}

    def explain(self) -> str:
        place = self.input.strip() or "(empty)"
        if self.status == "self_location":
            return (
                "search_parks does not know the traveler's location. Ask which US city they "
                "are starting from, then search 'parks near <city>'."
            )
        if self.status == "ambiguous":
            return (
                f"'{place}' names more than one US city ({', '.join(self.options)}). "
                "Retry with the state, e.g. 'parks near Springfield, MO'."
            )
        if self.status == "state_mismatch":
            return (
                f"No coordinates are on file for '{place}'. Retry with the nearest major US "
                "city as the starting point."
            )
        return (
            f"Could not find coordinates for '{place}', so parks cannot be ranked by distance "
            "from it. search_parks knows major US cities and common gateway towns; retry with "
            "the nearest major US city as the starting point."
        )


def _title(name: str) -> str:
    special = {"nyc": "New York City", "la": "Los Angeles", "sf": "San Francisco", "dc": "Washington",
               "slc": "Salt Lake City", "dfw": "Dallas–Fort Worth", "philly": "Philadelphia",
               "washington dc": "Washington"}
    if name in special:
        return special[name]
    return " ".join("St." if w == "st" else w.capitalize() for w in name.split())


def _lookup(name: str, region: str | None, raw: str) -> Origin | None:
    """Look up a normalized city name, honoring a state the traveler gave."""
    alt_states = sorted(st for (n, st) in _CITIES_BY_STATE if n == name)
    base = CITIES.get(name)
    if region:
        if base and base[2] == region:
            return Origin(raw, "resolved", _title(name), region, base[0], base[1])
        if (name, region) in _CITIES_BY_STATE:
            lat, lon = _CITIES_BY_STATE[(name, region)]
            return Origin(raw, "resolved", _title(name), region, lat, lon)
        if base or alt_states:
            # A known city name in another state: never guess which one was meant.
            return Origin(raw, "state_mismatch")
        return None
    if base:
        return Origin(raw, "resolved", _title(name), base[2], base[0], base[1])
    if alt_states:
        return Origin(raw, "ambiguous", options=[f"{_title(name)}, {st}" for st in alt_states])
    return None


def resolve_origin(place: str | None, region: str | None = None) -> Origin:
    """Resolve "Denver", "Las Vegas, NV", "Salt Lake City Utah" to coordinates."""
    raw = " ".join(p for p in (place, region) if p).strip()
    name = _normalize_place(place or "")
    if not name:
        return Origin(raw, "not_found")
    if name in _SELF_LOCATION:
        return Origin(raw, "self_location")
    region_code: str | None = None
    if region:
        region_code, ok = normalize_state(region)
        if not ok or not region_code:
            return Origin(raw, "not_found")
    found = _lookup(name, region_code, raw)
    if found:
        return found
    if not region_code:
        # A trailing state without a comma: "salt lake city utah", "moab ut".
        words = name.split()
        for cut in (3, 2, 1):
            if len(words) <= cut:
                continue
            code, ok = normalize_state(" ".join(words[-cut:]))
            if ok and code:
                found = _lookup(" ".join(words[:-cut]), code, raw)
                if found:
                    return found
    return Origin(raw, "not_found")


def haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in statute miles."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_RADIUS_MI * math.asin(min(1.0, math.sqrt(a)))


def park_coords(park: dict[str, Any]) -> tuple[float, float] | None:
    """Catalog latitude/longitude (strings in the NPS feed), or None when missing."""
    try:
        lat = float(park.get("latitude"))
        lon = float(park.get("longitude"))
    except (TypeError, ValueError):
        return None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180) or (lat == 0 and lon == 0):
        return None
    return lat, lon


def rank_by_distance(
    parks: list[dict[str, Any]],
    origin: Origin,
    *,
    national_parks_only: bool = False,
    radius_miles: int | None = None,
) -> list[dict[str, Any]]:
    """NPS units sorted by great-circle distance from ``origin``, nearest first.

    Each returned park is a copy carrying ``distanceMiles`` (whole miles, or one
    decimal under 10). Units without coordinates are left out, and so are
    corridor units that span several states (national trails, heritage areas):
    their catalog point is one spot on a route hundreds of miles long.
    """
    if origin.lat is None or origin.lon is None:
        return []
    ranked: list[tuple[float, int, str, dict[str, Any]]] = []
    seen: set[str] = set()
    for park in parks or []:
        code = (park.get("parkCode") or park.get("code") or "").lower()
        if code and code in seen:
            continue
        coords = park_coords(park)
        if coords is None:
            continue
        tier = _designation_tier(park)
        if tier == 3 and _state_count(park) > 1:
            continue
        if national_parks_only and tier != 0:
            continue
        miles = haversine_miles(origin.lat, origin.lon, coords[0], coords[1])
        if radius_miles is not None and miles > radius_miles:
            continue
        seen.add(code)
        distance: int | float = round(miles, 1) if miles < 10 else int(round(miles))
        ranked.append((miles, tier, code, {**park, "distanceMiles": distance}))
    ranked.sort(key=lambda r: (r[0], r[1], r[2]))
    return [r[3] for r in ranked]

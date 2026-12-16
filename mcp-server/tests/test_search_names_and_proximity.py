"""search_parks name recognition and real proximity search.

Audit (OpenAI plugin analytics, search_parks ~27% errors):
  1. nicknames, abbreviations and typos ("Smokies", "GSMNP", "Yosemitie",
     "Death Vally") were not recognised, by search_parks or by the name
     resolver the other tools share;
  2. "parks near <city>" returned PROXIMITY_SEARCH_UNSUPPORTED. It now ranks
     NPS units by great-circle distance from the city, and never substitutes a
     state filter for it.
"""
from __future__ import annotations

import asyncio
import re
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest

from server import main
from server.geo import haversine_miles, rank_by_distance, resolve_origin
from server.park_resolution import fuzzy_match, match_known_park, resolve_park
from server.search_query import parse_proximity, proximity_keywords
from tests.test_park_accuracy import CATALOG, FakeBackend, _err, _text, _words

# Real NPS catalog coordinates (rounded); designations as the NPS feed gives them.
GEO_CATALOG: list[dict[str, Any]] = [
    {"parkCode": "romo", "fullName": "Rocky Mountain National Park", "designation": "National Park", "states": "CO", "latitude": "40.3556924", "longitude": "-105.6972879", "description": "Alpine hiking and elk."},
    {"parkCode": "flfo", "fullName": "Florissant Fossil Beds National Monument", "designation": "National Monument", "states": "CO", "latitude": "38.9137", "longitude": "-105.2869", "description": "Fossil beds and short hiking trails."},
    {"parkCode": "grsa", "fullName": "Great Sand Dunes National Park & Preserve", "designation": "National Park & Preserve", "states": "CO", "latitude": "37.7916", "longitude": "-105.5943", "description": "Tallest dunes in North America."},
    {"parkCode": "blca", "fullName": "Black Canyon Of The Gunnison National Park", "designation": "National Park", "states": "CO", "latitude": "38.5754", "longitude": "-107.7416", "description": "Sheer canyon walls."},
    {"parkCode": "meve", "fullName": "Mesa Verde National Park", "designation": "National Park", "states": "CO", "latitude": "37.2309", "longitude": "-108.4618", "description": "Cliff dwellings."},
    {"parkCode": "sand", "fullName": "Sand Creek Massacre National Historic Site", "designation": "National Historic Site", "states": "CO", "latitude": "38.5408", "longitude": "-102.5325", "description": "Memorial site."},
    # A multi-state trail whose catalog point happens to sit near Denver.
    {"parkCode": "cali", "fullName": "California National Historic Trail", "designation": "National Historic Trail", "states": "CA,CO,ID,KS,MO,NE,NV,OR,UT,WY", "latitude": "39.6", "longitude": "-105.0", "description": "Emigrant trail."},
    {"parkCode": "tusk", "fullName": "Tule Springs Fossil Beds National Monument", "designation": "National Monument", "states": "NV", "latitude": "36.3283", "longitude": "-115.2575", "description": "Ice Age fossils."},
    {"parkCode": "lake", "fullName": "Lake Mead National Recreation Area", "designation": "National Recreation Area", "states": "AZ,NV", "latitude": "36.17", "longitude": "-114.52", "description": "Boating and hiking on Lake Mead."},
    {"parkCode": "moja", "fullName": "Mojave National Preserve", "designation": "National Preserve", "states": "CA", "latitude": "35.1414", "longitude": "-115.5104", "description": "Desert dunes and Joshua trees."},
    {"parkCode": "deva", "fullName": "Death Valley National Park", "designation": "National Park", "states": "CA,NV", "latitude": "36.4874", "longitude": "-117.1342", "description": "Hottest place, hiking in winter."},
    {"parkCode": "zion", "fullName": "Zion National Park", "designation": "National Park", "states": "UT", "latitude": "37.2982", "longitude": "-113.0263", "description": "Canyon hiking."},
    {"parkCode": "grca", "fullName": "Grand Canyon National Park", "designation": "National Park", "states": "AZ", "latitude": "36.1069", "longitude": "-112.1129", "description": "Rim views and hiking."},
    {"parkCode": "yose", "fullName": "Yosemite National Park", "designation": "National Park", "states": "CA", "latitude": "37.8488", "longitude": "-119.5571", "description": "Granite cliffs."},
    {"parkCode": "acad", "fullName": "Acadia National Park", "designation": "National Park", "states": "ME", "latitude": "44.339", "longitude": "-68.273", "description": "Rocky coast."},
    {"parkCode": "grsm", "fullName": "Great Smoky Mountains National Park", "designation": "National Park", "states": "NC,TN", "latitude": "35.6118", "longitude": "-83.4895", "description": "Misty ridges."},
    {"parkCode": "nopt", "fullName": "No Point Recorded National Historic Site", "designation": "National Historic Site", "states": "CO", "latitude": "", "longitude": "", "description": "No coordinates."},
]


class GeoBackend(FakeBackend):
    """FakeBackend plus coordinates, activity and keyword filtering."""

    def __init__(self, catalog: list[dict[str, Any]] | None = None) -> None:
        super().__init__()
        self.catalog = catalog or GEO_CATALOG

    async def search_parks(self, q=None, state=None, activity=None, limit=12, fields=None):
        self.calls.append(("search_parks", {"q": q, "state": state, "activity": activity, "limit": limit}))
        parks = [p for p in self.catalog if not state or state in p["states"].split(",")]
        if q:
            tokens = [t for t in _words(q) if len(t) >= 3 and t not in {"the", "and", "national", "park"}]
            parks = [
                p for p in parks
                if tokens and any(t in _words(p["fullName"] + " " + p.get("description", "")) for t in tokens)
            ]
        return {"success": True, "count": len(parks), "data": [dict(p) for p in parks[: int(limit)]]}


def run(coro_fn, *args, backend=None, **kwargs):
    backend = backend or GeoBackend()

    async def _run():
        with patch("server.main.TrailVerseClient", return_value=backend), \
             patch("server.main._check_rate_limit", AsyncMock(return_value=None)), \
             patch("server.observability.emit"), \
             patch("server.main.ENABLE_WIDGETS", True):
            return await coro_fn(*args, **kwargs)

    return asyncio.run(_run()), backend


def codes(result) -> list[str]:
    return [p["parkCode"] for p in result.structuredContent["parks"]]


def search_calls(backend) -> list[dict[str, Any]]:
    return [kw for name, kw in backend.calls if name == "search_parks"]


# ---------- 1. names: nicknames, abbreviations, typos ----------

@pytest.mark.parametrize("query,expected", [
    ("Smokies", "grsm"),
    ("the Smokies", "grsm"),
    ("GSMNP", "grsm"),
    ("Great Smokey Mountains", "grsm"),
    ("Yosemitie", "yose"),
    ("Zion NP", "zion"),
    ("Grand Teton", "grte"),
    ("Tetons", "grte"),
    ("Glacier NP", "glac"),
    ("Joshua Tree", "jotr"),
    ("JTNP", "jotr"),
    ("Arces", "arch"),
    ("Death Vally", "deva"),
    ("RMNP", "romo"),
    ("Mt Rainier", "mora"),
    ("Yellowstne", "yell"),
    ("Kings Canyon", "seki"),
])
def test_offline_name_match(query, expected):
    found = match_known_park(query)
    assert found is not None and found.code == expected


@pytest.mark.parametrize("query", [
    "glaciers", "dark sky", "waterfalls", "canyon", "Valley of Fire", "Paris France",
    "hiking in Zion", "fall color", "Custer State Park",
])
def test_offline_name_match_leaves_topic_queries_alone(query):
    assert match_known_park(query) is None


def test_typo_budget_never_bridges_short_or_different_words():
    parks = [{"parkCode": "vafo", "fullName": "Valley Forge National Historical Park"},
             {"parkCode": "fola", "fullName": "Fort Laramie National Historic Site"}]
    assert fuzzy_match("Valley of Fire", parks) is None
    # Four-letter words get no typo budget; longer words get one edit.
    assert fuzzy_match("Fork Laramie", parks) is None
    assert fuzzy_match("Fort Laramei", parks).code == "fola"


@pytest.mark.parametrize("query,expected", [
    ("Smokies", "grsm"),
    ("GSMNP", "grsm"),
    ("Yosemitie", "yose"),
    ("Zion NP", "zion"),
    ("Grand Teton", "grte"),
    ("Glacier NP", "glac"),
    ("Joshua Tree", "jotr"),
    ("Arces", "arch"),
    ("Death Vally", "deva"),
])
def test_search_parks_leads_with_the_named_park(query, expected):
    catalog = CATALOG + [{"parkCode": "grsm", "fullName": "Great Smoky Mountains National Park",
                          "designation": "National Park", "states": "NC,TN"}]
    result, backend = run(main.search_parks, query=query, backend=GeoBackend(catalog))
    assert not result.isError, _text(result)
    assert codes(result)[0] == expected
    # The backend is searched with the official name, not the nickname or typo.
    assert search_calls(backend)[0]["q"] == match_known_park(query).name


def test_search_parks_says_which_park_it_searched_for():
    result, _ = run(main.search_parks, query="Yosemitie")
    assert "Showing results for **Yosemite National Park**" in _text(result)
    assert result.structuredContent["interpretedAs"] == {"parkCode": "yose", "name": "Yosemite National Park"}
    # An exact name needs no note.
    result, _ = run(main.search_parks, query="Zion NP")
    assert "Showing results for" not in _text(result)


def test_glacier_np_is_not_glacier_bay():
    result, _ = run(main.search_parks, query="Glacier NP", backend=GeoBackend(CATALOG))
    assert codes(result)[0] == "glac"


def test_topic_query_is_not_rewritten():
    result, backend = run(main.search_parks, query="glaciers", backend=GeoBackend(CATALOG))
    assert search_calls(backend)[0]["q"] == "glaciers"
    assert "interpretedAs" not in (result.structuredContent or {})


@pytest.mark.parametrize("given,expected", [
    ("Smokies", "grsm"),
    ("GSMNP", "grsm"),
    ("RMNP", "romo"),
    ("Yosemitie", "yose"),
    ("Arces", "arch"),
    ("Death Vally", "deva"),
    ("Zion NP", "zion"),
    ("Glacier NP", "glac"),
    ("Joshua Tree", "jotr"),
])
def test_park_details_uses_the_same_resolver(given, expected):
    # (The fake has no record for grsm/romo; what matters is the code it was asked for.)
    _, backend = run(main.get_park_details, given, backend=FakeBackend())
    assert ("get_park_details", {"code": expected}) in backend.calls


def test_compare_and_plan_trip_agree_with_search_on_names():
    result, backend = run(main.compare_parks, ["Yosemitie", "Death Vally"], backend=FakeBackend())
    assert not result.isError, _text(result)
    assert next(kw for name, kw in backend.calls if name == "compare_parks")["codes"] == ["yose", "deva"]


def test_resolver_typo_for_a_unit_outside_the_offline_list_uses_the_catalog():
    catalog = [{"parkCode": "cebr", "fullName": "Cedar Breaks National Monument"}]

    async def search(_q):
        return []

    async def full_catalog():
        return catalog

    res = asyncio.run(resolve_park("Cedar Braeks", search, full_catalog))
    assert res.code == "cebr"
    res = asyncio.run(resolve_park("Valley of Fire", search, full_catalog))
    assert res.status == "not_found"


def test_valley_of_fire_still_not_valley_forge_with_catalog_fallback():
    result, backend = run(main.get_park_details, "Valley of Fire", backend=FakeBackend())
    assert result.isError and _err(result)["code"] == "UNKNOWN_PARK"
    assert "Valley Forge" not in _text(result)


# ---------- 2. proximity ----------

def test_parse_proximity_keeps_state_and_rest():
    p = parse_proximity("hiking parks near Las Vegas, NV for a weekend")
    assert (p.place, p.region) == ("Las Vegas", "NV")
    assert proximity_keywords(p.rest) == "hiking"
    p = parse_proximity("national parks within 120 miles of Denver")
    assert p.place == "Denver" and p.radius_miles == 120
    assert parse_proximity("parks near Denver in summer").region is None


def test_resolve_origin():
    assert resolve_origin("Denver").label == "Denver, CO"
    assert resolve_origin("Las Vegas", "NV").ok
    assert resolve_origin("salt lake city utah").label == "Salt Lake City, UT"
    assert resolve_origin("Portland", "ME").lat == pytest.approx(43.66)
    assert resolve_origin("Portland", "TX").ok is False  # never guess another Portland
    assert resolve_origin("Springfield").status == "ambiguous"
    assert resolve_origin("Gotham").status == "not_found"
    assert resolve_origin("me").status == "self_location"


def test_haversine_known_distance():
    # Denver → Rocky Mountain NP catalog point is ~57 straight-line miles.
    assert haversine_miles(39.74, -104.99, 40.3556924, -105.6972879) == pytest.approx(56.6, abs=0.5)


def test_near_denver_rocky_mountain_first_and_sorted_by_distance():
    result, backend = run(main.search_parks, query="parks near Denver")
    assert not result.isError, _text(result)
    parks = result.structuredContent["parks"]
    assert parks[0]["parkCode"] == "romo"
    assert 50 <= parks[0]["distanceMiles"] <= 65
    distances = [p["distanceMiles"] for p in parks]
    assert distances == sorted(distances)
    assert result.structuredContent["origin"]["name"] == "Denver, CO"
    # A multi-state trail's single point is not a distance; no-coordinate units are skipped.
    assert "cali" not in codes(result) and "nopt" not in codes(result)
    text = _text(result)
    assert "mi from Denver, CO" in text and "straight" in text
    # Never a state filter and never the place as a keyword.
    assert all(c["state"] is None and c["q"] is None for c in search_calls(backend))


def test_near_las_vegas_ranks_nearby_sites_ahead_of_far_ones():
    result, _ = run(main.search_parks, query="parks near Las Vegas")
    order = codes(result)
    assert order[:2] == ["tusk", "lake"]
    for near in ("lake", "deva", "moja"):
        for far in ("zion", "grca", "yose", "acad", "grsm"):
            assert order.index(near) < order.index(far), (near, far)
    # Results cross state lines: Las Vegas is in NV, Death Valley in CA, Zion in UT.
    assert "zion" in order and "deva" in order


def test_national_parks_near_las_vegas_lists_only_national_parks():
    result, _ = run(main.search_parks, query="national parks near Las Vegas", limit=3)
    assert codes(result) == ["deva", "zion", "grca"]


def test_radius_in_miles_is_respected():
    result, _ = run(main.search_parks, query="parks within 100 miles of Las Vegas")
    assert set(codes(result)) == {"tusk", "lake", "moja"}
    assert all(p["distanceMiles"] <= 100 for p in result.structuredContent["parks"])


def test_keywords_filter_then_rank_by_distance():
    result, backend = run(main.search_parks, query="hiking near Denver")
    assert search_calls(backend)[0]["q"] == "hiking"
    assert codes(result)[:2] == ["romo", "flfo"]
    assert "grsa" not in codes(result)  # no hiking in its description


def test_keywords_matching_nothing_fall_back_to_nearest_with_a_note():
    result, _ = run(main.search_parks, query="volcanoes near Denver")
    assert codes(result)[0] == "romo"
    assert "No NPS sites matched 'volcanoes'" in _text(result)


def test_explicit_state_filter_is_kept_not_invented():
    _, backend = run(main.search_parks, query="parks near Las Vegas", state="UT")
    assert all(c["state"] == "UT" for c in search_calls(backend))


def test_city_with_state_suffix():
    result, _ = run(main.search_parks, query="parks near Portland, ME")
    assert codes(result)[0] == "acad"


@pytest.mark.parametrize("query", ["parks near Gotham", "parks near Smallville, KS"])
def test_unknown_city_is_a_clear_error_not_a_state_guess(query):
    result, backend = run(main.search_parks, query=query)
    assert result.isError
    err = _err(result)
    assert err["code"] == "UNKNOWN_ORIGIN"
    assert "major US city" in err["message"]
    assert not re.search(r"\bstate filter\b", _text(result))
    assert search_calls(backend) == []


def test_near_me_asks_for_the_starting_city():
    result, backend = run(main.search_parks, query="national parks near me")
    assert result.isError and _err(result)["code"] == "UNKNOWN_ORIGIN"
    assert "starting from" in _err(result)["message"]
    assert search_calls(backend) == []


def test_ambiguous_city_lists_candidates():
    result, _ = run(main.search_parks, query="parks near Springfield")
    assert result.isError and _err(result)["code"] == "AMBIGUOUS_ORIGIN"
    assert "Springfield, MO" in _err(result)["candidates"]


def test_rank_by_distance_skips_missing_coordinates():
    origin = resolve_origin("Denver")
    ranked = rank_by_distance([{"parkCode": "x", "fullName": "X", "latitude": None, "longitude": "-1"}], origin)
    assert ranked == []

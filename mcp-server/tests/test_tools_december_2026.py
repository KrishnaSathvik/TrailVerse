"""December 2026 tool work: which app sent a call, search ranking, park details,
compare, plan_trip text for ChatGPT, and the three new tools.

Every case here comes from a question tested live on 2026-12-18 against the
production MCP server, where the old behavior was recorded.
"""
from __future__ import annotations

import asyncio
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, patch

from server import main
from server.formatters import fee_lines, format_compare, format_plan_trip, straight_line_gaps
from server.geo import Origin
from server.observability import client_agent
from server.park_resolution import find_park_in_query
from server.search_query import ProximityPhrase
from server.travel_tools import (
    duration_hours,
    format_booking_links,
    format_live_conditions,
    format_things_to_do,
    select_things_to_do,
)


def _ctx(meta: dict[str, Any] | None = None, agent: str | None = None):
    request = SimpleNamespace(headers={"user-agent": agent} if agent else {})
    meta_obj = SimpleNamespace(model_dump=lambda: dict(meta or {}))
    rc = SimpleNamespace(meta=meta_obj, request=request, session=SimpleNamespace(client_params=None))
    return SimpleNamespace(request_context=rc)


# ---------- which app sent the call ----------

def test_stateless_calls_are_attributed_from_the_request_itself():
    # All 56 calls logged from Dec 16 to Dec 18 read "unknown": stateless HTTP has no clientInfo.
    assert main._detect_mcp_client(_ctx(meta={"openai/userLocation": {"timezone": "America/Chicago"}})) == "chatgpt"
    assert main._detect_mcp_client(_ctx(agent="openai-mcp/1.0.0")) == "chatgpt"
    assert main._detect_mcp_client(_ctx(agent="Claude-User/1.0 (+https://support.anthropic.com)")) == "claude"
    assert main._detect_mcp_client(_ctx(agent="python-httpx/0.28")) == "unknown"
    assert main._detect_mcp_client(None) == "unknown"


def test_client_agent_keeps_only_the_product_token():
    assert client_agent(_ctx(agent="Claude-User/1.0 (+https://support.anthropic.com)")) == "Claude-User"
    assert client_agent(_ctx(agent="")) is None
    assert client_agent(None) is None


def test_time_zone_still_read_from_chatgpt_meta():
    ctx = _ctx(meta={"openai/userLocation": {"timezone": "America/Denver"}})
    assert main._client_time_zone(ctx) == "America/Denver"


# ---------- search_parks ----------

def test_park_named_inside_a_query_is_found():
    assert find_park_in_query("easy hikes in Rocky Mountain").code == "romo"
    assert find_park_in_query("best hikes in the smokies").code == "grsm"
    assert find_park_in_query("waterfalls in yosemite").code == "yose"


def test_park_relative_or_generic_queries_do_not_lead_with_a_park():
    for q in ("parks like Zion", "hikes near Arches", "dark sky parks", "national parks in Utah", "fall color"):
        assert find_park_in_query(q) is None, q


def test_near_city_keywords_keep_match_order_within_reach():
    origin = Origin(input="Denver", status="resolved", name="Denver", state="CO", lat=39.74, lon=-104.99)
    phrase = ProximityPhrase(place="Denver", region=None, radius_miles=None, rest="waterfall hikes")
    # Backend order = match strength: the strongest match is the farthest of the three in reach.
    candidates = [
        {"parkCode": "blca", "distanceMiles": 190},
        {"parkCode": "romo", "distanceMiles": 57},
        {"parkCode": "beol", "distanceMiles": 144},
        {"parkCode": "zion", "distanceMiles": 520},
    ]
    ranked = sorted(candidates, key=lambda p: p["distanceMiles"])
    out, note = main._rank_matches_near(ranked, candidates, "waterfall hikes", phrase, origin)
    assert [p["parkCode"] for p in out] == ["blca", "romo", "beol"]
    assert "within about 300 miles of Denver, CO" in note


def test_near_city_falls_back_to_distance_when_few_matches_in_reach():
    origin = Origin(input="Miami", status="resolved", name="Miami", state="FL", lat=25.76, lon=-80.19)
    phrase = ProximityPhrase(place="Miami", region=None, radius_miles=None, rest="glaciers")
    candidates = [{"parkCode": "glba", "distanceMiles": 3500}, {"parkCode": "ever", "distanceMiles": 40}]
    ranked = sorted(candidates, key=lambda p: p["distanceMiles"])
    out, note = main._rank_matches_near(ranked, candidates, "glaciers", phrase, origin)
    assert out == ranked and note is None


# ---------- get_park_details ----------

def test_same_titled_fees_carry_their_description():
    fees = [
        {"title": "Entrance - Private Vehicle", "cost": "30.00", "description": "1-Day Pass. Valid for one day."},
        {"title": "Entrance - Private Vehicle", "cost": "35.00", "description": "7-Day Pass. Valid for seven days."},
        {"title": "Entrance - Per Person", "cost": "15.00", "description": "Walk-in or bicycle."},
    ]
    assert fee_lines(fees) == [
        "Entrance - Private Vehicle: $30.00 (1-Day Pass)",
        "Entrance - Private Vehicle: $35.00 (7-Day Pass)",
        "Entrance - Per Person: $15.00",
    ]


# ---------- compare_parks ----------

def test_compare_shows_activities_only_one_park_has_and_straight_line_miles():
    compare = {"data": [
        {"parkCode": "zion", "fullName": "Zion National Park", "latitude": "37.2984", "longitude": "-113.0265",
         "activities": [{"name": "Hiking"}, {"name": "Camping"}, {"name": "Climbing"}, {"name": "Horse Camping"}]},
        {"parkCode": "brca", "fullName": "Bryce Canyon National Park", "latitude": "37.5839", "longitude": "-112.1828",
         "activities": [{"name": "Hiking"}, {"name": "Camping"}, {"name": "Snowshoeing"}]},
    ]}
    structured, text = format_compare(compare)
    zion, brca = structured["parks"]
    assert "Climbing" in zion["uniqueActivities"] and "Hiking" not in zion["uniqueActivities"]
    assert brca["uniqueActivities"] == ["Snowshoeing"]
    assert "Activities NPS lists only for this park" in text and "Top activities" not in text
    assert structured["straightLineMiles"][0]["miles"] in range(45, 60)
    assert "miles in a straight line (driving is longer)" in text


def test_straight_line_gaps_skip_parks_without_coordinates():
    assert straight_line_gaps([{"name": "A"}, {"name": "B", "latitude": "1", "longitude": "1"}]) == []


# ---------- plan_trip ----------

def test_canonical_json_can_be_left_out_of_the_text_for_chatgpt():
    resp = {"data": {"content": "Day 1 in Zion.", "canonicalPlan": {"parkName": "Zion National Park", "parkCode": "zion",
                                                                   "days": [{"dayNumber": 1, "stops": []}]}}}
    _, with_json = format_plan_trip(resp, user_message="plan", canonical_json_in_text=True)
    _, without = format_plan_trip(resp, user_message="plan", canonical_json_in_text=False)
    assert "Canonical trip (machine-readable)" in with_json
    assert "Canonical trip (machine-readable)" not in without
    assert "Day 1 in Zion." in without


# ---------- new tool formatters ----------

LINKS = {"data": {
    "parkCode": "zion", "park": "Zion National Park", "access": "drive",
    "tripDetailsUsed": {"dates": {"start": "2027-05-10", "end": "2027-05-13"}, "adults": 2, "children": None, "departureCity": None},
    "flights": [{"airportCode": "LAS", "airportName": "Harry Reid International", "role": "primary",
                 "searchUrl": "https://www.google.com/travel/flights?q=Flights%20to%20LAS", "departureCity": "not_given"}],
    "lodging": [{"place": "Springdale", "searchUrl": "https://www.booking.com/searchresults.html?ss=Springdale",
                 "airbnbSearchUrl": "https://www.airbnb.com/s/homes?query=Springdale"}],
    "rentalCars": [], "omitted": [{"category": "rental_car", "reason": "traveler_said_no_rental_car"}],
}}


def test_booking_links_text_says_they_are_searches_and_lists_official_reservations():
    campgrounds = {"data": [{"name": "Watchman Campground", "reservationUrl": "https://www.recreation.gov/camping/campgrounds/232445",
                             "campsites": {"totalSites": "176"}}]}
    permits = {"data": [{"name": "Angels Landing Permits", "type": "Permit", "reservationUrl": "https://www.recreation.gov/permits/4675310"}]}
    structured, text = format_booking_links(LINKS, campgrounds, permits)
    assert "[Watchman Campground](https://www.recreation.gov/camping/campgrounds/232445)" in text
    assert "Angels Landing Permits" in text
    assert "Springdale: [Booking.com](https://www.booking.com/searchresults.html?ss=Springdale)" in text
    assert "[Airbnb](https://www.airbnb.com/s/homes?query=Springdale)" in text
    assert "show no prices or availability, and nothing is booked" in text
    assert "No departure city was given" in text
    assert "[Harry Reid International (LAS)](https://www.google.com/travel/flights?q=Flights%20to%20LAS)" in text
    assert "which they can change on Google Flights" in text
    assert "$" not in text
    assert "Rental cars left out because they said they do not need one." in text
    assert structured["officialReservations"]["campgrounds"][0]["name"] == "Watchman Campground"


def test_live_conditions_quotes_official_pages_and_marks_unknowns():
    resp = {"data": {"park": {"parkCode": "romo", "name": "Rocky Mountain National Park"}, "topics": ["roads", "parking"],
                     "checkedAt": "2026-12-18T19:00:00Z",
                     "findings": [{"topic": "roads", "title": "Current Conditions", "url": "https://www.nps.gov/romo/planyourvisit/conditions.htm",
                                   "authority": "official_owner", "excerpt": "Trail Ridge Road is closed for the season.",
                                   "observedAt": "2026-12-18T19:00:00Z"}]}}
    structured, text = format_live_conditions(resp, nps_alerts=["Winter storm"])
    assert "> Trail Ridge Road is closed for the season." in text
    assert "https://www.nps.gov/romo/planyourvisit/conditions.htm" in text
    assert "Nothing official was found for: Parking" in text
    assert "## NPS alerts" in text
    empty, empty_text = format_live_conditions({"data": {"park": {"name": "X"}, "topics": ["roads"], "findings": []}})
    assert "unknown, not open or closed" in empty_text


THINGS = {"data": [
    {"title": "Hike to Alberta Falls", "shortDescription": "A popular waterfall hike.", "duration": "1-2 Hours",
     "activities": [{"name": "Hiking"}], "url": "https://www.nps.gov/thingstodo/alberta-falls.htm", "season": ["Summer"]},
    {"title": "Drive Trail Ridge Road", "shortDescription": "Scenic drive.", "duration": "2-4 Hours",
     "activities": [{"name": "Scenic Driving"}]},
    {"title": "Hike to Sky Pond", "shortDescription": "A long hike past a waterfall.", "duration": "5-7 Hours",
     "activities": [{"name": "Hiking"}], "isReservationRequired": "false"},
    {"title": "Bear Lake Loop", "shortDescription": "Short accessible walk.", "duration": "30-45 Minutes",
     "activities": [{"name": "Hiking"}, {"name": "Walking"}]},
]}


def test_durations_parse_to_hours():
    assert duration_hours("1-2 Hours") == 2.0
    assert duration_hours("30-45 Minutes") == 0.75
    assert duration_hours("1-3 Days") == 72.0
    assert duration_hours("") is None


def test_easy_hikes_list_matching_hikes_shortest_first():
    items, applied = select_things_to_do(THINGS["data"], query="easy hikes", max_hours=None, limit=10)
    assert [i["title"] for i in items] == ["Bear Lake Loop", "Hike to Alberta Falls", "Hike to Sky Pond"]
    assert applied["shortFirst"] is True


def test_things_to_do_filters_by_duration_and_keyword():
    items, _ = select_things_to_do(THINGS["data"], query="waterfalls", max_hours=3, limit=10)
    assert [i["title"] for i in items] == ["Hike to Alberta Falls"]
    _, text = format_things_to_do(THINGS, park_code="romo", park_name="Rocky Mountain National Park",
                                  query="scenic drives", max_hours=None, limit=5)
    assert "Drive Trail Ridge Road" in text and "Alberta Falls" not in text
    assert "get_live_conditions" in text


# ---------- new tools end to end with a fake backend ----------

class Backend:
    def __init__(self):
        self.calls: list[tuple[str, Any]] = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        return None

    async def search_parks(self, **kw):
        return {"data": [{"parkCode": "romo", "fullName": "Rocky Mountain National Park"},
                         {"parkCode": "zion", "fullName": "Zion National Park"}]}

    async def get_booking_links(self, code, **trip):
        self.calls.append(("booking", trip))
        return LINKS

    async def get_park_campgrounds(self, code):
        return {"data": []}

    async def get_park_permits(self, code):
        return {"data": []}

    async def get_park_alerts(self, code):
        return {"data": []}

    async def get_live_conditions(self, code, question, topics):
        self.calls.append(("live", (code, question, topics)))
        return {"data": {"park": {"parkCode": code, "name": "Rocky Mountain National Park"}, "topics": ["roads"], "findings": []}}

    async def get_park_activities(self, code):
        return THINGS

    async def get_park_things_to_do(self, code):
        return THINGS


def _run(fn, **kwargs):
    backend = Backend()

    async def go():
        with patch("server.main.TrailVerseClient", return_value=backend), \
             patch("server.main._check_rate_limit", AsyncMock(return_value=None)), \
             patch("server.observability.emit"):
            return await fn(**kwargs)

    return asyncio.run(go()), backend


def _text(result):
    return "\n".join(b.text for b in result.content)


def test_get_booking_links_passes_only_what_the_user_gave():
    result, backend = _run(main.get_booking_links, park_code="zion", start_date="2027-05-10", end_date="2027-05-13", adults=2)
    assert not result.isError
    trip = backend.calls[0][1]
    assert trip["from"] is None and trip["mode"] is None
    assert trip["start"] == "2027-05-10" and trip["adults"] == 2


def test_get_booking_links_rejects_bad_dates():
    result, _ = _run(main.get_booking_links, park_code="zion", start_date="May 10")
    assert result.isError


def test_get_live_conditions_sends_the_question_and_reports_unknown():
    result, backend = _run(main.get_live_conditions, park_code="Rocky Mountain", question="Is Trail Ridge Road open?")
    assert not result.isError
    assert backend.calls[0] == ("live", ("romo", "Is Trail Ridge Road open?", None))
    assert "unknown, not open or closed" in _text(result)


def test_find_things_to_do_end_to_end():
    result, _ = _run(main.find_things_to_do, park_code="romo", query="easy hikes")
    assert not result.isError
    assert "Bear Lake Loop" in _text(result)


def test_airbnb_search_counts_as_a_lodging_search_link():
    from server.formatters import extract_booking_links
    links = extract_booking_links(None, "Stay in [Springdale on Airbnb](https://www.airbnb.com/s/homes?query=Springdale%2C%20Utah)")
    assert links == [{"label": "Springdale on Airbnb", "url": "https://www.airbnb.com/s/homes?query=Springdale%2C%20Utah", "kind": "lodging_search"}]


# ---------- follow-up fixes ----------

def test_things_to_do_names_the_park_from_the_nps_records_when_given_a_code():
    resp = {"data": [{"title": "Bear Lake Loop", "duration": "30-60 Minutes", "shortDescription": "An easy loop.",
                      "activities": [{"name": "Hiking"}],
                      "relatedParks": [{"parkCode": "romo", "fullName": "Rocky Mountain National Park"}]}]}
    structured, text = format_things_to_do(resp, park_code="romo", park_name=None, query=None, max_hours=None, limit=5)
    assert text.startswith("# Things to do at Rocky Mountain National Park")
    _, fallback = format_things_to_do({"data": []}, park_code="romo", park_name=None, query=None, max_hours=None, limit=5)
    assert fallback.startswith("# Things to do at ROMO")


def test_find_things_to_do_reads_the_per_park_list_and_falls_back_on_404():
    from server.client import TrailVerseAPIError

    record = {"title": "Sprague Lake", "duration": "1-2 Hours", "shortDescription": "Flat loop.",
              "activities": [{"name": "Hiking"}], "relatedParks": [{"parkCode": "romo", "fullName": "Rocky Mountain National Park"}]}

    class Backend:
        def __init__(self, has_route):
            self.has_route = has_route
            self.calls = []

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def get_park_things_to_do(self, code):
            self.calls.append("things-to-do")
            if not self.has_route:
                raise TrailVerseAPIError("not found", status=404)
            return {"data": [record]}

        async def get_park_activities(self, code):
            self.calls.append("activities")
            return {"data": [record]}

        async def get_park_alerts(self, code):
            return {"data": []}

    for has_route, expected in ((True, ["things-to-do"]), (False, ["things-to-do", "activities"])):
        backend = Backend(has_route)
        with patch.object(main, "TrailVerseClient", lambda: backend), \
             patch.object(main, "_resolve_park", AsyncMock(return_value=SimpleNamespace(ok=True, code="romo", name=None))), \
             patch.object(main, "_check_rate_limit", AsyncMock(return_value=None)):
            result = asyncio.run(main.find_things_to_do(park_code="romo", query=None, max_duration_hours=None, limit=5, ctx=None))
        assert backend.calls == expected
        assert "Sprague Lake" in result.content[0].text
        assert "Rocky Mountain National Park" in result.content[0].text

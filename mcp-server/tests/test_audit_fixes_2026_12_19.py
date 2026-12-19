"""Fixes from the Dec 19 audit of all eight tools across the NPS catalog.

Each cause was found on many sites at once; every test checks the general
rule with records shaped like the NPS data that showed it, not a park name.
"""
from __future__ import annotations

import asyncio
from datetime import date
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from server import main
from server.client import TrailVerseAPIError
from server.formatters import _alert_staleness, _normalize_alert, _strip_html
from server.travel_tools import format_booking_links, format_live_conditions, format_things_to_do

TODAY = date(2026, 12, 19)


# ---------- 1. alert age ----------

def test_a_start_date_alone_never_makes_an_ongoing_closure_outdated():
    for text in ("Effective November 7, 2026, the key is closed to visitors.",
                 "Starting Sept 21 the eastern section of the loop trail is closed for repairs.",
                 "As of 3/2/2026 the campground is closed."):
        assert _alert_staleness(text, date(2026, 11, 6), TODAY) is None, text


def test_a_range_still_running_is_current_and_a_finished_one_is_not():
    assert _alert_staleness("Road closed Dec 14-31 for paving.", date(2026, 12, 10), TODAY) is None
    assert _alert_staleness("Expect snow December 11-13.", date(2026, 12, 10), TODAY) == "dates_passed"
    assert _alert_staleness("Closed March 3 through November 20, 2026.", date(2026, 2, 1), TODAY) == "dates_passed"


def test_an_alert_nps_has_not_touched_for_over_a_year_is_kept_with_a_caveat():
    old = {"title": "Boater Awareness", "description": "Watch for manatees in the channel.",
           "lastIndexedDate": "2022-09-07 10:00:00.0"}
    alert = _normalize_alert(old, park_code="bisc", today=TODAY)
    assert alert["title"] == "Boater Awareness"
    assert alert["staleCaveat"].startswith("Posted Sep 7, 2022; NPS hasn't updated it in over a year")
    recent = dict(old, lastIndexedDate="2026-03-01 10:00:00.0")
    assert _normalize_alert(recent, park_code="bisc", today=TODAY)["staleCaveat"] is None


# ---------- 2. park-wide records ----------

def _thing(title, *, lat="40.3", lon="-105.6", desc="A walk.", duration="1-2 Hours", acts=("Hiking",), tags=()):
    return {"title": title, "latitude": lat, "longitude": lon, "shortDescription": desc, "duration": duration,
            "activities": [{"name": a} for a in acts], "tags": list(tags)}


def test_records_with_no_map_position_come_after_real_places_and_are_marked():
    resp = {"data": [
        _thing("Listen to the Park Podcast", lat="", lon="", acts=("Junior Ranger",)),
        _thing("Island Webcam", lat="", lon=""),
        _thing("Lake Loop"),
    ]}
    structured, text = format_things_to_do(resp, park_code="test", park_name="Test Park", query=None,
                                           max_hours=None, limit=5)
    titles = [i["title"] for i in structured["items"]]
    assert titles[0] == "Lake Loop"
    assert set(titles[1:]) == {"Listen to the Park Podcast", "Island Webcam"}
    assert structured["items"][0]["npsParkWide"] is False
    assert all(i["npsParkWide"] for i in structured["items"][1:])
    assert "park-wide, NPS gives no single location" in text


# ---------- 3. easy lists ----------

def test_gentle_searches_leave_out_what_nps_itself_rates_moderate_or_difficult():
    resp = {"data": [
        _thing("Mountain Loop", desc="A moderate loop with views.", duration="1-2 Hours"),
        _thing("Canyon Route", desc="This route is moderately difficult.", duration="1-2 Hours"),
        _thing("Fall Colors Walk", desc="Enjoy moderate temperatures in fall on this flat path.", duration="1-2 Hours"),
        _thing("Gentle Path", desc="A short trail that is not difficult at all.", duration="30-60 Minutes"),
    ]}
    structured, text = format_things_to_do(resp, park_code="test", park_name="Test Park", query="easy hikes",
                                           max_hours=None, limit=5)
    assert [i["title"] for i in structured["items"]] == ["Gentle Path", "Fall Colors Walk"]
    assert "Left out 2 entries whose NPS description calls them moderate, difficult" in text
    # Without an easy or timed ask nothing is left out for its wording.
    structured, _ = format_things_to_do(resp, park_code="test", park_name="Test Park", query="hikes",
                                        max_hours=None, limit=5)
    assert len(structured["items"]) == 4


# ---------- 4. weak and empty answers ----------

def test_tag_only_matches_are_named_as_loose_matches():
    resp = {"data": [], "placesComplete": True, "places": [
        {"title": "Plant Wayside Sign", "latitude": "67.1", "longitude": "-159.0", "tags": ["self-guided tour"],
         "amenities": [], "listingDescription": "A sign about plants."},
    ]}
    structured, text = format_things_to_do(resp, park_code="test", park_name="Test Park", query="tours",
                                           max_hours=None, limit=5)
    assert [i["title"] for i in structured["items"]] == ["Plant Wayside Sign"]
    assert "No NPS place name or activity at this park mentions 'tours'" in text
    assert "find_events may show them with dates" in text


def test_a_real_name_match_gets_no_loose_match_line():
    resp = {"data": [_thing("Ranger-Led Cave Tour", acts=("Guided Tours",))], "placesComplete": True, "places": []}
    _, text = format_things_to_do(resp, park_code="test", park_name="Test Park", query="tours",
                                  max_hours=None, limit=5)
    assert "loose matches" not in text and "find_events" not in text


# ---------- 5. booking lists ----------

def _permits(*names):
    return {"data": [{"name": n, "reservationUrl": f"https://www.recreation.gov/permits/{i}", "type": "Permit"}
                     for i, n in enumerate(names)]}


def test_permits_named_for_another_season_go_last_and_are_marked():
    links = {"data": {"park": "Test Park", "tripDetailsUsed": {"dates": {"start": "2027-05-14", "end": "2027-05-17"}}}}
    structured, text = format_booking_links(
        links, None, _permits("Summit Trail Permits - Fall Seasonal Lottery", "Summit Trail Permits - Spring Seasonal Lottery",
                              "River Trip Permits"))
    names = [p["name"] for p in structured["officialReservations"]["permits"]]
    assert names[-1] == "Summit Trail Permits - Fall Seasonal Lottery"
    assert "(its name gives a different season from your trip)" in text
    assert text.count("different season") == 1


def test_long_official_lists_say_how_many_are_not_shown():
    camps = {"data": [{"name": f"Camp {i}", "reservationUrl": f"https://www.recreation.gov/camping/{i}",
                       "campsites": {"totalSites": str(100 - i)}} for i in range(14)]}
    structured, text = format_booking_links({"data": {"park": "Test Park"}}, camps, None)
    assert len(structured["officialReservations"]["campgrounds"]) == 10
    assert structured["officialReservations"]["campgroundsNotListed"] == 4
    assert "4 more campgrounds on Recreation.gov with fewer listed sites" in text


# ---------- 6. park names and codes ----------

class _Backend:
    def __init__(self, details_status=None):
        self.details_status = details_status

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        return None

    async def get_park_details(self, code):
        if self.details_status:
            raise TrailVerseAPIError("not found", status=self.details_status)
        return {"data": {"park": {"fullName": "Afro-American Burial Ground National Monument"}}}

    async def get_park_things_to_do(self, code):
        return {"data": []}

    async def get_park_alerts(self, code):
        return {"data": []}


def _things(backend):
    async def go():
        with patch.object(main, "TrailVerseClient", lambda: backend), \
             patch.object(main, "_resolve_park", AsyncMock(return_value=SimpleNamespace(ok=True, code="xxxx", name=None))), \
             patch.object(main, "_check_rate_limit", AsyncMock(return_value=None)), \
             patch("server.observability.emit"):
            return await main.find_things_to_do(park_code="xxxx", query=None, max_duration_hours=None, limit=5, ctx=None)
    return asyncio.run(go())


def test_find_things_to_do_rejects_a_code_no_nps_site_uses():
    result = _things(_Backend(details_status=404))
    assert result.isError
    assert "UNKNOWN_PARK_CODE" in result.content[0].text or result.structuredContent.get("code") == "UNKNOWN_PARK_CODE"


def test_find_things_to_do_names_the_park_not_its_code():
    result = _things(_Backend())
    assert not result.isError
    assert result.content[0].text.startswith("# Things to do at Afro-American Burial Ground National Monument")


def test_a_backend_hiccup_does_not_turn_a_real_code_into_an_unknown_one():
    assert not _things(_Backend(details_status=503)).isError


# ---------- 7. tracking codes ----------

def test_tracking_tags_are_removed_from_every_link_and_nothing_else_is():
    text = ("[Tips](https://www.nps.gov/grca/planyourvisit/index.htm?_ga=2.1.2&utm_source=fb#top) and "
            "https://example.org/signup?id=7&fbclid=abc&mibextid=Z")
    out = main.strip_tracking_params(text)
    assert "https://www.nps.gov/grca/planyourvisit/index.htm#top" in out
    assert "https://example.org/signup?id=7" in out and "fbclid" not in out and "mibextid" not in out
    flights = "https://www.google.com/travel/flights?q=Flights%20to%20DEN&hl=en&curr=USD"
    assert main.strip_tracking_params({"u": [flights]}) == {"u": [flights]}


def test_tool_results_go_out_without_tracking_tags():
    result = main._tool_result({"url": "https://a.org/x?utm_medium=email"}, "See https://a.org/x?gclid=1", {},
                               machine_readable=False)
    assert result.content[0].text == "See https://a.org/x"


# ---------- 8. HTML entities ----------

def test_page_titles_and_passages_show_plain_characters():
    assert _strip_html("Traffic &amp; Travel Tips &#39;today&#39;") == "Traffic & Travel Tips 'today'"
    _, text = format_live_conditions({"data": {"park": {"name": "Test Park"}, "topics": ["parking"], "findings": [
        {"topic": "parking", "title": "Traffic &amp; Travel Tips", "url": "https://www.nps.gov/x.htm",
         "observedAt": "2026-12-19T17:03:28Z", "excerpt": "Lots fill by 9 am &amp; stay full."}]}})
    assert "[Traffic & Travel Tips]" in text and "> Lots fill by 9 am & stay full." in text


# ---------- 9. topic searches keep the backend's relevance order ----------

def test_a_topic_query_is_not_reordered_by_a_name_sharing_its_first_word():
    from server.search_ranking import rerank_search_results
    parks = [{"fullName": "Gettysburg National Military Park", "designation": "National Military Park", "states": "PA"},
             {"fullName": "Antietam National Battlefield", "designation": "National Battlefield", "states": "MD"},
             {"fullName": "Birmingham Civil Rights National Monument", "designation": "National Monument", "states": "AL"}]
    out = rerank_search_results({"data": parks}, "civil war battlefields")["data"]
    assert out[-1]["fullName"].startswith("Birmingham")
    # A query that names a park still puts that park first.
    caves = [{"fullName": "Carlsbad Caverns National Park", "designation": "National Park", "states": "NM"},
             {"fullName": "Mammoth Cave National Park", "designation": "National Park", "states": "KY"},
             {"fullName": "Wind Cave National Park", "designation": "National Park", "states": "SD"}]
    assert rerank_search_results({"data": caves}, "wind cave")["data"][0]["fullName"] == "Wind Cave National Park"


def test_matches_past_the_limit_are_named_so_no_fitting_site_is_dropped():
    from server.formatters import format_search
    from server.search_ranking import rerank_search_results
    parks = [{"parkCode": f"p{i}", "fullName": f"Battlefield {i:02d}", "designation": "National Battlefield",
              "states": "VA", "description": "A Civil War battlefield."} for i in range(14)]
    resp = rerank_search_results({"data": parks, "count": 14}, "civil war battlefields", limit=10)
    structured, text = format_search(resp, query="civil war battlefields")
    assert len(structured["parks"]) == 10
    assert "Also matching: Battlefield 10, Battlefield 11, Battlefield 12, Battlefield 13." in text


def test_backend_relevance_score_outranks_site_type_and_only_ties_use_it():
    from server.search_ranking import rerank_search_results
    parks = [
        {"fullName": "Harry S Truman National Historic Site", "designation": "National Historic Site", "states": "MO", "searchScore": 7.5},
        {"fullName": "Pinnacles National Park", "designation": "National Park", "states": "CA", "searchScore": 3.5},
        {"fullName": "Eisenhower National Historic Site", "designation": "National Historic Site", "states": "PA", "searchScore": 3.5},
        {"fullName": "President William Jefferson Clinton Birthplace Home National Historic Site",
         "designation": "National Historic Site", "states": "AR", "searchScore": 53},
    ]
    out = [p["fullName"].split(" National")[0] for p in rerank_search_results({"data": parks}, "presidents homes")["data"]]
    assert out == ["President William Jefferson Clinton Birthplace Home", "Harry S Truman", "Pinnacles", "Eisenhower"]

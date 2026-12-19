"""Follow-up fixes to get_booking_links, get_live_conditions and
find_things_to_do, from tests run on Rocky Mountain on 2026-12-18 at night:

- booking links did not say which side of the park each gateway town serves;
- live conditions listed the NPS winter storm alert of Dec 11-13 without the
  possibly-outdated caveat get_park_details shows for the same alert;
- "easy hikes" found no named trail (NPS lists 12 things-to-do records for the
  park and no trail among them), showed "2-2 Hours", and printed "reservation
  required" on records whose NPS note is the park's timed-entry system.
"""
from __future__ import annotations

from datetime import date

from server.travel_tools import (
    alert_titles,
    duration_label,
    format_booking_links,
    format_live_conditions,
    format_things_to_do,
    select_things_to_do,
)

TIMED = ("From late May to mid-October, a timed entry reservation is required to enter all areas of "
         "Rocky Mountain National Park during certain times of the day. Details on Recreation.gov.")

THINGS = [
    {"title": "Hiking with Traction Devices", "shortDescription": "Use traction devices on icy trails.",
     "activities": [{"name": "Hiking"}], "isReservationRequired": "false", "duration": ""},
    {"title": "Visit the Holzwarth Historic Site", "shortDescription": "Take a step back in time.",
     "activities": [{"name": "Hiking"}], "isReservationRequired": "true", "reservationDescription": TIMED},
    {"title": "Enjoy a Scenic Drive on Trail Ridge Road", "shortDescription": "48 miles one way.",
     "activities": [{"name": "Scenic Driving"}], "isReservationRequired": "true", "reservationDescription": TIMED,
     "duration": "2-2 Hours"},
    {"title": "Guided Cave Tour", "shortDescription": "A ranger-led tour.", "activities": [{"name": "Guided Tours"}],
     "isReservationRequired": "true", "reservationDescription": "Tickets are sold online up to 30 days ahead."},
]
PLACES = [
    {"title": "Bear Lake", "url": "https://www.nps.gov/places/bear-lake.htm", "amenities": ["Trailhead", "Restroom"],
     "tags": ["bear lake"], "listingDescription": "Bear Lake Road ends at the Bear Lake parking area.",
     "bodyText": "Bear Lake Road ends here. From the parking area, take a short walk on a marked path to reach Bear Lake.",
     "relatedParks": [{"parkCode": "romo", "fullName": "Rocky Mountain National Park"}]},
    {"title": "Sky Pond Trailhead", "amenities": ["Trailhead"], "tags": ["hiking"],
     "listingDescription": "A strenuous climb past Alberta Falls.", "bodyText": "Strenuous, with steep sections."},
    {"title": "Alluvial Fan", "amenities": ["Toilet - Vault/Composting"], "tags": ["waterfall", "hiking"],
     "listingDescription": "A cascade of water through a boulder field.",
     "bodyText": "The trail to the Alluvial Fan was designed to be fully accessible."},
    {"title": "Moraine Park", "amenities": [], "tags": ["meadow"], "listingDescription": "A wide meadow.",
     "bodyText": "Several trails begin near the meadow."},
    {"title": "Beaver Meadows Entrance", "amenities": [], "tags": ["entrance station"],
     "listingDescription": "Enter the park here.", "bodyText": "Trailhead parking information."},
    {"title": "Holzwarth Historic Site", "amenities": ["Trailhead"], "tags": ["history"],
     "listingDescription": "A historic ranch.", "bodyText": "A short walk to the ranch."},
]
RESP = {"data": THINGS, "places": PLACES, "placesComplete": True}


# ---------- get_booking_links ----------

def test_lodging_towns_say_which_side_of_the_park_they_serve():
    links = {"data": {"park": "Rocky Mountain National Park", "lodging": [
        {"place": "Estes Park, Colorado", "side": "East side, near the Beaver Meadows and Fall River entrances",
         "searchUrl": "https://www.booking.com/searchresults.html?ss=Estes%20Park"},
        {"place": "Grand Lake, Colorado", "side": "West side, near the Grand Lake entrance",
         "searchUrl": "https://www.booking.com/searchresults.html?ss=Grand%20Lake"},
        {"place": "Somewhere, Colorado", "searchUrl": "https://www.booking.com/searchresults.html?ss=Somewhere"},
    ]}}
    structured, text = format_booking_links(links)
    assert "- Estes Park, Colorado (East side, near the Beaver Meadows and Fall River entrances): [Booking.com]" in text
    assert "- Grand Lake, Colorado (West side, near the Grand Lake entrance): [Booking.com]" in text
    assert "- Somewhere, Colorado: [Booking.com]" in text
    assert structured["lodging"][0]["side"].startswith("East side")


# ---------- get_live_conditions ----------

STORM = {"title": "Winter storm forecast for weekend of December 11-13", "category": "Caution",
         "description": "Expect snow December 11-13.", "url": "https://www.nps.gov/romo/planyourvisit/conditions.htm",
         "lastIndexedDate": "2026-12-10 09:00:00.0"}
CLOSURE = {"title": "Old Fall River Road closed", "category": "Park Closure",
           "description": "Closed to vehicles until further notice.", "lastIndexedDate": "2026-12-15 09:00:00.0"}


def test_live_conditions_alerts_carry_the_same_outdated_caveat_as_park_details():
    alerts = alert_titles({"data": [STORM, CLOSURE]}, park_code="romo", today=date(2026, 12, 19))
    assert [a["title"] for a in alerts] == ["Old Fall River Road closed", STORM["title"]]  # newest first
    assert alerts[0]["staleCaveat"] is None
    assert "may be outdated" in alerts[1]["staleCaveat"]
    structured, text = format_live_conditions(
        {"data": {"park": {"name": "Rocky Mountain National Park"}, "topics": ["roads"], "findings": []}},
        nps_alerts=alerts)
    assert "- Old Fall River Road closed — posted Dec 15" in text
    assert ("- [Winter storm forecast for weekend of December 11-13](https://www.nps.gov/romo/planyourvisit/conditions.htm)"
            " — Posted Dec 10; the dates it mentions have passed, so it may be outdated.") in text
    assert structured["npsAlerts"][1]["staleCaveat"]


def test_live_conditions_alert_caveat_matches_park_details_logic():
    from server.formatters import _normalize_alert
    via_details = _normalize_alert(STORM, park_code="romo", today=date(2026, 12, 19))
    via_live = alert_titles({"data": [STORM]}, park_code="romo", today=date(2026, 12, 19))[0]
    assert via_live["staleCaveat"] == via_details["staleCaveat"]


# ---------- find_things_to_do ----------

def test_duration_reads_as_plain_words():
    assert duration_label("2-2 Hours") == "2 hours"
    assert duration_label("1-2 Hours") == "1–2 hours"
    assert duration_label("30-45 Minutes") == "30–45 minutes"
    assert duration_label("1 Hour") == "1 hour"
    assert duration_label("") is None


def test_easy_hikes_come_from_nps_places_with_named_trails():
    structured, text = format_things_to_do(RESP, park_code="romo", park_name="Rocky Mountain National Park",
                                           query="easy hikes", max_hours=None, limit=10)
    titles = [i["title"] for i in structured["items"]]
    # Entries NPS calls short or accessible come first, quoted; NPS's strenuous trail goes last.
    assert set(titles[:2]) == {"Bear Lake", "Alluvial Fan"}
    # The general "Hiking with Traction Devices" page comes after named places.
    assert titles[-1] == "Hiking with Traction Devices"
    assert titles[-2] == "Sky Pond Trailhead"
    assert 'NPS: "From the parking area, take a short walk on a marked path to reach Bear Lake."' in text
    # Services and a place already named by a things-to-do record are not listed.
    assert "Beaver Meadows Entrance" not in titles
    assert titles.count("Visit the Holzwarth Historic Site") == 1 and "Holzwarth Historic Site" not in titles
    # A road named "Trail Ridge" is not a hike; a meadow that only mentions trails is a passing mention.
    assert "Enjoy a Scenic Drive on Trail Ridge Road" not in titles
    assert "Moraine Park" not in titles
    assert "6 NPS places" in text and "4 NPS things-to-do records" in text


def test_timed_entry_reservations_are_explained_once_not_per_entry():
    structured, text = format_things_to_do(RESP, park_code="romo", park_name=None, query=None, max_hours=None, limit=10)
    assert text.count("reservation required") == 0
    assert "because of the park's timed-entry system, not a booking for the activity itself" in text
    assert "From late May to mid-October, a timed entry reservation is required" in text
    tour = next(i for i in structured["items"] if i["title"] == "Guided Cave Tour")
    assert tour["reservationRequired"] is True and tour["reservationIsParkTimedEntry"] is False
    assert "reservation: Tickets are sold online up to 30 days ahead." in text
    trail_ridge = next(i for i in structured["items"] if "Trail Ridge" in i["title"])
    assert trail_ridge["duration"] == "2 hours" and "2-2 Hours" not in text


def test_no_real_match_is_said_plainly():
    structured, text = format_things_to_do(RESP, park_code="romo", park_name=None, query="rock climbing",
                                           max_hours=None, limit=10)
    assert structured["items"] == []
    assert "Nothing in the NPS records for this park is listed as 'rock climbing'." in text


def test_passing_mentions_are_counted_not_listed():
    structured, text = format_things_to_do(RESP, park_code="romo", park_name=None, query="meadow walks", max_hours=None, limit=10)
    titles = [i["title"] for i in structured["items"]]
    assert titles == ["Moraine Park"]  # tagged meadow: a real match


def test_short_first_is_not_claimed_when_nothing_has_a_length():
    resp = {"data": [{"title": "Hike A", "activities": [{"name": "Hiking"}], "shortDescription": "A hike."},
                     {"title": "Hike B", "activities": [{"name": "Hiking"}], "shortDescription": "Another hike."}]}
    _, text = format_things_to_do(resp, park_code="zion", park_name="Zion", query="easy hikes", max_hours=None, limit=5)
    assert "not ordered by length" in text
    assert "shortest first" not in text


def test_time_limit_keeps_entries_without_a_listed_duration():
    items, applied = select_things_to_do(THINGS, query="hikes", max_hours=1, limit=10, places=PLACES)
    titles = [i["title"] for i in items]
    assert "Bear Lake" in titles and applied["maxHours"] == 1
    _, text = format_things_to_do(RESP, park_code="romo", park_name=None, query="scenic drives", max_hours=1, limit=10)
    assert "Trail Ridge" not in text  # 2 hours is over the limit
    assert "entries with no listed duration are kept" in text


def test_stops_of_one_self_guided_walk_are_one_entry():
    stops = [{"title": f"Big Trees Loop - {name}", "tags": ["hiking"], "url": f"https://www.nps.gov/places/{i}.htm",
              "listingDescription": "A stop on the loop.", "bodyText": "An easy, flat walk through the grove."}
             for i, name in enumerate(["Anatomy of a Giant", "Stages of Life", "Water and Wetlands"])]
    places = stops + [{"title": "Cathedral Lakes Trailhead", "amenities": ["Trailhead"], "tags": [],
                       "listingDescription": "Trailhead.", "bodyText": "A long climb."}]
    structured, text = format_things_to_do({"data": [], "places": places, "placesComplete": True}, park_code="yose", park_name="Yosemite",
                                           query="hikes", max_hours=None, limit=10)
    titles = [i["title"] for i in structured["items"]]
    assert titles.count("Big Trees Loop") == 1 and len(titles) == 2
    assert "3 stops listed by NPS" in text


def test_negated_easy_wording_is_not_evidence():
    from server.travel_tools import _easy_sentence
    assert _easy_sentence("This strenuous trail is not wheelchair accessible.") is None
    assert _easy_sentence("The route isn't easy in winter.") is None
    assert _easy_sentence("No part of it is flat, but the paved overlook is accessible to all.") is not None
    places = [{"title": "Steep Trail", "amenities": ["Trailhead"], "listingDescription": "Hike.",
               "bodyText": "This strenuous trail is not wheelchair accessible."},
              {"title": "River Walk", "amenities": ["Trailhead"], "listingDescription": "Walk.",
               "bodyText": "A short, paved walk along the river."}]
    structured, _ = format_things_to_do({"data": [], "places": places, "placesComplete": True}, park_code="zion",
                                        park_name="Zion", query="easy hikes", max_hours=None, limit=5)
    assert [i["title"] for i in structured["items"]] == ["River Walk", "Steep Trail"]
    assert structured["items"][1]["easyWording"] is None


def test_unread_places_are_never_reported_as_nothing_found():
    resp = {"data": [{"title": "Fishing", "activities": [{"name": "Fishing"}]}], "places": [], "placesComplete": False}
    structured, text = format_things_to_do(resp, park_code="romo", park_name="Rocky Mountain", query="easy hikes",
                                           max_hours=None, limit=5)
    assert structured["placesChecked"] is False and structured["items"] == []
    assert "NPS places (named trails, lakes and viewpoints) could not be read just now" in text
    assert "Nothing in the NPS records read for this park is listed as 'easy hikes'." in text
    _, empty = format_things_to_do({"data": [], "places": [], "placesComplete": False}, park_code="romo",
                                   park_name="Rocky Mountain", query=None, max_hours=None, limit=5)
    assert "NPS lists no things-to-do records for this park." in empty and "or places" not in empty


def test_easy_wording_is_about_the_walk_not_roads_parking_or_access_hours():
    """Live results on 2026-12-19 quoted these as easy; none says the walk is easy."""
    from server.travel_tools import _easy_sentence
    for sentence in (
        "Bear Lake Road is a paved road that is 9.2-miles.",
        "There are picnic tables and restrooms near the paved parking area.",
        "Hours :Accessible only while Tioga Road is open to vehicles, from late May or June.",
        "This tour begins at the Grizzly Giant Accessible Parking area.",
        "Although this trail is short, it begins at nearly 10,000 feet above sea level.",
        "Creek crossing: Water level changes seasonally.",
        "The Bowen-Baker Trailhead provides easy access to meadow areas in the valley.",
    ):
        assert _easy_sentence(sentence) is None, sentence
    for sentence in (
        "The Riverside Walk is a relatively flat and paved trail in the northern end of Zion Canyon.",
        "This short, easy walk offers stunning views of Yosemite Falls.",
        "The trail to the Alluvial Fan was designed to be fully accessible.",
        "The Grotto Trail is an easy, 1.0 mi round trip hike.",
    ):
        assert _easy_sentence(sentence) == sentence, sentence


def test_shuttle_routes_are_not_things_to_do():
    places = [{"title": "RMNP Shuttle Routes", "amenities": ["Parking - Auto"], "tags": ["hiking"],
               "listingDescription": "Shuttles to trailheads.", "bodyText": "Hikers ride to the trailheads."}]
    structured, _ = format_things_to_do({"data": [], "places": places, "placesComplete": True}, park_code="romo",
                                        park_name="Rocky Mountain", query="hikes", max_hours=None, limit=5)
    assert structured["items"] == []



YOSE_ALERTS = [{"title": "Tioga and Glacier Point Roads are closed due to snow", "postedLabel": "Dec 17",
                "url": "https://www.nps.gov/yose/planyourvisit/wroads.htm", "staleCaveat": None},
               {"title": "Tire chains may be required", "postedLabel": "Nov 24", "staleCaveat": None}]


def test_closed_roads_are_read_from_alert_titles():
    from server.travel_tools import closed_roads
    names = [n for n, _ in closed_roads(YOSE_ALERTS)]
    assert names == ["Tioga Road", "Glacier Point Road"]
    assert [n for n, _ in closed_roads([{"title": "Trail Ridge Road closed to through travel"}])] == ["Trail Ridge Road"]
    assert closed_roads([{"title": "Road to Lava Point and West Rim Trailhead closed"}]) == []
    assert closed_roads([{"title": "Glacier Point Road open"}]) == []


def test_general_pages_and_closed_road_places_come_last_with_the_reason():
    things = [{"title": "Hiking in Yosemite", "activities": [{"name": "Hiking"}],
               "shortDescription": "From a short walk to the base of a waterfall to a multi-day hike."}]
    places = [
        {"title": "Elizabeth Lake Trailhead", "amenities": ["Trailhead"], "listingDescription": "A lake hike.",
         "bodyText": "Hours :Accessible only while Tioga Road is open to vehicles, from late May or June. The trail climbs."},
        {"title": "Lower Yosemite Fall Trailhead", "amenities": ["Trailhead", "Wheelchair Accessible"],
         "listingDescription": "Waterfall.", "bodyText": "This short, easy walk rewards visitors with views."},
        {"title": "Gaylor Lakes Trailhead", "amenities": ["Trailhead"], "listingDescription": "High lakes.",
         "bodyText": "This hike offers some of the most spectacular views off of Tioga Road."},
    ]
    structured, text = format_things_to_do({"data": things, "places": places, "placesComplete": True},
                                           park_code="yose", park_name="Yosemite", query="easy hikes",
                                           max_hours=None, limit=10, alerts=YOSE_ALERTS)
    titles = [i["title"] for i in structured["items"]]
    assert titles[0] == "Lower Yosemite Fall Trailhead"
    # The overview page and both trailheads off closed Tioga Road come after the open trail.
    assert set(titles[1:]) == {"Hiking in Yosemite", "Elizabeth Lake Trailhead", "Gaylor Lakes Trailhead"}
    eliz = next(i for i in structured["items"] if i["title"] == "Elizabeth Lake Trailhead")
    assert eliz["closedRoad"] == "Tioga Road"
    assert eliz["seasonalAccess"] == "Accessible only while Tioga Road is open to vehicles, from late May or June."
    assert eliz["easyWording"] is None
    assert ("Its NPS text names Tioga Road; NPS alert: [Tioga and Glacier Point Roads are closed due to snow]"
            "(https://www.nps.gov/yose/planyourvisit/wroads.htm) (posted Dec 17)") in text
    assert 'Access (NPS): "Accessible only while Tioga Road is open to vehicles, from late May or June."' in text
    assert "An NPS overview page for this activity, not a single trail." in text
    assert structured["applied"]["behindClosedRoad"] == 2

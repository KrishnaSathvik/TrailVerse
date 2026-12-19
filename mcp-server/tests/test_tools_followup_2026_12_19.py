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


def test_hikes_come_from_nps_fields_not_descriptions():
    structured, text = format_things_to_do(RESP, park_code="romo", park_name="Rocky Mountain National Park",
                                           query="easy hikes", max_hours=None, limit=10)
    titles = [i["title"] for i in structured["items"]]
    # Hikes: places with NPS's Trailhead amenity or hiking tag, records under NPS's Hiking activity.
    assert set(titles) == {"Bear Lake", "Alluvial Fan", "Hiking with Traction Devices",
                           "Visit the Holzwarth Historic Site"}
    # A meadow whose description mentions trails, an entrance, and a drive on "Trail Ridge Road" are not hikes.
    assert not {"Moraine Park", "Beaver Meadows Entrance", "Enjoy a Scenic Drive on Trail Ridge Road"} & set(titles)
    # Nothing is labeled easy; NPS's own description is shown as written.
    assert "easy" not in text.replace("easy hikes", "")
    # On an easy search, the trailhead whose NPS description says strenuous is left out, and the answer says so.
    assert "Sky Pond Trailhead" not in titles
    assert "Left out 1 entry whose NPS description calls it moderate, difficult, challenging, strenuous or steep" in text
    assert "Hikes are the places NPS lists with a trailhead or a hiking tag" in text
    assert "read it to judge how hard a walk is" in text


def test_short_first_orders_by_nps_duration_then_wheelchair_accessible():
    things = [{"title": "Long Hike", "activities": [{"name": "Hiking"}], "duration": "5-7 Hours"},
              {"title": "Short Hike", "activities": [{"name": "Hiking"}], "duration": "30-45 Minutes"}]
    places = [{"title": "Plain Trailhead", "amenities": ["Trailhead"]},
              {"title": "Paved Loop", "amenities": ["Trailhead", "Wheelchair Accessible"]}]
    structured, text = format_things_to_do({"data": things, "places": places, "placesComplete": True},
                                           park_code="zion", park_name="Zion", query="short hikes",
                                           max_hours=None, limit=10)
    assert [i["title"] for i in structured["items"]] == ["Short Hike", "Long Hike", "Paved Loop", "Plain Trailhead"]
    assert "Paved Loop](" not in text and "**Paved Loop** — Trailhead, Wheelchair Accessible" in text
    assert structured["items"][2]["npsWheelchairAccessible"] is True


def test_accessible_asks_only_for_places_nps_marks_wheelchair_accessible():
    places = [{"title": "Paved Loop", "amenities": ["Trailhead", "Wheelchair Accessible"]},
              {"title": "Steep Trail", "amenities": ["Trailhead"],
               "bodyText": "An accessible trail, they say, though not really."}]
    structured, text = format_things_to_do({"data": [], "places": places, "placesComplete": True},
                                           park_code="yose", park_name="Yosemite", query="wheelchair accessible hikes",
                                           max_hours=None, limit=10)
    assert [i["title"] for i in structured["items"]] == ["Paved Loop"]
    assert "Only places NPS marks wheelchair accessible are listed." in text


def test_other_words_match_nps_names_and_labels_only():
    things = [{"title": "Hike to Alberta Falls", "activities": [{"name": "Hiking"}], "shortDescription": "A hike."},
              {"title": "Fishing", "activities": [{"name": "Fishing"}],
               "shortDescription": "Fish below the waterfall."}]
    structured, _ = format_things_to_do({"data": things, "places": [], "placesComplete": True}, park_code="romo",
                                        park_name="Rocky Mountain", query="waterfalls", max_hours=None, limit=10)
    # "Falls" in a name counts; a waterfall mentioned in a description does not.
    assert [i["title"] for i in structured["items"]] == ["Hike to Alberta Falls"]


def test_a_reservation_note_nps_repeats_is_shown_once():
    structured, text = format_things_to_do(RESP, park_code="romo", park_name=None, query=None, max_hours=None, limit=10)
    first = TIMED.split(". ")[0] + "."
    assert text.count(first) == 1
    assert f'NPS marks 2 of these as needing a reservation, with the same note: "{first}"' in text
    assert "reservation: Tickets are sold online up to 30 days ahead." in text
    trail_ridge = next(i for i in structured["items"] if "Trail Ridge" in i["title"])
    assert trail_ridge["duration"] == "2 hours" and "2-2 Hours" not in text


def test_no_match_is_said_plainly():
    structured, text = format_things_to_do(RESP, park_code="romo", park_name=None, query="rock climbing",
                                           max_hours=None, limit=10)
    assert structured["items"] == []
    assert "Nothing in the NPS records for this park is listed as 'rock climbing'." in text


def test_time_limit_keeps_entries_without_a_listed_duration():
    _, text = format_things_to_do(RESP, park_code="romo", park_name=None, query="scenic drives", max_hours=1, limit=10)
    assert "Trail Ridge" not in text  # NPS lists 2 hours, over the limit
    assert "entries with no listed duration are kept" in text


def test_stops_of_one_self_guided_walk_are_one_entry():
    stops = [{"title": f"Big Trees Loop - {name}", "tags": ["hiking"], "url": f"https://www.nps.gov/places/{i}.htm",
              "listingDescription": "A stop on the loop."}
             for i, name in enumerate(["Anatomy of a Giant", "Stages of Life", "Water and Wetlands"])]
    places = stops + [{"title": "Cathedral Lakes Trailhead", "amenities": ["Trailhead"], "listingDescription": "Trailhead."}]
    structured, text = format_things_to_do({"data": [], "places": places, "placesComplete": True}, park_code="yose",
                                           park_name="Yosemite", query="hikes", max_hours=None, limit=10)
    titles = [i["title"] for i in structured["items"]]
    assert titles.count("Big Trees Loop") == 1 and len(titles) == 2
    assert "3 stops listed by NPS" in text


def test_unread_places_are_never_reported_as_nothing_found():
    resp = {"data": [{"title": "Fishing", "activities": [{"name": "Fishing"}]}], "places": [], "placesComplete": False}
    structured, text = format_things_to_do(resp, park_code="romo", park_name="Rocky Mountain", query="easy hikes",
                                           max_hours=None, limit=5)
    assert structured["placesChecked"] is False and structured["items"] == []
    assert "NPS places (named trails, lakes and viewpoints) could not be read just now" in text
    assert "Nothing in the NPS records read for this park is listed as 'easy hikes'." in text


def test_an_alert_is_shown_only_when_it_names_the_place():
    alerts = [{"title": "Tioga and Glacier Point Roads are closed due to snow", "postedLabel": "Dec 17",
               "url": "https://www.nps.gov/yose/planyourvisit/wroads.htm"},
              {"title": "Mist Trail closed for rockfall repair", "postedLabel": "Dec 2", "staleCaveat": None,
               "url": "https://www.nps.gov/yose/planyourvisit/mist.htm"}]
    places = [{"title": "Elizabeth Lake Trailhead", "amenities": ["Trailhead"],
               "bodyText": "Accessible only while Tioga Road is open to vehicles."},
              {"title": "Mist Trail Trailhead", "amenities": ["Trailhead"], "listingDescription": "Two waterfalls."}]
    structured, text = format_things_to_do({"data": [], "places": places, "placesComplete": True}, park_code="yose",
                                           park_name="Yosemite", query="hikes", max_hours=None, limit=10,
                                           alerts=alerts)
    by_title = {i["title"]: i for i in structured["items"]}
    assert by_title["Mist Trail Trailhead"]["alert"]["title"] == "Mist Trail closed for rockfall repair"
    # The Tioga alert names a road, not Elizabeth Lake, so no alert is attached to it.
    assert by_title["Elizabeth Lake Trailhead"]["alert"] is None
    assert ("NPS alert naming it: [Mist Trail closed for rockfall repair]"
            "(https://www.nps.gov/yose/planyourvisit/mist.htm) (posted Dec 2)") in text



def test_a_place_folded_into_its_things_to_do_record_keeps_its_nps_flags():
    things = [{"title": "Visit the Holzwarth Historic Site", "activities": [{"name": "History"}]}]
    places = [{"title": "Holzwarth Historic Site", "amenities": ["Trailhead", "Wheelchair Accessible"]}]
    structured, _ = format_things_to_do({"data": things, "places": places, "placesComplete": True}, park_code="romo",
                                        park_name="Rocky Mountain", query="wheelchair accessible hikes",
                                        max_hours=None, limit=5)
    assert [i["title"] for i in structured["items"]] == ["Visit the Holzwarth Historic Site"]
    assert structured["items"][0]["npsWheelchairAccessible"] is True


def test_paddling_words_find_nps_paddling_records():
    things = [{"title": "Explore the River", "activities": [{"name": "Paddling"}]}]
    for q in ("kayaking", "paddle", "kayak", "canoeing"):
        structured, _ = format_things_to_do({"data": things, "places": [], "placesComplete": True}, park_code="voya",
                                            park_name="Voyageurs", query=q, max_hours=None, limit=5)
        assert [i["title"] for i in structured["items"]] == ["Explore the River"], q


# ---- Test-report fixes, Dec 19: relevance, services, other sites, permits ----

def _ttd(things, places, query, max_hours=None, park_name="Test Park", code="test"):
    return format_things_to_do({"data": things, "places": places, "placesComplete": True},
                               park_code=code, park_name=park_name, query=query, max_hours=max_hours, limit=10)


def test_shuttle_stops_picnic_areas_and_faq_pages_are_left_out_unless_asked_for():
    places = [{"title": "Lower Yosemite Fall Trailhead", "amenities": ["Trailhead"]},
              {"title": "Valley Shuttle Stop 6: Lower Yosemite Fall", "amenities": ["Bus/Shuttle Stop"]},
              {"title": "Lower Yosemite Fall Picnic Area", "amenities": ["Picnic Table"]},
              {"title": "Frequently Asked Questions", "tags": ["cave tour"]}]
    structured, text = _ttd([], places, "waterfalls")
    assert [i["title"] for i in structured["items"]] == ["Lower Yosemite Fall Trailhead"]
    assert "Left out 2 NPS places that are shuttle stop, picnic area, parking area, EV charger or FAQ page." in text
    structured, _ = _ttd([], places, "shuttle")
    assert [i["title"] for i in structured["items"]] == ["Valley Shuttle Stop 6: Lower Yosemite Fall"]
    structured, _ = _ttd([], places, "picnic")
    assert [i["title"] for i in structured["items"]] == ["Lower Yosemite Fall Picnic Area"]


def test_a_place_named_as_another_nps_site_is_left_out():
    places = [{"title": "Fort Raleigh National Historic Site", "amenities": ["Trailhead"]},
              {"title": "Buxton Woods Trail", "amenities": ["Trailhead"]},
              {"title": "Cape Hatteras National Seashore", "amenities": ["Trailhead"]}]
    structured, text = _ttd([], places, "hikes", park_name="Cape Hatteras National Seashore", code="caha")
    assert [i["title"] for i in structured["items"]] == ["Buxton Woods Trail", "Cape Hatteras National Seashore"]
    assert "Left out 1 NPS place named as a separate NPS site." in text


def test_tag_only_matches_do_not_pad_the_list_when_names_match():
    things = [{"title": "Cave Tours", "activities": [{"name": "Guided Tours"}]}]
    places = [{"title": "Broadway", "tags": ["cave tour", "Self-guided Tour"]},
              {"title": "Audubon Avenue", "tags": ["cave tour"]}]
    structured, text = _ttd(things, places, "tours")
    assert [i["title"] for i in structured["items"]] == ["Cave Tours"]
    assert "Left out 2 more NPS places that only carry those words in an NPS tag" in text
    # With no name match, the tagged places are still listed.
    structured, _ = _ttd([], places, "tours")
    assert {i["title"] for i in structured["items"]} == {"Broadway", "Audubon Avenue"}


def test_reservation_or_permit_things_go_last_on_gentle_searches():
    things = [{"title": "Angels Landing", "activities": [{"name": "Hiking"}], "duration": "1-2 Hours",
               "isReservationRequired": "true", "reservationDescription": "A permit is required."},
              {"title": "Riverside Walk", "activities": [{"name": "Hiking"}], "duration": "1-2 Hours",
               "shortDescription": "Easy, flat and paved."},
              {"title": "Long Walk", "activities": [{"name": "Hiking"}], "duration": "3-4 Hours"}]
    structured, text = _ttd(things, [], "easy hikes")
    assert [i["title"] for i in structured["items"]] == ["Riverside Walk", "Long Walk", "Angels Landing"]
    assert "Things NPS says need a reservation or permit are listed after the rest." in text
    # A plain search keeps NPS order.
    structured, _ = _ttd(things, [], "hikes")
    assert [i["title"] for i in structured["items"]][0] == "Angels Landing"


def test_word_filter_only_on_gentle_or_timed_searches():
    places = [{"title": "Chilnualna Falls Trailhead", "amenities": ["Trailhead"],
               "listingDescription": "It is a strenuous hike, but well worth it."},
              {"title": "Bridalveil Fall Trailhead", "amenities": ["Trailhead"],
               "listingDescription": "A short walk to the base of the fall."}]
    structured, text = _ttd([], places, "waterfalls for kids")
    assert [i["title"] for i in structured["items"]] == ["Bridalveil Fall Trailhead"]
    assert "Left out 1 entry whose NPS description calls it moderate, difficult, challenging, strenuous or steep" in text
    structured, _ = _ttd([], places, "waterfalls", max_hours=2)
    assert [i["title"] for i in structured["items"]] == ["Bridalveil Fall Trailhead"]
    structured, text = _ttd([], places, "waterfalls")
    assert len(structured["items"]) == 2 and "strenuous or steep" not in text.split("**")[0]


def test_booking_header_shows_a_travel_month_given_without_dates():
    from server.travel_tools import format_booking_links
    resp = {"data": {"park": "Acadia National Park", "parkCode": "acad", "flights": [], "lodging": [],
                     "rentalCars": [], "omitted": [], "tripDetailsUsed": {"dates": None, "month": 10}}}
    _, text = format_booking_links(resp)
    assert "travel in October (no exact dates, so the searches open without dates)" in text
    assert "No dates, travelers or departure city were given" not in text


def test_a_facility_carrying_this_parks_own_name_is_kept():
    places = [{"title": "Olympic National Park Visitor Center", "tags": ["visitor center"]},
              {"title": "Fort Raleigh National Historic Site", "tags": ["visitor center"]}]
    structured, _ = _ttd([], places, "visitor center", park_name="Olympic National Park", code="olym")
    assert [i["title"] for i in structured["items"]] == ["Olympic National Park Visitor Center"]


def test_reservation_things_go_last_even_when_they_match_more_words():
    things = [{"title": "Waterfall and Lake Walk", "activities": [{"name": "Hiking"}], "duration": "1 Hours",
               "isReservationRequired": "true"},
              {"title": "Lake Walk", "activities": [{"name": "Hiking"}], "duration": "1 Hours"}]
    structured, _ = _ttd(things, [], "easy waterfall lake hikes")
    assert [i["title"] for i in structured["items"]] == ["Lake Walk", "Waterfall and Lake Walk"]


def test_a_trailhead_that_also_has_a_picnic_area_is_kept():
    places = [{"title": "Sprague Lake", "amenities": ["Trailhead", "Picnic Table"], "tags": ["picnic area", "hiking"]},
              {"title": "Bowen Lake Trailhead", "amenities": ["Picnic Table"], "tags": ["hiking", "picnic area"]},
              {"title": "Lake Picnic Area", "amenities": ["Picnic Table"], "tags": ["picnic area"]}]
    structured, text = _ttd([], places, "lakes")
    assert [i["title"] for i in structured["items"]] == ["Sprague Lake", "Bowen Lake Trailhead"]
    assert "Left out 1 NPS place that is a shuttle stop, picnic area, parking area, EV charger or FAQ page." in text


def test_parking_areas_and_ev_chargers_are_left_out_unless_asked_for():
    places = [{"title": "Lower Yosemite Fall Trailhead", "amenities": ["Trailhead", "Parking - Auto"]},
              {"title": "Yosemite Falls Parking", "amenities": ["Parking - Auto"]},
              {"title": "Yosemite Falls Parking EV Charging Station", "amenities": ["Electric Car Charging Station"],
               "tags": ["ev charging"]},
              {"title": "Lower Falls River Lot", "amenities": ["Parking - Auto"], "tags": ["parking lot"]},
              {"title": "Bridalveil Fall Viewing Area", "amenities": ["Parking - Auto"]}]
    structured, text = _ttd([], places, "waterfalls")
    # NPS's "Parking - Auto" amenity alone does not make a place a parking lot.
    assert [i["title"] for i in structured["items"]] == ["Lower Yosemite Fall Trailhead", "Bridalveil Fall Viewing Area"]
    assert "Left out 3 NPS places that are shuttle stop, picnic area, parking area, EV charger or FAQ page." in text
    structured, _ = _ttd([], places, "parking near the falls")
    assert "Yosemite Falls Parking" in [i["title"] for i in structured["items"]]
    structured, _ = _ttd([], places, "ev charging")
    assert "Yosemite Falls Parking EV Charging Station" in [i["title"] for i in structured["items"]]

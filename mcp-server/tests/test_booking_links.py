"""plan_trip lists the links Trailie's accepted plan already carries as structured booking links."""
from server.formatters import extract_booking_links, format_plan_trip
from server.plan_trip_service import slim_plan_trip_structured

FLIGHTS = "https://www.google.com/travel/flights?q=Flights%20to%20BZN%20from%20Chicago&hl=en&curr=USD"
HOTELS = "https://www.booking.com/searchresults.html?ss=West%20Yellowstone%2C%20Montana%2C%20United%20States&no_rooms=1&lang=en-us"
CARS = "https://www.kayak.com/cars/BZN/2027-07-12/2027-07-17"
PERMIT = "https://www.recreation.gov/permits/234652"
CAMP = "https://www.recreation.gov/camping/campgrounds/232447"


def plan(markdown):
    return {"parkName": "Yellowstone National Park", "parkCode": "yell", "days": [{"dayNumber": 1, "stops": []}],
            "narrativeSections": [{"placement": "after_plan", "heading": "Things to Know", "markdown": markdown}]}


def test_extracts_each_booking_link_once_with_its_kind():
    md = (f"Fly into Bozeman: [flights]({FLIGHTS}). [Stays in West Yellowstone]({HOTELS}). [Rental cars]({CARS}). "
          f"[Half Dome Permits]({PERMIT}) and [Upper Pines]({CAMP}). [Flights again]({FLIGHTS}). [Other](https://example.com/x)")
    links = extract_booking_links(plan(md))
    assert [(l["kind"], l["url"]) for l in links] == [
        ("flights", FLIGHTS), ("lodging_search", HOTELS), ("rental_car_search", CARS), ("permit", PERMIT), ("campground", CAMP)]


def test_plan_trip_result_carries_booking_links_in_structured_and_text():
    md = f"Fly into Bozeman: [flights]({FLIGHTS})."
    structured, text = format_plan_trip({"data": {"content": "Here is your Yellowstone plan.", "canonicalPlan": plan(md)}},
                                        user_message="plan yellowstone", park_code_hint="yell")
    assert structured["bookingLinks"] == [{"label": "flights", "url": FLIGHTS, "kind": "flights"}]
    assert slim_plan_trip_structured(structured)["bookingLinks"] == structured["bookingLinks"]
    assert f"[flights]({FLIGHTS})" in text
    assert "no prices or availability" in text


def test_no_links_means_an_empty_list_and_no_section():
    structured, text = format_plan_trip({"data": {"content": "Plan.", "canonicalPlan": plan("Bring water.")}},
                                        user_message="plan", park_code_hint="yell")
    assert structured["bookingLinks"] == []
    assert "Booking and reservation links" not in text

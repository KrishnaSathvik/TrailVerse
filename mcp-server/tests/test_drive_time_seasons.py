"""Undated trips: drive times measured on today's roads must not mislead.

The server marks each measured edge with routeTiming. MCP only renders it:
a seasonal-road leg shows no time, and the trip says once what drive times describe.
"""
from server.formatters import drive_time_notes, format_plan_trip, render_trip_summary

STOPS = [
    {"id": "s0", "name": "West Thumb Geyser Basin"},
    {"id": "s1", "name": "Old Faithful"},
    {"id": "s2", "name": "Grand Prismatic Spring"},
]
SEASONAL = {"sourceStopId": "s0", "targetStopId": "s1", "relationship": "transfer", "status": "unverified",
            "travelMode": None, "durationSeconds": None, "distanceMeters": None, "source": None,
            "routeTiming": {"basis": "current_roads", "seasonalRoadAccess": True}}


def measured(timing):
    edge = {"sourceStopId": "s1", "targetStopId": "s2", "relationship": "transfer", "status": "verified",
            "travelMode": "driving", "durationSeconds": 900, "distanceMeters": 13000,
            "source": {"evidenceId": "route", "provider": "google_maps", "url": None}}
    if timing:
        edge["routeTiming"] = timing
    return edge


def plan(edges):
    return {"parkName": "Yellowstone National Park", "days": [
        {"dayNumber": 1, "label": "Geysers", "stops": STOPS, "travelEdges": edges}]}


def test_undated_plan_names_the_seasonal_leg_and_the_measurement_basis():
    text = render_trip_summary(plan([SEASONAL, measured({"basis": "current_roads"})]))
    assert "Between West Thumb Geyser Basin and Old Faithful: drive time depends on seasonal road openings" in text
    assert "measured on today's roads because this trip has no dates" in text
    assert "154" not in text and "9272" not in text


def test_month_plan_says_the_estimate_is_for_that_month():
    assert drive_time_notes(plan([measured({"basis": "travel_month", "month": "July 2027"})])) == [
        "Drive times are estimated for July 2027, not exact dates."]


def test_dated_plan_is_unchanged():
    assert drive_time_notes(plan([measured(None)])) == []
    text = render_trip_summary(plan([measured(None)]))
    assert "drive time" not in text.lower() and "Drive times" not in text


def test_plan_trip_text_carries_the_notes():
    resp = {"content": "Two days in geyser country.", "canonicalPlan": plan([SEASONAL, measured({"basis": "current_roads"})]),
            "mutationStatus": "accepted"}
    structured, text = format_plan_trip(resp, user_message="Plan Yellowstone")
    assert "depends on seasonal road openings" in text
    assert structured["canonicalPlan"]["days"][0]["travelEdges"][0]["durationSeconds"] is None


def test_summer_dated_seasonal_leg_says_it_depends_on_openings_for_the_dates():
    dated = {**SEASONAL, "routeTiming": {"basis": "travel_dates", "seasonalRoadAccess": True}}
    text = render_trip_summary(plan([dated, measured(None)]))
    assert "Between West Thumb Geyser Basin and Old Faithful: drive time depends on seasonal road openings for your dates" in text
    assert "once dates are set" not in text
    assert "9272" not in text


def test_winter_dated_detour_keeps_its_time_and_says_why():
    edge = {**measured({"basis": "travel_dates", "seasonalClosureApplies": True}),
            "sourceStopId": "s0", "targetStopId": "s1", "durationSeconds": 9272}
    notes = drive_time_notes(plan([edge]))
    assert len(notes) == 1
    assert notes[0].startswith("Drive time from West Thumb Geyser Basin to Old Faithful takes the long way around seasonal road closures")

"""The plan_trip text names what Trailie did not provide, so hosts can't present guesses as Trailie's."""
from server.formatters import format_plan_trip, plan_not_provided


def _plan(start_time="", extra=None):
    stop = {"id": "s1", "name": "Emerald Lake Trail", "timeWindow": "Morning", "startTime": start_time}
    plan = {"type": "itinerary", "parkName": "Rocky Mountain National Park", "parkCode": "romo",
            "days": [{"id": "day-1", "dayNumber": 1, "label": "Lakes", "stops": [stop]}]}
    plan.update(extra or {})
    return plan


def test_daypart_plan_without_costs_lists_both():
    assert plan_not_provided(_plan()) == ["clock_times", "prices_and_costs"]


def test_exact_times_and_cost_fields_are_not_listed():
    assert plan_not_provided(_plan("07:30", {"estimatedCostUsd": 40})) == []


def test_no_itinerary_lists_nothing():
    assert plan_not_provided(None) == []
    assert plan_not_provided({"days": []}) == []


def test_plan_trip_text_and_structured_carry_the_section():
    structured, text = format_plan_trip({"data": {"content": "Here is your trip.", "canonicalPlan": _plan()}}, user_message="x")
    assert structured["notProvided"] == ["clock_times", "prices_and_costs"]
    assert "### Not in this plan" in text
    assert "Trailie did not calculate any prices" in text
    assert "budget" not in text.lower()
    assert "own estimate" in text


def test_clock_on_a_day_structure_block_counts():
    plan = _plan()
    plan["days"][0]["dayStructure"] = {"blocks": [{"kind": "transfer", "label": "Ferry", "startTime": "08:00", "timingReason": "ferry departure"}]}
    assert "clock_times" not in plan_not_provided(plan)

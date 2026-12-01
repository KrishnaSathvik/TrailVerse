"""Pytest suite for TrailVerse MCP plan_trip and validation."""
from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from pydantic import ValidationError

from server.plan_trip_service import (
    build_plan_trip_form_data,
    build_plan_trip_message,
    slim_plan_trip_structured,
    transform_itinerary_days,
    validate_plan_trip_business_rules,
)
from server.search_ranking import rerank_search_results
from server.types import PlanTripInput
from server.validation import validation_error_from_pydantic


def test_valid_shenandoah_payload_message():
    payload = PlanTripInput(
        park_code="shen",
        number_of_days=3,
        adults=2,
        children=0,
        travel_month="October",
        difficulty=["easy", "moderate"],
        max_hike_miles=3,
        interests=["photography", "wildlife", "scenic-drives"],
        sunrise=True,
        sunset=True,
        relaxed_afternoon=True,
        lodging_area="Luray, Virginia",
    )
    msg = build_plan_trip_message(payload)
    assert "3-day" in msg
    assert "shen" in msg.lower() or "Shenandoah" in msg
    assert "3.0 miles" in msg or "3 miles" in msg
    assert "sunrise" in msg.lower()


def test_missing_number_of_days_error():
    payload = PlanTripInput(park_code="shen", adults=2)
    err = validate_plan_trip_business_rules(payload)
    assert err is not None
    assert err["code"] == "MISSING_NUMBER_OF_DAYS"
    assert err["field"] == "number_of_days"


def test_missing_travel_date_error():
    payload = PlanTripInput(park_code="shen", number_of_days=3, adults=2)
    err = validate_plan_trip_business_rules(payload)
    assert err is not None
    assert err["code"] == "MISSING_TRAVEL_DATE"
    assert err["field"] == "start_date"


def test_invalid_start_date_error():
    with pytest.raises(ValidationError):
        PlanTripInput(park_code="acad", number_of_days=3, start_date="October")


def test_invalid_date_validation_error_message():
    try:
        PlanTripInput(park_code="acad", number_of_days=3, start_date="2026-13-40")
    except ValidationError as exc:
        err = validation_error_from_pydantic(exc)
        assert err["code"] == "INVALID_START_DATE"
        assert err["field"] == "start_date"
    else:
        raise AssertionError("expected ValidationError")


def test_revision_requires_session_id():
    payload = PlanTripInput(revision_request="Make Day 2 a relaxed afternoon")
    err = validate_plan_trip_business_rules(payload)
    assert err is not None
    assert err["code"] == "MISSING_SESSION_ID"


def test_difficulty_synonyms_normalized():
    payload = PlanTripInput(
        park_code="shen",
        number_of_days=2,
        difficulty=["beginner", "intermediate"],
    )
    assert payload.difficulty == ["easy", "moderate"]


def test_legacy_days_alias():
    payload = PlanTripInput(park_code="shen", days=3, group_size=2, fitness_level="easy")
    assert payload.number_of_days == 3
    assert payload.adults == 2
    assert payload.difficulty == ["easy"]


def test_form_data_maps_max_hike_miles():
    payload = PlanTripInput(park_code="shen", number_of_days=3, max_hike_miles=3)
    form = build_plan_trip_form_data(payload)
    assert form["maxHikeMiles"] == 3
    assert form["days"] == 3


def test_transform_itinerary_blocks():
    itinerary = {
        "days": [
            {
                "dayNumber": 1,
                "label": "Day 1",
                "stops": [
                    {"name": "Sunrise Point", "type": "landmark", "startTime": "6:30 AM", "duration": 60},
                    {"name": "Afternoon Drive", "type": "custom", "startTime": "2:00 PM", "duration": 90},
                    {"name": "Dinner", "type": "restaurant", "startTime": "7:00 PM", "duration": 60},
                ],
            }
        ]
    }
    days = transform_itinerary_days(itinerary)
    assert days == itinerary["days"]
    assert days is not itinerary["days"]
    assert "morning" not in days[0]
    assert "buffer_minutes" not in days[0]



def test_slim_plan_trip_structured_includes_session_and_planner_mode():
    slim = slim_plan_trip_structured({
        "kind": "itinerary",
        "status": "success",
        "sessionId": "mcp-test-session",
        "plannerMode": "deterministic",
        "days": [{"day": 1}],
        "hasItinerary": True,
        "park": {"code": "shen", "name": "Shenandoah National Park"},
        "parkImages": [{"url": "https://example.com/x.jpg"}],
    })
    assert slim["session_id"] == "mcp-test-session"
    assert slim["sessionId"] == "mcp-test-session"
    assert slim["planner_mode"] == "deterministic"
    assert slim["days"] == [{"day": 1}]
    assert "parkImages" not in slim


def test_plan_trip_schema_advertises_field_descriptions():
    from server.main import mcp

    async def _list_tools():
        return await mcp.list_tools()

    tools = asyncio.run(_list_tools())
    plan = next(tool for tool in tools if tool.name == "plan_trip")
    schema = plan.inputSchema
    start_date = schema["properties"]["start_date"]
    difficulty = schema["properties"]["difficulty"]
    session_id = schema["properties"]["session_id"]

    assert "YYYY-MM-DD" in start_date["description"]
    assert "easy, moderate, challenging" in difficulty["description"]
    assert "previous successful plan_trip" in session_id["description"]


def test_search_rerank_prefers_exact_acadia():
    resp = {
        "data": {
            "parks": [
                {"parkCode": "foo", "fullName": "Saint Croix Acadian Site"},
                {"parkCode": "acad", "fullName": "Acadia National Park"},
            ]
        }
    }
    ranked = rerank_search_results(resp, "Acadia")
    parks = ranked["data"]["parks"]
    assert parks[0]["parkCode"] == "acad"


@pytest.mark.asyncio
async def test_plan_trip_timeout_returns_controlled_error():
    from server.main import plan_trip
    from server.client import TrailVerseAPIError

    with patch("server.main.TrailVerseClient") as client_cls:
        client = MagicMock()
        client.__aenter__ = AsyncMock(return_value=client)
        client.__aexit__ = AsyncMock(return_value=None)
        client.plan_trip_anonymous = AsyncMock(
            side_effect=TrailVerseAPIError("Request timed out after 30 seconds")
        )
        client_cls.return_value = client

        result = await plan_trip(
            park_code="shen",
            number_of_days=3,
            adults=2,
            travel_month="October",
            difficulty=["easy", "moderate"],
            max_hike_miles=3,
        )

    assert result.isError is True
    structured = result.structuredContent or {}
    assert structured.get("status") == "error"
    assert structured["error"]["code"] == "UPSTREAM_TIMEOUT"


@pytest.mark.asyncio
async def test_plan_trip_success_returns_machine_readable_structured():
    from server.main import plan_trip

    mock_resp = {
        "data": {
            "content": "# Shenandoah plan\n\nDay 1 overview.",
            "itinerary": {"days": [{"dayNumber": 1, "stops": []}], "parkCode": "shen"},
            "plannerMode": "deterministic",
        }
    }

    with patch("server.main.ENABLE_WIDGETS", False), patch("server.main.TrailVerseClient") as client_cls:
        client = MagicMock()
        client.__aenter__ = AsyncMock(return_value=client)
        client.__aexit__ = AsyncMock(return_value=None)
        client.plan_trip_anonymous = AsyncMock(return_value=mock_resp)
        client.get_park_details = AsyncMock(return_value={"data": {"park": {"fullName": "Shenandoah National Park"}}})
        client_cls.return_value = client

        result = await plan_trip(
            park_code="shen",
            start_date="2026-10-15",
            number_of_days=3,
            adults=2,
        )

    assert result.isError is False
    structured = result.structuredContent or {}
    assert structured.get("session_id")
    assert structured.get("sessionId") == structured.get("session_id")
    assert structured.get("planner_mode") == "deterministic"
    assert structured.get("status") == "success"


@pytest.mark.asyncio
async def test_plan_trip_missing_park_validation():
    from server.main import plan_trip

    result = await plan_trip(number_of_days=3, adults=2)
    assert result.isError is True
    structured = result.structuredContent or {}
    assert structured["error"]["code"] == "MISSING_PARK"


# ---------- request text fidelity (unknown stays unknown, well-formed) ----------


def test_unknown_party_size_is_not_invented():
    payload = PlanTripInput(park_code="olym", number_of_days=5, travel_month="September")
    msg = build_plan_trip_message(payload, park_label="Olympic National Park")
    assert msg == "Plan a 5-day itinerary for Olympic National Park in September."
    assert "adult" not in msg and "child" not in msg
    form = build_plan_trip_form_data(payload)
    for key in ("adults", "groupSize", "children", "hasKids"):
        assert key not in form


def test_stated_party_is_kept_and_sentence_is_well_formed():
    payload = PlanTripInput(
        park_code="yell", number_of_days=4, travel_month="July", adults=2, children=2,
        difficulty=["easy", "moderate"], max_hike_miles=3, interests=["wildlife"], sunrise=True,
    )
    msg = build_plan_trip_message(payload, park_label="Yellowstone National Park")
    assert msg == (
        "Plan a 4-day itinerary for Yellowstone National Park in July for 2 adults and 2 children. "
        "Preferences: easy or moderate hikes; hikes at or under 3 miles; interested in wildlife; sunrise photography."
    )
    assert ". in " not in msg and ". for " not in msg and ".." not in msg
    form = build_plan_trip_form_data(payload)
    assert form["adults"] == 2 and form["children"] == 2 and form["groupSize"] == 4 and form["hasKids"] is True


def test_traveler_words_are_forwarded_verbatim_as_their_own_paragraph():
    words = "We're going over Thanksgiving and have a dinner reservation in Port Angeles."
    payload = PlanTripInput(park_code="olym", number_of_days=5, travel_month="November", message=words)
    msg = build_plan_trip_message(payload, park_label="Olympic National Park")
    assert msg.endswith("\n\n" + words)
    assert msg.startswith("Plan a 5-day itinerary for Olympic National Park in November.")


def test_missing_length_is_not_defaulted_to_one_day():
    payload = PlanTripInput(park_code="zion")
    assert build_plan_trip_message(payload, park_label="Zion National Park") == "Plan an itinerary for Zion National Park."


def test_explicit_no_kids_and_legacy_group_size():
    explicit = PlanTripInput(park_code="zion", number_of_days=2, adults=1, children=0)
    assert build_plan_trip_message(explicit, park_label="Zion National Park") == (
        "Plan a 2-day itinerary for Zion National Park for 1 adult."
    )
    assert build_plan_trip_form_data(explicit)["hasKids"] is False
    legacy = PlanTripInput(park_code="zion", number_of_days=2, group_size=3, has_kids=True)
    assert legacy.adults == 3 and legacy.children == 1

"""plan_trip sessions survive a restart, and undated trips reach the shared planner."""
from __future__ import annotations

import json
import logging
import re
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest

from server import main
from server.client import TrailVerseAPIError, TrailVerseClient
from server.conversations import (
    conversation_store,
    guest_session_id_for,
    is_restorable_session_id,
)
from server.park_resolution import ParkResolution
from server.plan_trip_service import (
    DEFAULT_UNVERIFIED,
    UNDATED_NOTE,
    UNDATED_UNVERIFIED,
    build_plan_trip_form_data,
    build_plan_trip_message,
)
from server.types import PlanTripInput

GUEST_V2 = re.compile(
    r"^guest_v2_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"
)
PLAN = {"days": [{"dayNumber": 1, "label": "Canyon day", "stops": []}], "parkCode": "zion"}


def _backend(*, session_status=None):
    """Mock backend that echoes the guest id it was given, like the real planner."""
    client = MagicMock()
    client.__aenter__ = AsyncMock(return_value=client)
    client.__aexit__ = AsyncMock(return_value=None)

    async def plan(**kwargs):
        # Snapshot: the caller appends the assistant reply to the same list afterwards.
        client.sent_messages = [dict(m) for m in kwargs.get("messages") or []]
        return {"success": True, "data": {
            "content": "Here is your trip.",
            "canonicalPlan": PLAN,
            "anonymousId": kwargs["anonymous_id"],
        }}

    client.plan_trip_anonymous = AsyncMock(side_effect=plan)
    if isinstance(session_status, Exception):
        client.get_guest_session = AsyncMock(side_effect=session_status)
    else:
        client.get_guest_session = AsyncMock(return_value=session_status)
    return client


async def _call(client, **kwargs):
    with patch("server.main.TrailVerseClient", return_value=client), \
         patch("server.main._check_rate_limit", AsyncMock(return_value=None)), \
         patch("server.main._resolve_park", AsyncMock(return_value=ParkResolution(
             input="zion", status="code", code="zion", name="Zion National Park"))), \
         patch("server.main._park_display_name", AsyncMock(return_value="Zion National Park")), \
         patch("server.main.ENABLE_WIDGETS", False), \
         patch("server.observability.emit"):
        return await main.plan_trip(**kwargs)


def _simulate_restart():
    conversation_store._store.clear()


# ---------- Session id → backend guest id ----------

def test_new_session_sends_a_valid_guest_id_derived_from_the_session_id():
    conv = conversation_store.create()
    assert is_restorable_session_id(conv.session_id)
    assert GUEST_V2.match(conv.anonymous_id)
    assert conv.anonymous_id == guest_session_id_for(conv.session_id)
    assert conv.session_id not in conv.anonymous_id


def test_guest_id_is_deterministic_per_session_and_keyed(monkeypatch):
    monkeypatch.setenv("MCP_BYPASS_KEY", "key-one")
    a = guest_session_id_for("mcp-" + "a" * 32)
    assert a == guest_session_id_for("mcp-" + "a" * 32)
    assert a != guest_session_id_for("mcp-" + "b" * 32)
    monkeypatch.setenv("MCP_BYPASS_KEY", "key-two")
    assert a != guest_session_id_for("mcp-" + "a" * 32)


def test_only_minted_session_ids_are_restorable():
    assert not is_restorable_session_id("guest_v2_00000000-0000-4000-8000-000000000000")
    assert not is_restorable_session_id("mcp-short")
    assert not is_restorable_session_id("mcp-" + "a" * 32 + "/../x")
    assert not is_restorable_session_id(None)


# ---------- Revision after restart ----------

async def test_revision_after_restart_restores_conversation_from_backend():
    client = _backend()
    first = await _call(client, park_code="zion", number_of_days=1, start_date="2027-05-01")
    assert not first.isError
    sid = first.structuredContent["session_id"]
    guest_id = client.plan_trip_anonymous.call_args.kwargs["anonymous_id"]
    assert guest_id == guest_session_id_for(sid)

    _simulate_restart()
    client.get_guest_session = AsyncMock(return_value={
        "authoritativeMessages": [
            {"role": "user", "content": "Plan a 1-day itinerary for Zion National Park starting 2027-05-01."},
            {"role": "assistant", "content": "Here is your trip.", "canonicalPlan": PLAN},
            {"role": "system", "content": "internal"},
        ],
    })
    second = await _call(client, session_id=sid, revision_request="Make day 1 lighter")

    assert not second.isError
    assert second.structuredContent["session_id"] == sid
    client.get_guest_session.assert_awaited_once_with(guest_id)
    sent = client.plan_trip_anonymous.call_args.kwargs
    assert sent["anonymous_id"] == guest_id
    assert [m["role"] for m in client.sent_messages] == ["user", "assistant", "user"]
    assert client.sent_messages[-1]["content"] == "Make day 1 lighter"

    # Re-cached: the next revision needs no backend read.
    client.get_guest_session.reset_mock()
    third = await _call(client, session_id=sid, revision_request="Add a sunset")
    assert not third.isError
    client.get_guest_session.assert_not_awaited()


async def test_unknown_session_id_still_expires():
    client = _backend(session_status=None)  # backend 404
    sid = "mcp-" + "z" * 32
    result = await _call(client, session_id=sid, revision_request="Shorten day two")
    assert result.isError
    assert result.structuredContent["error"]["code"] == "SESSION_EXPIRED"
    client.get_guest_session.assert_awaited_once_with(guest_session_id_for(sid))
    client.plan_trip_anonymous.assert_not_awaited()


async def test_foreign_or_malformed_session_id_never_reaches_backend():
    client = _backend(session_status={"authoritativeMessages": [{"role": "user", "content": "x"}]})
    for sid in ("guest_v2_00000000-0000-4000-8000-000000000000", "mcp-legacy"):
        result = await _call(client, session_id=sid, revision_request="Shorten day two")
        assert result.structuredContent["error"]["code"] == "SESSION_EXPIRED"
    client.get_guest_session.assert_not_awaited()
    client.plan_trip_anonymous.assert_not_awaited()


async def test_backend_session_without_history_expires_and_is_not_cached():
    client = _backend(session_status={"authoritativeMessages": []})
    sid = "mcp-" + "e" * 32
    result = await _call(client, session_id=sid, revision_request="Shorten day two")
    assert result.structuredContent["error"]["code"] == "SESSION_EXPIRED"
    assert conversation_store.get(sid) is None


async def test_backend_unreachable_during_restore_is_not_reported_as_expired():
    client = _backend(session_status=TrailVerseAPIError(
        "TrailVerse is temporarily unreachable.", code="BACKEND_UNAVAILABLE", retryable=True))
    result = await _call(client, session_id="mcp-" + "u" * 32, revision_request="Shorten day two")
    assert result.isError
    assert result.structuredContent["error"]["code"] != "SESSION_EXPIRED"
    client.plan_trip_anonymous.assert_not_awaited()


async def test_restore_falls_back_to_projected_messages_without_failed_turns():
    client = _backend(session_status={"messages": [
        {"role": "user", "content": "Plan Zion"},
        {"role": "assistant", "content": "Here is your trip."},
        {"role": "user", "content": "retry me", "lifecycleStatus": "failed"},
        {"role": "assistant", "content": "I couldn't finish that one.", "lifecycleStatus": "failed"},
    ]})
    sid = "mcp-" + "p" * 32
    result = await _call(client, session_id=sid, revision_request="Add a sunset")
    assert not result.isError
    assert [m["content"] for m in client.sent_messages] == ["Plan Zion", "Here is your trip.", "Add a sunset"]


# ---------- Client read-back ----------

def _client_with(handler) -> TrailVerseClient:
    client = TrailVerseClient(base_url="http://backend.test")
    client._client = httpx.AsyncClient(base_url=client.base_url, transport=httpx.MockTransport(handler))
    return client


async def test_client_reads_guest_session_and_maps_404_to_none(caplog):
    guest_id = guest_session_id_for("mcp-" + "c" * 32)
    seen = []

    def handler(request):
        seen.append(request)
        if request.url.path.endswith(guest_id):
            return httpx.Response(200, json={"authoritativeMessages": []})
        return httpx.Response(404, json={"error": "Session not found"})

    client = _client_with(handler)
    with caplog.at_level(logging.DEBUG):
        assert await client.get_guest_session(guest_id) == {"authoritativeMessages": []}
        other = guest_session_id_for("mcp-" + "d" * 32)
        assert await client.get_guest_session(other) is None
        assert await client.get_guest_session("../../api/admin") is None
    await client._client.aclose()
    assert [r.url.path for r in seen] == [
        f"/api/ai/session-status/{guest_id}", f"/api/ai/session-status/{other}"]
    assert guest_id not in caplog.text and other not in caplog.text


async def test_client_does_not_log_guest_id_on_backend_error(caplog):
    guest_id = guest_session_id_for("mcp-" + "f" * 32)
    client = _client_with(lambda request: httpx.Response(500, json={"error": "boom"}))
    with caplog.at_level(logging.DEBUG), pytest.raises(TrailVerseAPIError):
        await client.get_guest_session(guest_id)
    await client._client.aclose()
    assert guest_id not in caplog.text


# ---------- Undated trips ----------

def test_undated_request_carries_no_date_anywhere():
    payload = PlanTripInput(park_code="zion", number_of_days=3)
    form = build_plan_trip_form_data(payload)
    assert "startDate" not in form and "travelMonth" not in form
    message = build_plan_trip_message(payload, park_label="Zion National Park")
    assert message == "Plan a 3-day itinerary for Zion National Park."


async def test_undated_plan_reaches_the_shared_planner_and_is_labelled():
    client = _backend()
    result = await _call(client, park_code="zion", number_of_days=3)

    assert not result.isError
    client.plan_trip_anonymous.assert_awaited_once()
    sent = client.plan_trip_anonymous.call_args.kwargs
    assert sent["message"] == "Plan a 3-day itinerary for Zion National Park."
    assert "startDate" not in (sent["form_data"] or {})
    assert "travelMonth" not in (sent["form_data"] or {})
    structured = result.structuredContent
    assert structured["planningMode"] == "undated"
    assert UNDATED_UNVERIFIED in structured["unverified"]
    assert structured["canonicalPlan"] == PLAN
    assert UNDATED_NOTE in result.content[0].text


async def test_dated_plan_output_is_unchanged():
    for dates in ({"start_date": "2027-05-01"}, {"travel_month": "October"}):
        client = _backend()
        result = await _call(client, park_code="zion", number_of_days=3, **dates)
        assert not result.isError
        structured = result.structuredContent
        assert "planningMode" not in structured
        assert structured["unverified"] == DEFAULT_UNVERIFIED
        assert UNDATED_NOTE not in result.content[0].text
        form = client.plan_trip_anonymous.call_args.kwargs["form_data"]
        assert form.get("startDate") == dates.get("start_date")
        assert form.get("travelMonth") == dates.get("travel_month")


async def test_revision_of_a_dated_trip_is_not_labelled_undated():
    client = _backend()
    first = await _call(client, park_code="zion", number_of_days=1, start_date="2027-05-01")
    second = await _call(client, session_id=first.structuredContent["session_id"],
                         revision_request="Add a sunset")
    assert not second.isError
    assert "planningMode" not in second.structuredContent
    assert UNDATED_NOTE not in second.content[0].text
    assert json.dumps(second.structuredContent).count("undated") == 0


def test_guest_id_matches_the_backend_contract_fixture(monkeypatch):
    # server/src/routes/__tests__/mcpGuestSessionReadBack.test.js uses this exact id.
    monkeypatch.delenv("MCP_BYPASS_KEY", raising=False)
    assert guest_session_id_for("mcp-" + "A" * 32) == "guest_v2_728651c5-38e6-44bc-a1ea-bc962a233609"

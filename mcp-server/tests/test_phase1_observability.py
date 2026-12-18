"""Phase 1: honest MCP telemetry, sanitized backend errors, version info."""
from __future__ import annotations

import asyncio
import json
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from mcp.types import CallToolResult, TextContent

from server import observability as obs
from server.client import (
    CORRELATION_HEADER,
    REQUEST_BUDGET_HEADER,
    TrailVerseAPIError,
    TrailVerseClient,
    error_from_response,
    safe_backend_message,
)
from server.validation import upstream_error_result, validation_error, validation_error_result

SECRET = "do-not-leak-0123456789abcdef"


def _err(code: str | None) -> CallToolResult:
    error = {"code": code, "message": "m"} if code else {"message": "m"}
    return CallToolResult(content=[TextContent(type="text", text="x")],
                          structuredContent={"kind": "error", "error": error}, isError=True)


def _ok() -> CallToolResult:
    return CallToolResult(content=[TextContent(type="text", text="ok")])


# ---------- Outcome classification ----------

@pytest.mark.parametrize("code,expected", [
    ("MISSING_TRAVEL_DATE", obs.CLARIFICATION_REQUIRED),
    ("AMBIGUOUS_PARK", obs.CLARIFICATION_REQUIRED),
    ("PROXIMITY_SEARCH_UNSUPPORTED", obs.UNSUPPORTED_REQUEST),
    ("NOT_AN_NPS_SITE", obs.UNSUPPORTED_REQUEST),
    ("INVALID_STATE", obs.VALIDATION_FAILURE),
    ("UNKNOWN_PARK_CODE", obs.VALIDATION_FAILURE),
    ("CONFLICTING_DATES", obs.VALIDATION_FAILURE),
    ("UPSTREAM_TIMEOUT", obs.TIMEOUT),
    ("RATE_LIMITED", obs.RATE_LIMITED),
    ("MCP_RATE_LIMITED", obs.RATE_LIMITED),
    ("PLANNER_CAPACITY", obs.RATE_LIMITED),
    ("PLANNER_COULD_NOT_COMPLETE", obs.MODEL_FAILURE),
    ("BACKEND_UNAVAILABLE", obs.UPSTREAM_FAILURE),
    ("UPSTREAM_INVALID_RESPONSE", obs.UPSTREAM_FAILURE),
    ("SOMETHING_NEW", obs.INTERNAL_ERROR),
])
def test_is_error_results_are_never_success(code, expected):
    outcome, recorded = obs.classify_result(_err(code))
    assert outcome == expected
    assert recorded == code


def test_error_without_code_is_internal_not_success():
    assert obs.classify_result(_err(None)) == (obs.INTERNAL_ERROR, "UNCLASSIFIED_ERROR")


def test_success_exception_cancellation_and_hint():
    assert obs.classify_result(_ok()) == (obs.SUCCESS, None)
    assert obs.classify_result(_ok(), hint=obs.NO_RESULTS) == (obs.NO_RESULTS, None)
    assert obs.classify_result(None, RuntimeError("x"))[0] == obs.INTERNAL_ERROR
    assert obs.classify_result(None, asyncio.CancelledError())[0] == obs.CANCELLATION
    # A hint never turns an error into a success.
    assert obs.classify_result(_err("INVALID_STATE"), hint=obs.NO_RESULTS)[0] == obs.VALIDATION_FAILURE


# ---------- Decorator ----------

@pytest.mark.asyncio
async def test_decorator_records_error_result_and_keeps_is_error():
    records = []

    @obs.observed_tool("demo", lambda ctx: "chatgpt")
    async def tool(ctx=None):
        return _err("PROXIMITY_SEARCH_UNSUPPORTED")

    with patch("server.observability.emit", side_effect=lambda r: records.append(r)):
        result = await tool()
    assert result.isError is True  # protocol semantics unchanged
    rec = records[0]
    assert rec["outcome"] == obs.UNSUPPORTED_REQUEST and rec["is_error"] is True
    assert rec["tool"] == "demo" and rec["client"] == "chatgpt"
    assert rec["correlation_id"].startswith("mcp-")
    assert set(rec) == {"event", "at", "correlation_id", "service", "version", "tool", "client",
                        "client_agent", "outcome", "is_error", "error_code", "duration_ms", "cancelled"}


@pytest.mark.asyncio
async def test_decorator_records_cancellation_and_reraises():
    records = []

    @obs.observed_tool("demo", lambda ctx: "unknown")
    async def tool(ctx=None):
        raise asyncio.CancelledError()

    with patch("server.observability.emit", side_effect=lambda r: records.append(r)):
        with pytest.raises(asyncio.CancelledError):
            await tool()
    assert records[0]["outcome"] == obs.CANCELLATION and records[0]["cancelled"] is True


@pytest.mark.asyncio
async def test_telemetry_failure_never_fails_the_tool():
    @obs.observed_tool("demo", lambda ctx: (_ for _ in ()).throw(RuntimeError("boom")))
    async def tool(ctx=None):
        return _ok()

    assert (await tool()).isError is not True


# ---------- Delivery ----------

@pytest.mark.asyncio
async def test_emit_without_token_only_logs(monkeypatch):
    monkeypatch.delenv("POSTHOG_PROJECT_TOKEN", raising=False)
    monkeypatch.delenv("NEXT_PUBLIC_POSTHOG_KEY", raising=False)
    assert obs.emit({"event": "mcp_tool_completed", "client": "chatgpt"}) is None


def test_posthog_token_falls_back_to_public_project_key():
    assert obs._posthog_token({"NEXT_PUBLIC_POSTHOG_KEY": " phc_public "}) == "phc_public"
    assert obs._posthog_token({"POSTHOG_PROJECT_TOKEN": "phc_a", "NEXT_PUBLIC_POSTHOG_KEY": "phc_b"}) == "phc_a"
    assert obs._posthog_token({"POSTHOG_PROJECT_TOKEN": " "}) is None


def test_posthog_host_only_uses_absolute_https_hosts():
    assert obs._posthog_host({}) == "https://us.i.posthog.com"
    assert obs._posthog_host({"NEXT_PUBLIC_POSTHOG_HOST": "/ingest"}) == "https://us.i.posthog.com"
    assert obs._posthog_host({"NEXT_PUBLIC_POSTHOG_HOST": "https://eu.i.posthog.com/"}) == "https://eu.i.posthog.com"
    assert obs._posthog_host({"POSTHOG_HOST": "https://us.i.posthog.com", "NEXT_PUBLIC_POSTHOG_HOST": "https://x.example"}) == "https://us.i.posthog.com"


@pytest.mark.asyncio
async def test_emit_keeps_task_reference_and_sends_safe_payload(monkeypatch):
    monkeypatch.setenv("POSTHOG_PROJECT_TOKEN", "phc_test")
    sent = {}

    async def post(url, json):
        sent.update(url=url, body=json)
        return MagicMock(status_code=200)

    task = obs.emit({"event": "mcp_tool_completed", "at": "t", "client": "claude", "outcome": "success"}, post=post)
    assert task in obs._pending_tasks  # strong reference held while in flight
    assert await task is True
    await asyncio.sleep(0)
    assert task not in obs._pending_tasks
    assert sent["url"].endswith("/capture/")
    assert sent["body"]["event"] == "mcp_tool_completed"
    assert sent["body"]["distinct_id"] == "mcp-claude"
    assert sent["body"]["properties"]["$process_person_profile"] is False


@pytest.mark.asyncio
@pytest.mark.parametrize("behavior", ["rejected", "raises"])
async def test_failed_delivery_is_reported_but_harmless(monkeypatch, caplog, behavior):
    monkeypatch.setenv("POSTHOG_PROJECT_TOKEN", "phc_test")
    obs._last_warning = float("-inf")

    async def post(url, json):
        if behavior == "raises":
            raise httpx.ConnectError("down")
        return MagicMock(status_code=401)

    task = obs.emit({"event": "mcp_tool_completed", "client": "unknown"}, post=post)
    assert await task is False
    assert any("PostHog capture" in r.getMessage() for r in caplog.records if r.levelname == "WARNING")


# ---------- Tools end to end ----------

def _api(**methods):
    api = MagicMock()
    api.__aenter__ = AsyncMock(return_value=api)
    api.__aexit__ = AsyncMock(return_value=None)
    for name, value in methods.items():
        setattr(api, name, value)
    return api


@pytest.mark.asyncio
async def test_search_empty_is_no_results_not_failure():
    from server import main
    records = []
    api = _api(search_parks=AsyncMock(return_value={"success": True, "data": []}))
    with patch.object(main, "TrailVerseClient", return_value=api), \
            patch("server.observability.emit", side_effect=lambda r: records.append(r)):
        result = await main.search_parks(query="volcano lighthouse ferry")
    assert result.isError is not True
    assert records[-1]["outcome"] == obs.NO_RESULTS


@pytest.mark.asyncio
async def test_old_invalid_state_case_is_validation_failure():
    from server import main
    records = []
    with patch("server.observability.emit", side_effect=lambda r: records.append(r)):
        result = await main.search_parks(state="Narnia")
    assert result.isError is True
    assert records[-1]["outcome"] == obs.VALIDATION_FAILURE
    assert records[-1]["error_code"] == "INVALID_STATE"


@pytest.mark.asyncio
async def test_full_state_name_still_searches():
    from server import main
    api = _api(search_parks=AsyncMock(return_value={"success": True, "data": [
        {"parkCode": "yose", "fullName": "Yosemite National Park", "states": "CA", "designation": "National Park"},
    ]}))
    with patch.object(main, "TrailVerseClient", return_value=api), patch("server.observability.emit"):
        result = await main.search_parks(state="California")
    assert result.isError is not True
    assert api.search_parks.await_args.kwargs["state"] == "CA"


@pytest.mark.asyncio
async def test_plan_trip_budget_refusal_is_rate_limited_with_safe_message():
    from server import main
    records = []
    refusal = TrailVerseAPIError("Trailie has reached its planning capacity for today. Park search and details still work.",
                                 429, code="PLANNER_CAPACITY", retryable=True, retry_after=600)
    api = _api(plan_trip_anonymous=AsyncMock(side_effect=refusal))
    with patch.object(main, "TrailVerseClient", return_value=api), \
            patch("server.observability.emit", side_effect=lambda r: records.append(r)):
        result = await main.plan_trip(park_code="zion", number_of_days=2, start_date="2027-05-01")
    assert result.isError is True
    err = result.structuredContent["error"]
    assert err["code"] == "PLANNER_CAPACITY" and err["retryable"] is True and err["retryAfterSeconds"] == 600
    assert records[-1]["outcome"] == obs.RATE_LIMITED


@pytest.mark.asyncio
async def test_read_tool_backend_failure_is_upstream_and_sanitized():
    from server import main
    records = []
    api = _api(search_parks=AsyncMock(side_effect=TrailVerseAPIError(
        "TrailVerse is temporarily unavailable. Please try again shortly.", 502, code="BACKEND_UNAVAILABLE", retryable=True)))
    with patch.object(main, "TrailVerseClient", return_value=api), \
            patch("server.observability.emit", side_effect=lambda r: records.append(r)):
        result = await main.search_parks(query="arches")
    assert result.structuredContent["error"]["code"] == "BACKEND_UNAVAILABLE"
    assert records[-1]["outcome"] == obs.UPSTREAM_FAILURE


@pytest.mark.asyncio
async def test_mcp_rate_limit_has_stable_code():
    from server import main
    limiter = MagicMock()
    limiter.allow = AsyncMock(return_value=(False, 12.0))
    with patch.object(main, "read_tool_limiter", limiter):
        result = await main._check_rate_limit("read")
    err = result.structuredContent["error"]
    assert result.isError is True and err["code"] == "MCP_RATE_LIMITED" and err["retryAfterSeconds"] == 12


# ---------- Backend error parsing ----------

def _resp(status, body=None, *, text=None, headers=None):
    if text is not None:
        return httpx.Response(status, text=text, headers=headers)
    return httpx.Response(status, json=body, headers=headers)


@pytest.mark.parametrize("status,body,code,retryable,needs_input", [
    (400, {"success": False, "error": "x", "code": "invalid_message"}, "INVALID_REQUEST", False, True),
    (401, {"error": "nope"}, "BACKEND_AUTH_REJECTED", False, False),
    (403, {"error": "nope", "code": "guest_trip_access_denied"}, "BACKEND_AUTH_REJECTED", False, False),
    (404, {"error": "nope"}, "NOT_FOUND", False, False),
    (409, {"error": "x", "code": "turn_in_progress"}, "PLANNER_BUSY", True, False),
    (422, {"success": False, "error": "x", "code": "model_incomplete"}, "PLANNER_COULD_NOT_COMPLETE", True, False),
    (429, {"error": "guest_limit_reached", "code": "guest_limit_reached"}, "RATE_LIMITED", True, False),
    (429, {"error": "x", "code": "trailie_capacity_busy"}, "PLANNER_BUSY", True, False),
    (500, {"error": "x"}, "BACKEND_ERROR", True, False),
    (502, None, "BACKEND_UNAVAILABLE", True, False),
    (503, {"error": "x", "code": "persistence_failed"}, "BACKEND_UNAVAILABLE", True, False),
    (503, {"error": "x", "code": "trailie_budget_unavailable"}, "PLANNER_CAPACITY", True, False),
    (504, {"error": "x", "code": "request_deadline_exceeded"}, "UPSTREAM_TIMEOUT", True, False),
])
def test_status_mapping(status, body, code, retryable, needs_input):
    err = error_from_response(_resp(status, body) if body is not None else _resp(status, text="<html>Bad gateway</html>"))
    assert (err.code, err.retryable, err.needs_input, err.status) == (code, retryable, needs_input, status)
    assert "<" not in str(err) and "_" not in str(err)


def test_recognized_traveler_message_is_forwarded():
    msg = "I could not finish this answer. Your saved trip is unchanged."
    err = error_from_response(_resp(422, {"success": False, "error": msg, "code": "model_incomplete"}))
    assert str(err) == msg


def test_budget_refusal_message_and_retry_after():
    msg = "Trailie has reached its planning capacity for today. Park search and details still work."
    err = error_from_response(_resp(429, {"success": False, "error": msg, "code": "trailie_daily_budget_exhausted"},
                                    headers={"Retry-After": "120"}))
    assert (str(err), err.code, err.retry_after) == (msg, "PLANNER_CAPACITY", 120)


@pytest.mark.parametrize("message", [
    "Error: boom\n    at handle (/opt/render/project/src/server/src/routes/x.js:12:3)",
    "<html><body>Internal</body></html>",
    f"bad api_key {SECRET}",
    "MongoServerError: E11000 duplicate key",
    "Traceback (most recent call last)",
    "see https://example.com/debug",
    "x" * 401,
])
def test_unsafe_messages_are_replaced(message):
    err = error_from_response(_resp(422, {"success": False, "error": message, "code": "model_incomplete"}))
    assert str(err) != message
    assert SECRET not in str(err) and "/opt/" not in str(err)
    assert err.code == "PLANNER_COULD_NOT_COMPLETE"


def test_unrecognized_code_message_is_not_forwarded():
    assert safe_backend_message("Something odd happened inside.", "internal_whatever") is None
    assert safe_backend_message("model_incomplete", "model_incomplete") is None  # bare code


def test_malformed_and_non_json_error_bodies():
    assert error_from_response(_resp(500, text="not json")).code == "BACKEND_ERROR"
    assert error_from_response(_resp(500, ["a", "b"])).code == "BACKEND_ERROR"
    assert error_from_response(_resp(422, {"code": {"nested": 1}})).backend_code is None


# ---------- Client transport: correlation, budget header, bodies ----------

def _client_with(handler, monkeypatch=None) -> TrailVerseClient:
    c = TrailVerseClient(base_url="https://backend.test")
    c._client = httpx.AsyncClient(base_url="https://backend.test", transport=httpx.MockTransport(handler))
    return c


@pytest.mark.asyncio
async def test_correlation_id_reaches_backend_and_matches_record():
    seen = {}
    records = []

    def handler(request):
        seen["cid"] = request.headers.get(CORRELATION_HEADER)
        return httpx.Response(200, json={"success": True, "data": []})

    client = _client_with(handler)

    @obs.observed_tool("demo", lambda ctx: "unknown")
    async def tool(ctx=None):
        await client._get("/api/parks/search", q="x")
        return _ok()

    with patch("server.observability.emit", side_effect=lambda r: records.append(r)):
        await tool()
    assert seen["cid"] == records[0]["correlation_id"]
    assert obs.current_correlation_id() is None  # reset after the call


@pytest.mark.asyncio
async def test_budget_header_off_by_default_and_opt_in(monkeypatch):
    seen = []

    def handler(request):
        seen.append(request.headers.get(REQUEST_BUDGET_HEADER))
        return httpx.Response(200, json={"success": True, "data": {"content": "hi"}})

    client = _client_with(handler)
    monkeypatch.delenv("MCP_PLAN_TRIP_BUDGET_MS", raising=False)
    await client.plan_trip_anonymous("hello")
    monkeypatch.setenv("MCP_PLAN_TRIP_BUDGET_MS", "90000")
    await client.plan_trip_anonymous("hello")
    monkeypatch.setenv("MCP_PLAN_TRIP_BUDGET_MS", "60")  # out of range: ignored
    await client.plan_trip_anonymous("hello")
    assert seen == [None, "90000", None]


@pytest.mark.asyncio
async def test_transport_failures_map_to_stable_codes():
    def timeout(request):
        raise httpx.ReadTimeout("slow", request=request)

    def refused(request):
        raise httpx.ConnectError("refused", request=request)

    with pytest.raises(TrailVerseAPIError) as t:
        await _client_with(timeout)._get("/x")
    assert t.value.code == "UPSTREAM_TIMEOUT" and t.value.retryable
    with pytest.raises(TrailVerseAPIError) as r:
        await _client_with(refused)._get("/x")
    assert r.value.code == "BACKEND_UNAVAILABLE"
    with pytest.raises(TrailVerseAPIError) as bad:
        await _client_with(lambda req: httpx.Response(200, text="<html>"))._get("/x")
    assert bad.value.code == "UPSTREAM_INVALID_RESPONSE"


def test_upstream_error_result_shape():
    err = TrailVerseAPIError("Try again soon.", 429, code="RATE_LIMITED", retryable=True, retry_after=30)
    result = upstream_error_result(err)
    e = result.structuredContent["error"]
    assert result.isError is True
    assert (e["code"], e["retryable"], e["needsInput"], e["retryAfterSeconds"]) == ("RATE_LIMITED", True, False, 30)


# ---------- Version info and key verification ----------

def test_deployment_info_reports_unknown_rather_than_guessing():
    assert obs.deployment_info({})["commit"] == "unknown"
    info = obs.deployment_info({"RENDER_GIT_COMMIT": "8e0972e1" * 5, "RENDER_GIT_BRANCH": "master",
                                "APP_BUILD_TIME": "2026-12-10T18:00:00Z"})
    assert info["commit"] == "8e0972e1" * 5 and info["branch"] == "master" and info["builtAt"].startswith("2026-12-10")
    hostile = obs.deployment_info({"RENDER_GIT_COMMIT": "<script>", "RENDER_GIT_BRANCH": "a b;c",
                                   "APP_BUILD_TIME": "yesterday"})
    assert (hostile["commit"], hostile["branch"], hostile["builtAt"]) == ("unknown", "unknown", "unknown")


@pytest.mark.asyncio
async def test_health_reports_version_and_booleans_only(monkeypatch):
    from server import main
    monkeypatch.setenv("MCP_BYPASS_KEY", SECRET)
    monkeypatch.setenv("POSTHOG_PROJECT_TOKEN", "phc_secret_value")
    body = (await main.health(None)).body.decode()
    data = json.loads(body)
    assert data["deployment"]["service"] == "trailverse-mcp"
    assert data["config"]["telemetryConfigured"] is True
    assert data["config"]["backendKeyConfigured"] is True
    assert data["config"]["telemetry"]["tokenSource"] == "POSTHOG_PROJECT_TOKEN"
    assert data["config"]["telemetry"]["tokenKind"] == "project_key"
    assert SECRET not in body and "phc_secret_value" not in body


@pytest.mark.asyncio
@pytest.mark.parametrize("configured,outcome,expected", [
    (False, None, ("missing", "not_verified")),
    (True, True, ("configured", "verified_match")),
    (True, False, ("configured", "verified_mismatch")),
    (True, TrailVerseAPIError("x", 404, code="NOT_FOUND"), ("configured", "not_verified")),
])
async def test_backend_trust_reports_verdict_only(monkeypatch, configured, outcome, expected):
    from server import main
    main._trust_cache.update(at=0.0, value=None)
    if configured:
        monkeypatch.setenv("MCP_BYPASS_KEY", SECRET)
    else:
        monkeypatch.delenv("MCP_BYPASS_KEY", raising=False)
    check = AsyncMock(side_effect=outcome) if isinstance(outcome, Exception) else AsyncMock(return_value=outcome)
    api = _api(check_backend_trust=check)
    with patch.object(main, "TrailVerseClient", return_value=api):
        resp = await main.backend_trust(None)
    body = resp.body.decode()
    data = json.loads(body)
    assert (data["backendKey"], data["verification"]) == expected
    assert SECRET not in body and str(len(SECRET)) not in body
    assert resp.headers["cache-control"] == "no-store"


def test_rate_limit_message_helper_still_validation_shaped():
    result = validation_error_result(validation_error(code="MCP_RATE_LIMITED", message="m"))
    assert result.isError is True


def test_telemetry_diagnostics_never_expose_the_key():
    env = {"POSTHOG_PROJECT_TOKEN": "phc_secretvalue123", "NEXT_PUBLIC_POSTHOG_HOST": "https://us.i.posthog.com"}
    diag = obs.telemetry_diagnostics(env)
    assert diag["tokenSource"] == "POSTHOG_PROJECT_TOKEN"
    assert diag["tokenKind"] == "project_key"
    assert diag["host"] == "us.i.posthog.com"
    assert "secretvalue" not in json.dumps(diag)
    assert obs.telemetry_diagnostics({"NEXT_PUBLIC_POSTHOG_KEY": "phx_personal"})["tokenKind"] == "personal_key"
    assert obs.telemetry_diagnostics({})["tokenSource"] is None


def test_capture_records_last_status_without_payload():
    class Resp:
        status_code = 200

    async def post(url, json):
        return Resp()

    assert asyncio.run(obs._capture({"api_key": "phc_x", "event": "e"}, "https://us.i.posthog.com", post)) is True
    last = obs.telemetry_diagnostics({})["lastCapture"]
    assert last["status"] == 200 and "at" in last and "phc_x" not in json.dumps(last)

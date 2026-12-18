"""
Per-invocation observability for the TrailVerse MCP tools.

One correlation id per tool call (sent to the backend as
X-TrailVerse-Correlation-Id), one structured log line per call, and one
best-effort PostHog event ``mcp_tool_completed`` per call.

Outcome classification reads the MCP result itself: any result with
``isError: true`` is never recorded as a success. The protocol-level error
flag is never changed here; this module only describes what happened.

Nothing logged or captured contains user text, trip details, tokens, keys or
raw exceptions: only tool name, outcome category, stable error code, timing,
client family and deployment version.
"""
from __future__ import annotations

import asyncio
import contextvars
import functools
import json
import logging
import os
import re
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable

import httpx

logger = logging.getLogger("trailverse-mcp.telemetry")

SERVICE_NAME = "trailverse-mcp"
EVENT_NAME = "mcp_tool_completed"

# ---------- Outcome categories ----------

SUCCESS = "success"
NO_RESULTS = "no_results"
CLARIFICATION_REQUIRED = "clarification_required"
VALIDATION_FAILURE = "validation_failure"
UNSUPPORTED_REQUEST = "unsupported_request"
UPSTREAM_FAILURE = "upstream_dependency_failure"
MODEL_FAILURE = "model_failure"
TIMEOUT = "timeout"
CANCELLATION = "cancellation"
RATE_LIMITED = "rate_limited"
INTERNAL_ERROR = "internal_error"

OUTCOMES = (
    SUCCESS, NO_RESULTS, CLARIFICATION_REQUIRED, VALIDATION_FAILURE, UNSUPPORTED_REQUEST,
    UPSTREAM_FAILURE, MODEL_FAILURE, TIMEOUT, CANCELLATION, RATE_LIMITED, INTERNAL_ERROR,
)

_CODE_OUTCOMES = {
    # The tool needs something only the traveler can supply.
    "MISSING_TRAVEL_DATE": CLARIFICATION_REQUIRED,
    "MISSING_NUMBER_OF_DAYS": CLARIFICATION_REQUIRED,
    "MISSING_PARK": CLARIFICATION_REQUIRED,
    "MISSING_SESSION_ID": CLARIFICATION_REQUIRED,
    "AMBIGUOUS_PARK": CLARIFICATION_REQUIRED,
    "COMPARE_NEEDS_TWO_PARKS": CLARIFICATION_REQUIRED,
    "UNKNOWN_ORIGIN": CLARIFICATION_REQUIRED,
    "AMBIGUOUS_ORIGIN": CLARIFICATION_REQUIRED,
    # Outside what TrailVerse can do.
    "PROXIMITY_SEARCH_UNSUPPORTED": UNSUPPORTED_REQUEST,
    "NOT_AN_NPS_SITE": UNSUPPORTED_REQUEST,
    # Dependencies and planner.
    "BACKEND_UNAVAILABLE": UPSTREAM_FAILURE,
    "BACKEND_ERROR": UPSTREAM_FAILURE,
    "BACKEND_AUTH_REJECTED": UPSTREAM_FAILURE,
    "UPSTREAM_INVALID_RESPONSE": UPSTREAM_FAILURE,
    "PARK_LOOKUP_FAILED": UPSTREAM_FAILURE,
    "PLANNER_COULD_NOT_COMPLETE": MODEL_FAILURE,
    "PLANNER_ERROR": MODEL_FAILURE,
    "UPSTREAM_TIMEOUT": TIMEOUT,
    "RATE_LIMITED": RATE_LIMITED,
    "MCP_RATE_LIMITED": RATE_LIMITED,
    "PLANNER_BUSY": RATE_LIMITED,
    "PLANNER_CAPACITY": RATE_LIMITED,
}


def classify_result(result: Any, exc: BaseException | None = None, hint: str | None = None) -> tuple[str, str | None]:
    """Return (outcome category, stable error code or None) for one tool call."""
    if exc is not None:
        if isinstance(exc, asyncio.CancelledError):
            return CANCELLATION, "CANCELLED"
        return INTERNAL_ERROR, "UNHANDLED_EXCEPTION"
    is_error = bool(getattr(result, "isError", False))
    structured = getattr(result, "structuredContent", None) or {}
    code = None
    if isinstance(structured, dict):
        err = structured.get("error")
        if isinstance(err, dict) and isinstance(err.get("code"), str):
            code = err["code"]
    if not is_error:
        return (hint if hint in OUTCOMES else SUCCESS), None
    if code is None:
        return INTERNAL_ERROR, "UNCLASSIFIED_ERROR"
    if code in _CODE_OUTCOMES:
        return _CODE_OUTCOMES[code], code
    if code.startswith("INVALID_") or code.startswith("MISSING_") or code in {
        "CONFLICTING_DATES", "UNKNOWN_PARK", "UNKNOWN_PARK_CODE", "SESSION_EXPIRED", "INVALID_PARK_COUNT", "NOT_FOUND",
    }:
        return VALIDATION_FAILURE, code
    return INTERNAL_ERROR, code


# ---------- Correlation and outcome hints ----------

_correlation_id: contextvars.ContextVar[str | None] = contextvars.ContextVar("trailverse_correlation_id", default=None)
_outcome_hint: contextvars.ContextVar[str | None] = contextvars.ContextVar("trailverse_outcome_hint", default=None)


def new_correlation_id() -> str:
    return f"mcp-{uuid.uuid4().hex}"


def current_correlation_id() -> str | None:
    return _correlation_id.get()


def note_outcome(hint: str) -> None:
    """Let a tool mark a successful call as a legitimate empty result."""
    if hint in OUTCOMES:
        _outcome_hint.set(hint)


# ---------- Deployment identity ----------

_COMMIT = re.compile(r"^[0-9a-fA-F]{7,40}$")
_BRANCH = re.compile(r"^[A-Za-z0-9._/-]{1,100}$")
_PROCESS_STARTED_AT = datetime.now(timezone.utc).isoformat()


def _pick(pattern: re.Pattern[str], *values: str | None) -> str:
    for value in values:
        if isinstance(value, str) and pattern.match(value):
            return value
    return "unknown"


def deployment_info(env: dict[str, str] | None = None) -> dict[str, str]:
    """Service name, commit and branch from Render's runtime variables, else 'unknown'."""
    env = os.environ if env is None else env
    built = env.get("APP_BUILD_TIME")
    try:
        built_at = datetime.fromisoformat(built.replace("Z", "+00:00")).isoformat() if built else "unknown"
    except ValueError:
        built_at = "unknown"
    return {
        "service": SERVICE_NAME,
        "commit": _pick(_COMMIT, env.get("RENDER_GIT_COMMIT"), env.get("APP_BUILD_COMMIT")),
        "branch": _pick(_BRANCH, env.get("RENDER_GIT_BRANCH"), env.get("APP_BUILD_BRANCH")),
        "builtAt": built_at,
        "processStartedAt": _PROCESS_STARTED_AT,
    }


def _posthog_token(env: Any = None) -> str | None:
    """POSTHOG_PROJECT_TOKEN, else the public project key the service already carries."""
    env = os.environ if env is None else env
    for name in ("POSTHOG_PROJECT_TOKEN", "NEXT_PUBLIC_POSTHOG_KEY"):
        value = (env.get(name) or "").strip()
        if value:
            return value
    return None


def _posthog_host(env: Any = None) -> str:
    env = os.environ if env is None else env
    for name in ("POSTHOG_HOST", "NEXT_PUBLIC_POSTHOG_HOST"):
        value = (env.get(name) or "").strip()
        if value.startswith("https://"):
            return value.rstrip("/")
    return "https://us.i.posthog.com"


def posthog_configured() -> bool:
    return bool(_posthog_token())


# Last capture result, for /health: status code and time only, never the payload or key.
_last_capture: dict[str, Any] = {}


def _token_source(env: Any = None) -> str | None:
    env = os.environ if env is None else env
    for name in ("POSTHOG_PROJECT_TOKEN", "NEXT_PUBLIC_POSTHOG_KEY"):
        if (env.get(name) or "").strip():
            return name
    return None


def _token_kind(token: str | None) -> str | None:
    """Format class of the key (project keys start phc_, personal keys phx_). Not a fingerprint."""
    if not token:
        return None
    if token.startswith("phc_"):
        return "project_key"
    if token.startswith("phx_"):
        return "personal_key"
    return "unrecognized"


def telemetry_diagnostics(env: Any = None) -> dict[str, Any]:
    """Safe facts about where events go: env var name, key format class, host name, last capture status."""
    token = _posthog_token(env)
    from urllib.parse import urlparse
    return {
        "tokenSource": _token_source(env),
        "tokenKind": _token_kind(token),
        "host": urlparse(_posthog_host(env)).hostname,
        "lastCapture": dict(_last_capture) or None,
    }


# ---------- Emission ----------

_pending_tasks: set[asyncio.Task[Any]] = set()
_last_warning = float("-inf")  # first warning always logs, whatever the host uptime


def _warn_rate_limited(message: str, **fields: Any) -> None:
    global _last_warning
    now = time.monotonic()
    if now - _last_warning > 60:
        _last_warning = now
        logger.warning("%s %s", message, json.dumps(fields))


async def _capture(payload: dict[str, Any], host: str, post: Callable[..., Awaitable[Any]] | None = None) -> bool:
    try:
        if post is None:
            async with httpx.AsyncClient(timeout=2.0) as http:
                resp = await http.post(f"{host}/capture/", json=payload)
        else:
            resp = await post(f"{host}/capture/", json=payload)
        status = getattr(resp, "status_code", None)
        _last_capture.update({"status": status, "at": datetime.now(timezone.utc).isoformat(timespec="seconds")})
        if status is None or status >= 300:
            _warn_rate_limited("PostHog capture rejected", status=status)
            return False
        return True
    except Exception as exc:  # telemetry must never fail a tool call
        _warn_rate_limited("PostHog capture failed", error=type(exc).__name__)
        return False


def emit(record: dict[str, Any], *, post: Callable[..., Awaitable[Any]] | None = None) -> asyncio.Task[Any] | None:
    """Write the structured log line and schedule the PostHog capture."""
    try:
        logger.info("mcp_tool_completed %s", json.dumps(record, separators=(",", ":")))
    except Exception:
        pass
    token = _posthog_token()
    if not token:
        return None
    host = _posthog_host()
    properties = {k: v for k, v in record.items() if k not in {"event", "at"}}
    properties["$process_person_profile"] = False
    payload = {
        "api_key": token,
        "event": EVENT_NAME,
        "timestamp": record.get("at"),
        "distinct_id": f"mcp-{record.get('client') or 'unknown'}",
        "properties": properties,
    }
    try:
        task = asyncio.get_running_loop().create_task(_capture(payload, host, post))
    except RuntimeError:
        return None
    # Keep a strong reference until it finishes: a bare create_task() result can
    # be garbage collected mid-flight, silently dropping the event.
    _pending_tasks.add(task)
    task.add_done_callback(_pending_tasks.discard)
    return task


async def drain(timeout: float = 2.0) -> None:
    """Wait briefly for in-flight captures (used on shutdown and in tests)."""
    if _pending_tasks:
        await asyncio.wait(list(_pending_tasks), timeout=timeout)


_AGENT_TOKEN = re.compile(r"[A-Za-z][A-Za-z0-9._-]{0,39}")


def client_agent(ctx: Any) -> str | None:
    """The first product token of the caller's User-Agent ("Claude-User",
    "openai-mcp"), so the logs can show which host sent a call. Never the
    whole header: versions and platform details stay out."""
    try:
        request = ctx.request_context.request if ctx is not None else None
        headers = getattr(request, "headers", None)
        agent = (headers.get("user-agent") or "") if headers is not None else ""
    except Exception:
        return None
    match = _AGENT_TOKEN.match(agent.strip())
    return match.group(0) if match else None


def observed_tool(tool_name: str, detect_client: Callable[[Any], str]) -> Callable[[Callable[..., Awaitable[Any]]], Callable[..., Awaitable[Any]]]:
    """Wrap an MCP tool: correlation id, timing, honest outcome, log + capture.

    functools.wraps keeps the signature (and therefore the published tool
    schema) identical.
    """
    def decorator(fn: Callable[..., Awaitable[Any]]) -> Callable[..., Awaitable[Any]]:
        @functools.wraps(fn)
        async def wrapper(*args: Any, **kwargs: Any) -> Any:
            correlation_id = new_correlation_id()
            cid_token = _correlation_id.set(correlation_id)
            hint_token = _outcome_hint.set(None)
            started = time.monotonic()
            result: Any = None
            error: BaseException | None = None
            try:
                result = await fn(*args, **kwargs)
                return result
            except BaseException as exc:  # includes cancellation; always re-raised
                error = exc
                raise
            finally:
                try:
                    outcome, code = classify_result(result, error, _outcome_hint.get())
                    deployment = deployment_info()
                    record = {
                        "event": EVENT_NAME,
                        "at": datetime.now(timezone.utc).isoformat(),
                        "correlation_id": correlation_id,
                        "service": deployment["service"],
                        "version": deployment["commit"],
                        "tool": tool_name,
                        "client": detect_client(kwargs.get("ctx")),
                        "client_agent": client_agent(kwargs.get("ctx")),
                        "outcome": outcome,
                        "is_error": bool(getattr(result, "isError", False)) or error is not None,
                        "error_code": code,
                        "duration_ms": round((time.monotonic() - started) * 1000),
                        "cancelled": outcome == CANCELLATION,
                    }
                    emit(record)
                except Exception:
                    logger.debug("telemetry record failed", exc_info=True)
                finally:
                    _outcome_hint.reset(hint_token)
                    _correlation_id.reset(cid_token)
        return wrapper
    return decorator

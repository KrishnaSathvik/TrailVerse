"""
TrailVerse MCP Server — OpenAI Apps SDK compatible.

Exposes 8 tools that wrap the TrailVerse Express backend:
  1. plan_trip           — AI-powered itinerary for any US destination
  2. get_park_details    — Live info for any of the 470+ NPS sites
  3. compare_parks       — Side-by-side 2-4 NPS site comparison
  4. search_parks        — Search/filter all 470+ NPS sites
  5. find_events         — Ranger programs and events at NPS sites
  6. find_things_to_do   — Named hikes, walks and tours inside one site (NPS records)
  7. get_live_conditions — Road, trail and parking status quoted from official pages
  8. get_booking_links   — Flight, lodging and rental car searches + Recreation.gov pages

No tool requires authentication. Seven tools are read-only. plan_trip is not:
it persists the itinerary in an anonymous TrailVerse guest session (48 h TTL)
so revisions can build on it. Trusted MCP traffic (X-TrailVerse-MCP-Key) is
not subject to the website's 5-message guest cap.

By default all tools return full Trailie markdown in text blocks (widgets
disabled — ChatGPT HTML cards are unreliable). Set MCP_ENABLE_WIDGETS=true to
re-enable optional HTML widget resources.
"""
from __future__ import annotations

import asyncio
import logging
import os
import re
import time

import httpx
from pathlib import Path
from typing import Annotated, Any, Literal

from mcp.server.fastmcp import Context, FastMCP
from mcp.server.fastmcp.resources import FunctionResource
from mcp.types import CallToolResult, Icon, TextContent
from pydantic import AnyUrl, Field, ValidationError
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, PlainTextResponse, FileResponse

from .client import TrailVerseAPIError, TrailVerseClient, PLAN_TRIP_TIMEOUT, safe_backend_message
from . import observability
from .observability import NO_RESULTS, note_outcome, observed_tool
from .conversations import conversation_store, guest_session_id_for, is_restorable_session_id
from .formatters import (
    WEB_BASE,
    format_compare,
    format_events,
    format_park_details,
    format_plan_trip,
    format_search,
)
from .host_instructions import MCP_HOST_INSTRUCTIONS
from .travel_tools import (
    alert_titles,
    format_booking_links,
    format_live_conditions,
    format_things_to_do,
)
from .plan_trip_schema import (
    ACCOMMODATION,
    ADULTS,
    CHILDREN,
    DAYS,
    DIFFICULTY,
    FITNESS_LEVEL,
    GROUP_SIZE,
    HAS_KIDS,
    INTERESTS,
    LODGING_AREA,
    MAX_HIKE_MILES,
    MESSAGE,
    NUMBER_OF_DAYS,
    PARK_CODE,
    PARK_NAME,
    RELAXED_AFTERNOON,
    REVISION_REQUEST,
    SESSION_ID,
    START_DATE,
    SUNRISE,
    SUNSET,
    TRAVEL_MONTH,
)
from .plan_trip_service import (
    UNDATED_NOTE,
    build_plan_trip_form_data,
    build_plan_trip_message,
    is_undated_new_plan,
    mark_undated_plan,
    slim_plan_trip_structured,
    validate_plan_trip_business_rules,
)
from .rate_limit import plan_trip_limiter, read_tool_limiter
from .tool_metadata import (
    ACTIVITY_FILTER,
    BOOKING_ADULTS,
    BOOKING_CATEGORIES,
    BOOKING_CHILDREN,
    BOOKING_END_DATE,
    BOOKING_FROM_CITY,
    BOOKING_LODGING,
    BOOKING_PARK_CODE,
    BOOKING_START_DATE,
    BOOKING_TRAVEL_MODE,
    BOOKING_TRAVEL_MONTH,
    FIND_THINGS_TO_DO_DESCRIPTION,
    GET_BOOKING_LINKS_DESCRIPTION,
    GET_LIVE_CONDITIONS_DESCRIPTION,
    LIVE_PARK_CODE,
    LIVE_QUESTION,
    LIVE_TOPICS,
    THINGS_LIMIT,
    THINGS_MAX_HOURS,
    THINGS_PARK_CODE,
    THINGS_QUERY,
    COMPARE_PARK_CODES,
    COMPARE_PARKS_DESCRIPTION,
    EVENTS_CATEGORY,
    EVENTS_LIMIT,
    EVENTS_PARK_CODE,
    FIND_EVENTS_DESCRIPTION,
    GET_PARK_DETAILS_DESCRIPTION,
    GET_PARK_DETAILS_PARK_CODE,
    PLAN_TRIP_DESCRIPTION,
    SEARCH_LIMIT,
    SEARCH_PARKS_DESCRIPTION,
    SEARCH_QUERY,
    STATE_FILTER,
)
from .geo import Origin, rank_by_distance, resolve_origin
from .search_query import (
    ProximityPhrase,
    count_search_results,
    expand_search_query,
    parse_proximity,
    proximity_keywords,
    wants_national_parks_only,
)
from .park_resolution import ParkResolution, core_tokens, find_park_in_query, match_known_park, resolve_park
from .search_ranking import normalize_state, rank_catalog_results, rerank_search_results
from .types import (
    CompareParksInput,
    FindEventsInput,
    GetParkDetailsInput,
    PlanTripInput,
    SearchParksInput,
)
from .validation import (
    timeout_error_result,
    upstream_error_result,
    validation_error,
    validation_error_from_pydantic,
    validation_error_result,
)

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO"),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("trailverse-mcp")
# httpx logs every request URL (search terms, park codes) at INFO. Keep user
# query text out of the hosting logs; errors are still logged by our handlers.
logging.getLogger("httpx").setLevel(os.getenv("HTTPX_LOG_LEVEL", "WARNING"))

# ---------- Optional widget resources (disabled by default) ----------
# ChatGPT Apps SDK widgets are unreliable in production (blank iframes, null
# toolOutput, openai-mcp client skipping resources/read). All tools return full
# Trailie markdown in text blocks. Set MCP_ENABLE_WIDGETS=true to re-enable.

MCP_APPS_MIME = "text/html;profile=mcp-app"
WIDGETS_DIR = Path(__file__).resolve().parent.parent / "widgets"
STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
MARKDOWN_ONLY = os.getenv("MCP_MARKDOWN_ONLY", "true").lower() not in ("0", "false", "no")
ENABLE_WIDGETS = (
    not MARKDOWN_ONLY
    and os.getenv("MCP_ENABLE_WIDGETS", "false").lower() in ("1", "true", "yes")
)
# Isolated park UI experiment; does not enable the planner or other widgets.
PARK_BROWSER_POC = os.getenv("MCP_PARK_BROWSER_POC", "false").lower() in ("1", "true", "yes")
PARK_WIDGET_KEYS = {"park-list", "park-details"}

# Public base URL for icon references in MCP server metadata.
# In production this is https://mcp.nationalparksexplorerusa.com (MCP_SERVER_BASE);
# locally it falls back to http://localhost:PORT.
_BASE_URL = os.getenv(
    "MCP_SERVER_BASE",
    f"http://localhost:{os.getenv('PORT', '8000')}",
).rstrip("/")

WIDGET_MAP = {
    "itinerary":     ("ui://widget/itinerary.html",     "itinerary.html"),
    "park-details":  ("ui://widget/park-details.html",  "park-details.html"),
    "compare":       ("ui://widget/compare.html",       "compare.html"),
    "park-list":     ("ui://widget/park-list.html",     "park-list.html"),
    "events":        ("ui://widget/events.html",        "events.html"),
}


def _load_widget(filename: str) -> str:
    path = WIDGETS_DIR / filename
    if not path.exists():
        logger.warning("Widget file %s not found; serving placeholder", path)
        return f"<!doctype html><html><body>Widget {filename} not available.</body></html>"
    return path.read_text(encoding="utf-8")


# ---------- Create the FastMCP server ----------

# Display identity: clients show "Trailie", the national park travel assistant
# powered by TrailVerse. The service name (trailverse-mcp), endpoint, tool
# names and schemas are unchanged.
mcp = FastMCP(
    name="Trailie",
    instructions=MCP_HOST_INSTRUCTIONS,
    website_url=WEB_BASE,
    icons=[
        Icon(src=f"{_BASE_URL}/icon.svg", mimeType="image/svg+xml"),
        Icon(src=f"{_BASE_URL}/icon-512.png", mimeType="image/png", sizes=["512x512"]),
    ],
    host=os.getenv("HOST", "0.0.0.0"),
    port=int(os.getenv("PORT", "8000")),
    # Apps SDK needs streamable-http; json_response=True returns JSON rather than SSE
    json_response=True,
    stateless_http=True,
)


# Register widget resources. We use the low-level resource manager to set
# the MCP Apps MIME type correctly.

def _register_widgets() -> None:
    for key, (uri, filename) in WIDGET_MAP.items():
        if not ENABLE_WIDGETS and key not in PARK_WIDGET_KEYS:
            continue
        park_poc = PARK_BROWSER_POC and key in PARK_WIDGET_KEYS
        html = _load_widget("park-browser-poc.html" if park_poc else filename)
        # Bind key for the closure
        def _make_reader(h: str) -> Any:
            def _reader() -> str:
                return h
            return _reader

        resource = FunctionResource(
            uri=AnyUrl(uri),
            name=f"trailverse-widget-{key}",
            description=f"TrailVerse {key} widget",
            mime_type=MCP_APPS_MIME,
            fn=_make_reader(html),
            meta={"ui": {"prefersBorder": True, "csp": {
                "connectDomains": [], "resourceDomains": [],
            }}} if park_poc else None,
        )
        mcp.add_resource(resource)
        logger.info("Registered widget resource %s -> %s", uri, filename)


if ENABLE_WIDGETS or PARK_BROWSER_POC:
    _register_widgets()
    logger.info("MCP HTML widgets enabled (all=%s, park_poc=%s)", ENABLE_WIDGETS, PARK_BROWSER_POC)
else:
    logger.info("MCP markdown-only mode (widgets disabled)")


# ---------- Prompts ----------
# MCP prompts are predefined message templates that clients can list and
# surface as clickable starters (e.g., ChatGPT's prompt picker).  They don't
# call any APIs — just return canned messages that guide the AI to use the
# right tool.

from mcp.server.fastmcp.prompts.base import UserMessage, AssistantMessage


@mcp.prompt(
    name="welcome",
    title="What is Trailie?",
    description="What Trailie covers: US national park trip planning and about 470 NPS sites",
)
def welcome() -> list[UserMessage]:
    # Prompt pickers insert this as the traveler's own turn; an assistant-role
    # message has no user turn to answer. The host answers from the server
    # instructions' "Questions about Trailie" block.
    return [
        UserMessage(
            content=(
                "What is Trailie, and what can it do? Give me a short overview of its US national park "
                "trip planning and park tools, with a few example requests."
            )
        ),
    ]


@mcp.prompt(
    name="plan_my_trip",
    title="Plan a trip",
    description="Build a day-by-day itinerary for any US destination",
)
def plan_my_trip(
    destination: Annotated[str, Field(description="e.g. Yellowstone, Zion, San Diego")],
    days: Annotated[int, Field(description="Number of days (default 3)")] = 3,
) -> list[UserMessage]:
    return [
        UserMessage(content=f"Plan a {days}-day trip to {destination}"),
    ]


@mcp.prompt(
    name="parks_near",
    title="Parks near a city",
    description="Find NPS sites closest to a US city, with distances",
)
def parks_near(
    city: Annotated[str, Field(description="e.g. Denver, Las Vegas, Seattle")],
) -> list[UserMessage]:
    return [
        UserMessage(content=f"Which national park sites are near {city}?"),
    ]


@mcp.prompt(
    name="explore_park",
    title="Explore a park",
    description="Get live details for any of the 470+ NPS sites",
)
def explore_park(
    park_name: Annotated[str, Field(description="e.g. Glacier National Park, Zion, Acadia")],
) -> list[UserMessage]:
    return [
        UserMessage(content=f"Tell me everything about {park_name}"),
    ]


@mcp.prompt(
    name="compare",
    title="Compare parks",
    description="Side-by-side comparison of two NPS sites",
)
def compare_prompt(
    park1: Annotated[str, Field(description="First park, e.g. Yellowstone")],
    park2: Annotated[str, Field(description="Second park, e.g. Grand Teton")],
) -> list[UserMessage]:
    return [
        UserMessage(content=f"Compare {park1} and {park2}"),
    ]


@mcp.prompt(
    name="whats_happening",
    title="Ranger programs & events at a park",
    description="Find upcoming ranger programs, tours, and scheduled events at an NPS site",
)
def whats_happening(
    park_name: Annotated[str, Field(description="e.g. Yellowstone, Grand Canyon, Gettysburg")],
) -> list[UserMessage]:
    return [
        UserMessage(content=f"What upcoming ranger programs and scheduled events are at {park_name}?"),
    ]


# ---------- Park code resolution ----------
# Matching rules live in park_resolution.py. Unmatched, ambiguous, and non-NPS
# inputs are reported to the caller — never replaced with a "closest" park.


def _parks_from_search(resp: dict[str, Any]) -> list[dict[str, Any]]:
    parks = resp.get("data", resp) if isinstance(resp, dict) else resp
    if isinstance(parks, dict) and "parks" in parks:
        parks = parks["parks"]
    return parks if isinstance(parks, list) else []


async def _search_for_resolution(query: str) -> list[dict[str, Any]]:
    async with TrailVerseClient() as client:
        resp = await client.search_parks(q=query, limit=10, fields="parkCode,fullName,name,designation")
    return _parks_from_search(resp)


async def _catalog_for_resolution() -> list[dict[str, Any]]:
    """Every NPS unit's code and name, read only when a name matched nothing."""
    async with TrailVerseClient() as client:
        resp = await client.search_parks(limit=500, fields="parkCode,fullName,name,designation")
    return _parks_from_search(resp)


async def _park_display_name(park_code: str) -> str:
    """Resolve NPS display name from a park code (e.g. zion → Zion National Park)."""
    code = (park_code or "").strip().lower()
    if not code:
        return ""
    try:
        async with TrailVerseClient() as client:
            details = await client.get_park_details(code)
        outer = details.get("data") or details
        park = outer.get("park") or outer
        return park.get("fullName") or park.get("name") or ""
    except Exception:  # a display name is never worth failing a tool call over
        logger.warning("park display name lookup failed for %s", code)
        return ""


async def _park_name_if_known(park_code: str) -> tuple[str, bool]:
    """(NPS display name, whether the code is known) for a code that resolved bare.

    Only the backend's own "park not found" answer marks a code unknown; any
    other failure keeps the code, with no name."""
    code = (park_code or "").strip().lower()
    try:
        async with TrailVerseClient() as client:
            details = await client.get_park_details(code)
    except TrailVerseAPIError as e:
        return "", getattr(e, "status", None) not in (400, 404)
    except Exception:
        logger.warning("park name lookup failed for %s", code)
        return "", True
    outer = details.get("data") or details
    park = outer.get("park") or outer
    return (park.get("fullName") or park.get("name") or ""), True


async def _resolve_park(name_or_code: str) -> ParkResolution:
    """Resolve a park name or code with confidence gating (see park_resolution)."""
    return await resolve_park(name_or_code, _search_for_resolution, _catalog_for_resolution)


async def _resolve_park_code(name_or_code: str) -> str:
    """Resolved NPS code, or "" when the input did not confidently match one park."""
    return (await _resolve_park(name_or_code)).code or ""


def _resolution_error(res: ParkResolution, field: str) -> CallToolResult:
    return validation_error_result(
        validation_error(
            code=res.error_code(),
            message=res.explain(),
            field=field,
            received=res.input,
            expected="NPS park code (e.g. zion) or an unambiguous NPS site name",
        )
        | {"candidates": res.candidates[:5]}
    )


def _unknown_code_error(code: str, field: str) -> CallToolResult:
    return validation_error_result(
        validation_error(
            code="UNKNOWN_PARK_CODE",
            message=(
                f"No NPS site uses the code '{code}'. Use search_parks to find the right "
                "site, or pass the full park name (e.g. 'Bryce Canyon')."
            ),
            field=field,
            received=code,
            expected="known 4-letter NPS park code (e.g. brca, zion, yose)",
        )
    )


def _state_error(value: str, field: str = "state") -> CallToolResult:
    return validation_error_result(
        validation_error(
            code="INVALID_STATE",
            message=(
                f"'{value}' is not a recognized US state. Pass a two-letter code "
                "(e.g. UT, CA, AZ) or a full state name (e.g. Utah)."
            ),
            field=field,
            received=value,
            expected="two-letter US state/territory code or full name",
        )
    )


# ---------- Tool helpers ----------

def _tool_meta(invoking: str, invoked: str, widget: str | None = None) -> dict[str, Any]:
    """Progress strings, plus resource linkage for the opt-in park experiment."""
    meta = {
        "openai/toolInvocation/invoking": invoking,
        "openai/toolInvocation/invoked": invoked,
    }
    if PARK_BROWSER_POC and widget in PARK_WIDGET_KEYS:
        uri = WIDGET_MAP[widget][0]
        meta.update({
            "ui": {"resourceUri": uri, "visibility": ["model", "app"]},
            "openai/outputTemplate": uri,
            "openai/widgetAccessible": True,
        })
    return meta


def _text_content(full_markdown: str) -> list[dict[str, str]]:
    """Single text block — full Trailie markdown for all MCP clients."""
    return [{"type": "text", "text": full_markdown}]


def _markdown_images(image_data: list[dict[str, str | None]], limit: int = 3) -> str:
    """Build markdown image lines from image dicts with url/altText keys."""
    lines = []
    for img in image_data[:limit]:
        url = img.get("url") if isinstance(img, dict) else img
        alt = (img.get("altText") or img.get("title") or "Park photo") if isinstance(img, dict) else "Park photo"
        if url:
            lines.append(f"![{alt}]({url})")
    return "\n\n".join(lines)


# Ad and analytics tags that pages and shared links carry (Google, Meta,
# Microsoft, Mailchimp, HubSpot and the like). They never change what a page
# shows, and they tie the reader's click to someone's campaign, so every link a
# tool returns is shown without them.
_TRACKING_PARAM_RE = re.compile(
    r"^(?:utm_[a-z_]+|_ga|_gl|gclid|gclsrc|dclid|gbraid|wbraid|fbclid|mibextid|igshid|"
    r"msclkid|yclid|twclid|ttclid|li_fat_id|mc_cid|mc_eid|_hsenc|_hsmi|mkt_tok|oly_anon_id|oly_enc_id|vero_id)$",
    re.IGNORECASE,
)
_URL_IN_TEXT_RE = re.compile(r"https?://[^\s<>\"')\]]+")


def _strip_tracking_from_url(url: str) -> str:
    if "?" not in url:
        return url
    head, _, rest = url.partition("?")
    query, hash_mark, fragment = rest.partition("#")
    kept = [p for p in query.split("&") if p and not _TRACKING_PARAM_RE.match(p.split("=", 1)[0])]
    if len(kept) == len([p for p in query.split("&") if p]):
        return url
    out = head + ("?" + "&".join(kept) if kept else "")
    return out + (hash_mark + fragment if hash_mark else "")


def strip_tracking_params(value: Any) -> Any:
    """Every link in a tool result, in text or structured data, without tracking tags."""
    if isinstance(value, str):
        if "http" not in value or "?" not in value:
            return value
        return _URL_IN_TEXT_RE.sub(lambda m: _strip_tracking_from_url(m.group(0)), value)
    if isinstance(value, dict):
        return {k: strip_tracking_params(v) for k, v in value.items()}
    if isinstance(value, list):
        return [strip_tracking_params(v) for v in value]
    return value


def _tool_result(
    structured: dict[str, Any],
    content: str | list[dict[str, str]],
    meta_extra: dict[str, Any],
    *,
    machine_readable: bool = False,
) -> CallToolResult:
    """Return a CallToolResult with TextContent blocks for the LLM.

    content can be a plain text string or a list of {"type": "text", "text": ...}
    dicts. Images are embedded as markdown ![alt](url) in the text itself.

    When machine_readable is True, always attach structuredContent even if HTML
    widgets are disabled — using a slim payload for plan_trip session continuity.
    """
    structured = strip_tracking_params(structured)
    if isinstance(content, str):
        blocks = [TextContent(type="text", text=strip_tracking_params(content))]
    else:
        blocks = [
            TextContent(type="text", text=strip_tracking_params(block.get("text", "")))
            for block in content
        ]
    kwargs: dict[str, Any] = {"content": blocks, "_meta": meta_extra}
    if ENABLE_WIDGETS or (PARK_BROWSER_POC and structured.get("kind") in {"park_list", "park_details"}):
        kwargs["structuredContent"] = structured
    elif machine_readable:
        kwargs["structuredContent"] = slim_plan_trip_structured(structured)
    return CallToolResult(**kwargs)


def _error_result(message: str) -> CallToolResult:
    return CallToolResult(
        content=[TextContent(type="text", text=f"TrailVerse error: {message}")],
        structuredContent={"kind": "error", "message": message},
        isError=True,
    )


async def _check_rate_limit(bucket: str) -> CallToolResult | None:
    """
    Apply the appropriate in-MCP rate limit bucket. Returns an error ToolResult
    if rate-limited, or None if the request should proceed.

    This is a server-wide fuse to cap damage if the backend bypass key ever
    leaks. Normal traffic should never hit these limits.
    """
    limiter = plan_trip_limiter if bucket == "plan_trip" else read_tool_limiter
    allowed, retry_after = await limiter.allow()
    if allowed:
        return None
    error = validation_error(
        code="MCP_RATE_LIMITED",
        message=f"TrailVerse is handling a lot of requests. Please try again in about {int(retry_after)}s.",
    )
    error["retryable"] = True
    error["needsInput"] = False
    error["retryAfterSeconds"] = int(retry_after)
    return validation_error_result(error)


# ---------- MCP analytics helpers ----------

def _request_meta(ctx: Context | None) -> dict[str, Any]:
    try:
        meta = ctx.request_context.meta if ctx is not None else None
        return meta.model_dump() if meta is not None else {}
    except Exception:
        return {}


def _request_user_agent(ctx: Context | None) -> str:
    try:
        request = ctx.request_context.request if ctx is not None else None
        headers = getattr(request, "headers", None)
        return (headers.get("user-agent") or "") if headers is not None else ""
    except Exception:
        return ""


def _detect_mcp_client(ctx: Context | None) -> str:
    """ChatGPT, Claude, or unknown.

    The server runs stateless HTTP, so a tool call arrives without the
    initialize handshake and clientInfo is usually absent. The request itself
    still says who sent it: ChatGPT puts openai/* keys in the request _meta,
    and hosts name themselves in the User-Agent header.
    """
    if ctx is None:
        return "unknown"
    if any(str(k).startswith("openai/") for k in _request_meta(ctx)):
        return "chatgpt"
    agent = _request_user_agent(ctx).lower()
    if "openai" in agent or "chatgpt" in agent:
        return "chatgpt"
    if "claude" in agent or "anthropic" in agent:
        return "claude"
    try:
        params = ctx.request_context.session.client_params
        client_info = getattr(params, "clientInfo", None)
        if client_info:
            name = (getattr(client_info, "name", "") or "").lower()
            if "claude" in name or "anthropic" in name:
                return "claude"
            if "chatgpt" in name or "openai" in name:
                return "chatgpt"
        caps = getattr(params, "capabilities", None)
        exp = getattr(caps, "experimental", None)
        if isinstance(exp, dict) and any(k.startswith("openai") for k in exp):
            return "chatgpt"
    except Exception:
        pass
    return "unknown"


def _client_time_zone(ctx: Context | None) -> str | None:
    """IANA zone from ChatGPT's openai/userLocation hint; the backend validates it and falls back."""
    if ctx is None:
        return None
    try:
        location = _request_meta(ctx).get("openai/userLocation") or {}
        zone = location.get("timezone") if isinstance(location, dict) else None
        return zone if isinstance(zone, str) and 0 < len(zone) <= 64 else None
    except Exception:
        return None


async def _restore_conversation(session_id: str):
    """Rebuild a plan_trip conversation from the backend's persisted guest session.

    Keyed only by the unguessable session id this server minted: the guest id is
    derived from it, so no other session can be reached. Returns None when the id
    is not one of ours or the backend no longer holds a conversation for it.
    Raises TrailVerseAPIError when the backend cannot be reached.
    """
    if not is_restorable_session_id(session_id):
        return None
    async with TrailVerseClient() as client:
        status = await client.get_guest_session(guest_session_id_for(session_id))
    if not isinstance(status, dict):
        logger.info("plan_trip session not found in backend")
        return None
    history = status.get("authoritativeMessages")
    if not isinstance(history, list):
        history = [
            m for m in status.get("messages") or []
            if isinstance(m, dict) and m.get("lifecycleStatus") != "failed"
        ]
    conv = conversation_store.restore(session_id, history)
    if conv is None:
        # A guest session with no completed turn holds no plan to revise.
        logger.info("plan_trip session found in backend without history")
        return None
    logger.info("plan_trip session restored from backend")
    return conv


# ---------- Tools ----------

# readOnlyHint is False: every call persists the itinerary and messages in an
# anonymous TrailVerse guest session (MongoDB, 48 h TTL) and revisions update
# that saved plan. Per the Apps SDK definitions, persisting artifacts is not
# read-only. destructiveHint stays False: it never deletes or overwrites
# user-owned data, bookings, or third-party records — only the guest plan this
# conversation created.
@mcp.tool(
    name="plan_trip",
    title="Plan a US trip with Trailie",
    description=PLAN_TRIP_DESCRIPTION,
    annotations={
        "title": "Plan a US trip with Trailie",
        "readOnlyHint": False,
        "openWorldHint": True,
        "destructiveHint": False,
        "idempotentHint": False,
    },
    meta=_tool_meta(invoking="Planning your trip with live park data…", invoked="Itinerary ready"),
)
@observed_tool("plan_trip", _detect_mcp_client)
async def plan_trip(
    park_code: Annotated[str | None, Field(description=PARK_CODE)] = None,
    park_name: Annotated[str | None, Field(description=PARK_NAME)] = None,
    start_date: Annotated[str | None, Field(description=START_DATE)] = None,
    travel_month: Annotated[str | None, Field(description=TRAVEL_MONTH)] = None,
    number_of_days: Annotated[int | None, Field(description=NUMBER_OF_DAYS, json_schema_extra={"minimum": 1, "maximum": 14})] = None,
    adults: Annotated[int | None, Field(description=ADULTS, json_schema_extra={"minimum": 1, "maximum": 20})] = None,
    children: Annotated[int | None, Field(description=CHILDREN, json_schema_extra={"minimum": 0, "maximum": 20})] = None,
    interests: Annotated[list[str] | None, Field(description=INTERESTS)] = None,
    max_hike_miles: Annotated[float | None, Field(description=MAX_HIKE_MILES, json_schema_extra={"minimum": 0.1, "maximum": 30})] = None,
    difficulty: Annotated[list[str] | None, Field(description=DIFFICULTY)] = None,
    lodging_area: Annotated[str | None, Field(description=LODGING_AREA)] = None,
    sunrise: Annotated[bool | None, Field(description=SUNRISE)] = None,
    sunset: Annotated[bool | None, Field(description=SUNSET)] = None,
    relaxed_afternoon: Annotated[bool | None, Field(description=RELAXED_AFTERNOON)] = None,
    session_id: Annotated[str | None, Field(description=SESSION_ID)] = None,
    revision_request: Annotated[str | None, Field(description=REVISION_REQUEST)] = None,
    message: Annotated[str | None, Field(description=MESSAGE)] = None,
    days: Annotated[int | None, Field(description=DAYS, json_schema_extra={"minimum": 1, "maximum": 14})] = None,
    group_size: Annotated[int | None, Field(description=GROUP_SIZE)] = None,
    fitness_level: Annotated[str | None, Field(description=FITNESS_LEVEL)] = None,
    has_kids: Annotated[bool | None, Field(description=HAS_KIDS)] = None,
    accommodation: Annotated[str | None, Field(description=ACCOMMODATION)] = None,
    ctx: Context | None = None,
) -> CallToolResult:
    _park_codes: list[str] = []

    if (limited := await _check_rate_limit("plan_trip")):
        return limited

    try:
        payload = PlanTripInput(
            park_code=park_code,
            park_name=park_name,
            start_date=start_date,
            travel_month=travel_month,
            number_of_days=number_of_days,
            adults=adults,
            children=children,
            interests=interests,
            max_hike_miles=max_hike_miles,
            difficulty=difficulty,
            lodging_area=lodging_area,
            sunrise=sunrise,
            sunset=sunset,
            relaxed_afternoon=relaxed_afternoon,
            session_id=session_id,
            revision_request=revision_request,
            message=message,
            days=days,
            group_size=group_size,
            fitness_level=fitness_level,
            has_kids=has_kids,
            accommodation=accommodation,
        )
    except ValidationError as exc:
        logger.warning("Validation failed: %s", exc)
        return validation_error_result(validation_error_from_pydantic(exc))

    if business_err := validate_plan_trip_business_rules(payload):
        return validation_error_result(business_err)

    user_message = build_plan_trip_message(payload)

    resolved_park_code = None
    resolved_park_name = ""
    park_lookup = payload.park_code or payload.park_name
    if park_lookup:
        resolution = await _resolve_park(park_lookup)
        candidate = resolution.code or ""
        if re.fullmatch(r"[a-z0-9]{2,10}", candidate):
            resolved_park_code = candidate
            _park_codes = [resolved_park_code]
            resolved_park_name = resolution.name or await _park_display_name(candidate)
            if not payload.revision_request and resolved_park_name:
                # The planner gets the official name, never a bare code.
                user_message = build_plan_trip_message(payload, park_label=resolved_park_name)
        elif payload.park_code:
            return validation_error_result(
                validation_error(
                    code="UNKNOWN_PARK",
                    message=f"Could not resolve park_code '{payload.park_code}' to a known NPS code.",
                    field="park_code",
                    received=payload.park_code,
                    expected="known NPS park code",
                )
            )

    conv = None
    if payload.session_id:
        conv = conversation_store.get(payload.session_id)
        if not conv:
            # A restart or prune empties the in-memory cache; the backend still
            # holds the guest session, so read it back by the session id alone.
            try:
                conv = await _restore_conversation(payload.session_id)
            except TrailVerseAPIError as e:
                logger.error("plan_trip session restore failed code=%s status=%s", e.code, e.status)
                return upstream_error_result(e)
        if not conv:
            return validation_error_result(
                validation_error(
                    code="SESSION_EXPIRED",
                    message=(
                        "session_id expired or unknown. Start a new itinerary without "
                        "session_id, then pass the returned sessionId for revisions."
                    ),
                    field="session_id",
                    received=payload.session_id,
                )
            )
    if not conv:
        conv = conversation_store.create()

    conv.append_message("user", user_message)
    form_data = build_plan_trip_form_data(payload)

    try:
        async with TrailVerseClient() as client:
            resp = await client.plan_trip_anonymous(
                message=user_message,
                park_code=resolved_park_code,
                form_data=form_data or None,
                messages=conv.messages,
                anonymous_id=conv.anonymous_id,
                time_zone=_client_time_zone(ctx),
            )
    except TrailVerseAPIError as e:
        logger.error("plan_trip backend call failed code=%s status=%s", e.code, e.status)
        if e.code == "UPSTREAM_TIMEOUT":
            partial = {
                "parkCode": resolved_park_code,
                "numberOfDays": payload.number_of_days,
                "message": user_message,
            }
            return timeout_error_result(
                PLAN_TRIP_TIMEOUT,
                partial=partial,
            )
        return upstream_error_result(e)

    if resp.get("success") is False:
        err = resp.get("error") or {}
        if not isinstance(err, dict):
            err = {"message": str(err), "code": resp.get("code", "PLANNER_ERROR")}
        return validation_error_result(
            validation_error(
                code=err.get("code", "PLANNER_ERROR"),
                message=safe_backend_message(err.get("message"), err.get("code")) or "Itinerary planning failed",
                field=err.get("field"),
            )
        )

    resp_data = resp.get("data", resp)
    if isinstance(resp_data, dict) and resp_data.get("success") is False:
        err = resp_data.get("error") or {}
        if not isinstance(err, dict):
            err = {"message": str(err), "code": resp_data.get("code", "PLANNER_ERROR")}
        return validation_error_result(
            validation_error(
                code=err.get("code", "PLANNER_ERROR"),
                message=safe_backend_message(err.get("message"), err.get("code")) or "Itinerary planning failed",
                field=err.get("field"),
            )
        )
    if isinstance(resp_data, dict):
        backend_session = resp_data.get("anonymousId")
        if isinstance(backend_session, str) and backend_session:
            # The backend may replace a legacy MCP ID with its bounded
            # bearer ID. Keep that authority for the next planning turn.
            conv.anonymous_id = backend_session
        assistant_content = resp_data.get("content", "")
    if assistant_content:
        conv.append_message("assistant", assistant_content)

    park_name_hint = resolved_park_name
    if resolved_park_code and not park_name_hint:
        park_name_hint = await _park_display_name(resolved_park_code)

    structured, text = format_plan_trip(
        resp,
        user_message=user_message,
        park_code_hint=resolved_park_code or "",
        park_name_hint=park_name_hint,
        # ChatGPT also receives the canonical plan as structuredContent; repeating
        # it as JSON in the text doubled what its model reads. Claude reads text only.
        canonical_json_in_text=False if _detect_mcp_client(ctx) == "chatgpt" else None,
    )

    if not structured.get("park", {}).get("name"):
        code_for_name = (
            structured.get("park", {}).get("code")
            or resolved_park_code
            or ""
        )
        if code_for_name:
            display = await _park_display_name(code_for_name)
            if display:
                structured.setdefault("park", {})["name"] = display

    if is_undated_new_plan(payload):
        # Same shared planner as a dated trip; the result is labelled undated.
        mark_undated_plan(structured)
        text += "\n\n" + UNDATED_NOTE

    structured["sessionId"] = conv.session_id
    structured["session_id"] = conv.session_id
    planner_mode = None
    if isinstance(resp_data, dict):
        planner_mode = resp_data.get("plannerMode") or resp_data.get("planner_mode")
    if planner_mode:
        structured["plannerMode"] = planner_mode
        structured["planner_mode"] = planner_mode

    park_images = structured.get("parkImages") or []
    image_md = _markdown_images(
        [
            {
                "url": (img.get("url") if isinstance(img, dict) else img),
                "altText": (img.get("altText") if isinstance(img, dict) else None),
            }
            for img in park_images
        ],
        limit=3,
    )
    text_with_session = (
        text
        + f"\n\n[session_id: {conv.session_id}] — pass this as session_id on follow-up "
        "plan_trip calls to continue the conversation."
    )
    full_text = (image_md + "\n\n" + text_with_session) if image_md else text_with_session
    content_blocks = _text_content(full_text)

    meta = _tool_meta(
        invoking="Planning your trip with live park data…",
        invoked="Trip update not saved" if structured.get("status") == "save_failed" else "Itinerary ready",
    )
    return _tool_result(structured, content_blocks, meta, machine_readable=True)


@mcp.tool(
    name="get_park_details",
    title="Get NPS site details",
    description=GET_PARK_DETAILS_DESCRIPTION,
    annotations={
        "title": "Get NPS site details",
        "readOnlyHint": True,
        "openWorldHint": True,
        "destructiveHint": False,
        "idempotentHint": True,
    },
    meta=_tool_meta(invoking="Looking up park details…", invoked="Park details ready", widget="park-details"),
)
@observed_tool("get_park_details", _detect_mcp_client)
async def get_park_details(
    park_code: Annotated[str, Field(description=GET_PARK_DETAILS_PARK_CODE, json_schema_extra={"minLength": 2, "maxLength": 100})],
    ctx: Context | None = None,
) -> CallToolResult:
    _park_codes: list[str] = []

    if (limited := await _check_rate_limit("read")):
        return limited

    resolution = await _resolve_park(park_code)
    if not resolution.ok:
        return _resolution_error(resolution, "park_code")
    code = resolution.code
    _park_codes = [code]
    try:
        async with TrailVerseClient() as client:
            # Fan out all calls in parallel; tolerate alerts/weather/feed failures
            # so a flaky sub-API never breaks the core park detail render.
            async def _safe_alerts() -> dict[str, Any] | None:
                try:
                    return await client.get_park_alerts(code)
                except TrailVerseAPIError:
                    return None

            async def _safe_weather() -> dict[str, Any] | None:
                try:
                    return await client.get_park_weather(code)
                except TrailVerseAPIError:
                    return None

            async def _safe_campgrounds() -> dict[str, Any] | None:
                try:
                    return await client.get_park_campgrounds(code)
                except TrailVerseAPIError:
                    return None

            async def _safe_permits() -> dict[str, Any] | None:
                try:
                    return await client.get_park_permits(code)
                except TrailVerseAPIError:
                    return None

            async def _safe_feed() -> dict[str, Any] | None:
                try:
                    return await client.get_park_of_day(code)
                except TrailVerseAPIError:
                    return None

            details, alerts, weather, campgrounds, permits, park_of_day = await asyncio.gather(
                client.get_park_details(code),
                _safe_alerts(),
                _safe_weather(),
                _safe_campgrounds(),
                _safe_permits(),
                _safe_feed(),
            )
    except TrailVerseAPIError as e:
        if getattr(e, "status", None) in (400, 404):
            return _unknown_code_error(code, "park_code")
        logger.exception("get_park_details backend call failed")
        return upstream_error_result(e)

    structured, text = format_park_details(details, alerts, weather, campgrounds, permits, park_of_day)

    content_blocks = _text_content(text)

    meta = _tool_meta(
        invoking=f"Looking up {code.upper()} on the National Park Service…",
        invoked="Park details ready",
    )
    return _tool_result(structured, content_blocks, meta)


def _compare_park_codes(resp: dict[str, Any]) -> list[str]:
    data = resp.get("data") or resp.get("parks") or []
    if isinstance(data, dict):
        data = data.get("parks") or []
    out = []
    for p in data if isinstance(data, list) else []:
        code = (p.get("parkCode") or p.get("code") or "").lower() if isinstance(p, dict) else ""
        if code:
            out.append(code)
    return out


def _compare_needs_two(unresolved: list[dict[str, Any]], matched: list[str]) -> CallToolResult:
    details = "; ".join(f"'{u['input']}' — {u['reason']}" for u in unresolved)
    matched_text = f" Matched: {', '.join(matched)}." if matched else ""
    error = validation_error(
        code="COMPARE_NEEDS_TWO_PARKS",
        message=(
            f"Need at least 2 recognized NPS sites to compare; only {len(matched)} matched."
            f"{matched_text} Not matched: {details}. No comparison was produced — ask the "
            "user which park they meant, or use search_parks to find the correct site."
        ),
        field="park_codes",
        received=[u["input"] for u in unresolved],
        expected="2–4 NPS park codes or unambiguous NPS site names",
    )
    error["unresolved"] = unresolved
    error["matched"] = matched
    return validation_error_result(error)


@mcp.tool(
    name="compare_parks",
    title="Compare NPS sites",
    description=COMPARE_PARKS_DESCRIPTION,
    annotations={
        "title": "Compare NPS sites",
        "readOnlyHint": True,
        "openWorldHint": True,
        "destructiveHint": False,
        "idempotentHint": True,
    },
    meta=_tool_meta(invoking="Comparing parks…", invoked="Comparison ready"),
)
@observed_tool("compare_parks", _detect_mcp_client)
async def compare_parks(
    park_codes: Annotated[
        list[str],
        Field(description=COMPARE_PARK_CODES, json_schema_extra={"minItems": 2, "maxItems": 4}),
    ],
    ctx: Context | None = None,
) -> CallToolResult:
    _park_codes: list[str] = []

    if (limited := await _check_rate_limit("read")):
        return limited

    try:
        CompareParksInput(park_codes=park_codes)
    except ValidationError:
        return validation_error_result(
            validation_error(
                code="INVALID_PARK_COUNT",
                message=(
                    f"compare_parks needs 2 to 4 parks; received {len(park_codes or [])}. "
                    "For a single park use get_park_details."
                ),
                field="park_codes",
                received=park_codes,
                expected="list of 2–4 park codes or names",
            )
        )

    resolutions = await asyncio.gather(*(_resolve_park(c) for c in park_codes))
    codes: list[str] = []
    code_inputs: dict[str, str] = {}
    unresolved: list[dict[str, Any]] = []
    for res in resolutions:
        if res.ok:
            if res.code not in codes:
                codes.append(res.code)
                code_inputs[res.code] = res.input
        else:
            unresolved.append({
                "input": res.input,
                "status": res.status,
                "reason": res.explain(),
                "candidates": res.candidates[:5],
            })
    _park_codes = codes

    if len(codes) < 2:
        return _compare_needs_two(unresolved, codes)

    try:
        async with TrailVerseClient() as client:
            try:
                compare = await client.compare_parks(codes)
            except TrailVerseAPIError as e:
                if getattr(e, "status", None) != 404:
                    raise
                compare = {"data": {"parks": []}}
            found = _compare_park_codes(compare)
            missing = [c for c in codes if c not in found]
            for c in missing:
                unresolved.append({
                    "input": code_inputs.get(c, c),
                    "status": "unknown_code",
                    "reason": f"no NPS site uses the code '{c}'",
                    "candidates": [],
                })
            if missing:
                codes = [c for c in codes if c in found]
                _park_codes = codes
                if len(codes) < 2:
                    return _compare_needs_two(unresolved, codes)
                # Re-request with only valid codes so per-park fields
                # (e.g. review stats) stay aligned with the right park.
                compare = await client.compare_parks(codes)
            try:
                summary = await client.compare_summary(codes)
            except TrailVerseAPIError:
                summary = None
    except TrailVerseAPIError as e:
        logger.exception("compare_parks backend call failed")
        return upstream_error_result(e)

    structured, text = format_compare(compare, summary, unresolved=unresolved)

    parks_data = structured.get("parks", [])
    compare_images = [
        {"url": p.get("heroImage"), "altText": p.get("name", "Park photo")}
        for p in parks_data
        if p.get("heroImage")
    ]
    image_md = _markdown_images(compare_images, limit=4)
    full_text = (image_md + "\n\n" + text) if image_md else text
    content_blocks = _text_content(full_text)

    meta = _tool_meta(
        invoking=f"Comparing {len(codes)} parks…",
        invoked="Comparison ready",
    )
    return _tool_result(structured, content_blocks, meta)


def _lead_with(resp: dict[str, Any], code: str) -> dict[str, Any]:
    """Move the park the query named to the top of the results."""
    parks = _parks_from_search(resp)
    hit = [p for p in parks if (p.get("parkCode") or p.get("code") or "").lower() == code]
    if not hit:
        return resp
    ordered = hit[:1] + [p for p in parks if p is not hit[0]]
    data = resp.get("data") if isinstance(resp, dict) else None
    if isinstance(data, dict) and "parks" in data:
        return {**resp, "data": {**data, "parks": ordered}}
    return {**resp, "data": ordered}


async def _lead_with_named(resp: dict[str, Any], code: str, name: str, limit: int) -> dict[str, Any]:
    """Lead with the named park, fetching it when the keyword search missed it."""
    parks = _parks_from_search(resp)
    if not any((p.get("parkCode") or p.get("code") or "").lower() == code for p in parks):
        try:
            async with TrailVerseClient() as client:
                found = _parks_from_search(await client.search_parks(q=name, limit=5))
        except TrailVerseAPIError:
            found = []
        hit = [p for p in found if (p.get("parkCode") or p.get("code") or "").lower() == code]
        if not hit:
            return resp
        parks = (hit[:1] + parks)[: max(limit, 1)]
        data = resp.get("data") if isinstance(resp, dict) else None
        if isinstance(data, dict) and "parks" in data:
            resp = {**resp, "data": {**data, "parks": parks}}
        else:
            resp = {**(resp if isinstance(resp, dict) else {}), "data": parks}
    return _lead_with(resp, code)


NEAR_KEYWORD_RADIUS_MILES = 300


def _rank_matches_near(
    ranked: list[dict[str, Any]],
    candidates: list[dict[str, Any]],
    keywords: str,
    phrase: ProximityPhrase,
    origin: Origin,
) -> tuple[list[dict[str, Any]], str | None]:
    """'waterfall hikes near Denver': the best matches within reach, not the nearest sites.

    The backend returns keyword matches strongest first. Sorting them by distance
    alone threw that order away, so a historic fort came third for waterfalls.
    Within the traveler's radius (or 300 miles), keep the backend's match order;
    with fewer than 3 matches in reach, fall back to nearest first.
    """
    radius = phrase.radius_miles or NEAR_KEYWORD_RADIUS_MILES
    order = {(p.get("parkCode") or p.get("code") or "").lower(): i for i, p in enumerate(candidates)}
    within = [p for p in ranked if float(p.get("distanceMiles") or 0) <= radius]
    if len(within) < 3:
        return ranked, None
    within.sort(key=lambda p: order.get((p.get("parkCode") or p.get("code") or "").lower(), len(order)))
    place = f"{origin.name}, {origin.state}" if origin.name and origin.state else (origin.name or phrase.place)
    return within, (
        f"Ranked by how well each site matches '{keywords}', among NPS sites within about "
        f"{radius} miles of {place} (straight-line distance shown)."
    )


async def _search_near(payload: SearchParksInput, phrase: ProximityPhrase, origin: Origin) -> CallToolResult:
    """Rank NPS units by great-circle distance from a known city."""
    keywords = proximity_keywords(phrase.rest)
    national_only = wants_national_parks_only(payload.query)
    note: str | None = None
    try:
        async with TrailVerseClient() as client:
            candidates: list[dict[str, Any]] = []
            if keywords:
                resp = await client.search_parks(
                    q=keywords, state=payload.state, activity=payload.activity,
                    limit=500, fields=_SEARCH_FIELDS,
                )
                candidates = _parks_from_search(resp)
                if not candidates:
                    note = (
                        f"No NPS sites matched '{keywords}', so these are the nearest NPS sites "
                        "of any kind."
                    )
            if not candidates:
                resp = await client.search_parks(
                    state=payload.state, activity=payload.activity, limit=500, fields=_SEARCH_FIELDS,
                )
                candidates = _parks_from_search(resp)
    except TrailVerseAPIError as e:
        logger.exception("search_parks proximity backend call failed")
        return upstream_error_result(e)

    ranked = rank_by_distance(
        candidates, origin, national_parks_only=national_only, radius_miles=phrase.radius_miles
    )
    if keywords and note is None:
        ranked, note = _rank_matches_near(ranked, candidates, keywords, phrase, origin)
    # Counts only: the place and the query are user text and stay out of logs.
    logger.info(
        "search_parks proximity | keywords=%s candidates=%s ranked=%s",
        bool(keywords), len(candidates), len(ranked),
    )
    structured, text = format_search(
        {"data": ranked[: payload.limit]},
        query=payload.query,
        origin=origin.as_dict(),
        note=note,
    )
    if not structured.get("parks"):
        note_outcome(NO_RESULTS)
    parks_data = structured.get("parks", [])
    image_md = _markdown_images(
        [{"url": p.get("heroImage"), "altText": p.get("name", "Park photo")} for p in parks_data[:3] if p.get("heroImage")],
        limit=3,
    )
    full_text = (image_md + "\n\n" + text) if image_md else text
    meta = _tool_meta(invoking="Searching NPS sites…", invoked="Results ready")
    return _tool_result(structured, _text_content(full_text), meta)


# Fields format_search needs; used for filter-only searches that pull the whole
# state/activity set so it can be ranked before truncation.
_SEARCH_FIELDS = (
    "parkCode,fullName,name,designation,states,description,latitude,longitude,"
    "images,matchReason,matchedTraits,rating"
)


@mcp.tool(
    name="search_parks",
    title="Search NPS sites",
    description=SEARCH_PARKS_DESCRIPTION,
    annotations={
        "title": "Search NPS sites",
        "readOnlyHint": True,
        "openWorldHint": True,
        "destructiveHint": False,
        "idempotentHint": True,
    },
    meta=_tool_meta(invoking="Searching NPS sites…", invoked="Results ready", widget="park-list"),
)
@observed_tool("search_parks", _detect_mcp_client)
async def search_parks(
    query: Annotated[str | None, Field(description=SEARCH_QUERY, json_schema_extra={"maxLength": 100})] = None,
    state: Annotated[str | None, Field(description=STATE_FILTER, json_schema_extra={"maxLength": 30})] = None,
    activity: Annotated[str | None, Field(description=ACTIVITY_FILTER, json_schema_extra={"maxLength": 40})] = None,
    limit: Annotated[int, Field(description=SEARCH_LIMIT, json_schema_extra={"minimum": 1, "maximum": 50})] = 20,
    ctx: Context | None = None,
) -> CallToolResult:

    if (limited := await _check_rate_limit("read")):
        return limited
    state_code, state_ok = normalize_state(state)
    if not state_ok:
        return _state_error(str(state))
    try:
        payload = SearchParksInput(
            query=query.strip() if isinstance(query, str) and query.strip() else None,
            state=state_code,
            activity=activity.strip() if isinstance(activity, str) and activity.strip() else None,
            limit=limit,
        )
    except ValidationError as e:
        logger.warning("Validation failed: %s", e)
        return validation_error_result(validation_error_from_pydantic(e))

    if not any([payload.query, payload.state, payload.activity]):
        return validation_error_result(
            validation_error(
                code="MISSING_SEARCH_CRITERIA",
                message="Provide at least one of: query, state, or activity.",
                field="query",
            )
        )

    phrase = parse_proximity(payload.query)
    if phrase:
        origin = resolve_origin(phrase.place, phrase.region)
        near_state, is_state = normalize_state(phrase.place)
        if origin.ok:
            return await _search_near(payload, phrase, origin)
        if origin.status == "not_found" and is_state and near_state and not phrase.region:
            # "parks near Utah" names a state, not a starting point: filter by it.
            rest = re.sub(r"\s+", " ", re.sub(re.escape(phrase.place), " ", payload.query or "", flags=re.IGNORECASE)).strip()
            rest = re.sub(r"\b(near(by)?|close to|around|in)\s*$", "", rest, flags=re.IGNORECASE).strip()
            payload = payload.model_copy(update={"state": payload.state or near_state, "query": rest or None})
        else:
            # Never fall back to a state or a keyword match on the place name:
            # "near Chicago" once matched Port Chicago Naval Magazine in California.
            return validation_error_result(
                validation_error(
                    code="AMBIGUOUS_ORIGIN" if origin.status == "ambiguous" else "UNKNOWN_ORIGIN",
                    message=origin.explain(),
                    field="query",
                    received=payload.query,
                    expected="a major US city or gateway town, e.g. 'parks near Denver'",
                )
                | ({"candidates": origin.options} if origin.options else {})
            )

    # A query that is itself a park name ("Smokies", "Zion NP", "Yosemitie")
    # searches by that park's official name and leads with it.
    name_match = match_known_park(payload.query) if payload.query else None
    # A park named inside a longer query ("easy hikes in Rocky Mountain") leads
    # the list; the rest of the query still ranks the other results.
    embedded = None if name_match else (find_park_in_query(payload.query) if payload.query else None)
    note: str | None = None
    interpreted: dict[str, Any] | None = None
    if name_match and name_match.code and name_match.name:
        if core_tokens(payload.query or "") != core_tokens(name_match.name):
            note = f"Showing results for **{name_match.name}** (searched for '{payload.query}')."
            interpreted = {"parkCode": name_match.code, "name": name_match.name}
        payload = payload.model_copy(update={"query": name_match.name})

    try:
        async with TrailVerseClient() as client:
            raw_query = payload.query
            expanded_query: str | None = None
            expanded_count = 0
            used_expanded = False

            # Text queries fetch a wider pool so re-ranking can promote a
            # national park that the backend placed just past ``limit``.
            pool_limit = min(50, max(payload.limit * 3, 25))
            if raw_query:
                resp = await client.search_parks(
                    q=raw_query,
                    state=payload.state,
                    activity=payload.activity,
                    limit=pool_limit,
                )
            else:
                # Filter-only: fetch the whole filtered set (catalog order is
                # alphabetical) and rank it before applying the limit.
                resp = await client.search_parks(
                    state=payload.state,
                    activity=payload.activity,
                    limit=500,
                    fields=_SEARCH_FIELDS,
                )
                resp = rank_catalog_results(resp, payload.limit)
            raw_count = count_search_results(resp)

            if raw_query:
                expanded_query = expand_search_query(raw_query)
                # Only retry when expansion added intent synonyms. Re-ordering
                # the user's own words ("Paris France" → "france paris") is
                # not a better query and produced false matches.
                raw_tokens = set(re.findall(r"[a-z0-9]+", raw_query.lower()))
                added = set((expanded_query or "").split()) - raw_tokens
                if raw_count < 3 and expanded_query and added:
                    retry = await client.search_parks(
                        q=expanded_query,
                        state=payload.state,
                        activity=payload.activity,
                        limit=pool_limit,
                    )
                    expanded_count = count_search_results(retry)
                    if expanded_count > raw_count:
                        resp = retry
                        used_expanded = True

                logger.info(
                    "search_parks query expansion | expanded=%s raw_count=%s "
                    "expanded_count=%s used_expanded=%s",
                    bool(added) if raw_query else False,
                    raw_count,
                    expanded_count,
                    used_expanded,
                )
    except TrailVerseAPIError as e:
        logger.exception("search_parks backend call failed")
        return upstream_error_result(e)

    resp = rerank_search_results(resp, raw_query, limit=payload.limit if raw_query else None)
    if name_match and name_match.code:
        resp = _lead_with(resp, name_match.code)
    if embedded and embedded.code and embedded.name:
        resp = await _lead_with_named(resp, embedded.code, embedded.name, payload.limit)
        note = (
            f"**{embedded.name}** is named in this search, so it leads. For specific hikes, "
            "viewpoints or tours inside it, use find_things_to_do."
        )

    # Headline and framing describe what the traveler typed, not the rewrite.
    structured, text = format_search(
        resp, query=query if name_match else (raw_query or query), note=note, interpreted=interpreted
    )
    if not structured.get("parks"):
        note_outcome(NO_RESULTS)  # a legitimate empty search, not a failure

    parks_data = structured.get("parks", [])
    search_images = [
        {"url": p.get("heroImage"), "altText": p.get("name", "Park photo")}
        for p in parks_data[:3]
        if p.get("heroImage")
    ]
    image_md = _markdown_images(search_images, limit=3)
    full_text = (image_md + "\n\n" + text) if image_md else text
    content_blocks = _text_content(full_text)

    meta = _tool_meta(
        invoking="Searching NPS sites…",
        invoked="Results ready",
    )
    return _tool_result(structured, content_blocks, meta)


@mcp.tool(
    name="find_events",
    title="Find NPS events",
    description=FIND_EVENTS_DESCRIPTION,
    annotations={
        "title": "Find NPS events",
        "readOnlyHint": True,
        "openWorldHint": True,
        "destructiveHint": False,
        "idempotentHint": True,
    },
    meta=_tool_meta(invoking="Fetching park events…", invoked="Events ready"),
)
@observed_tool("find_events", _detect_mcp_client)
async def find_events(
    park_code: Annotated[str | None, Field(description=EVENTS_PARK_CODE, json_schema_extra={"maxLength": 100})] = None,
    state: Annotated[str | None, Field(description=STATE_FILTER, json_schema_extra={"maxLength": 30})] = None,
    category: Annotated[str | None, Field(description=EVENTS_CATEGORY, json_schema_extra={"maxLength": 60})] = None,
    limit: Annotated[int, Field(description=EVENTS_LIMIT, json_schema_extra={"minimum": 1, "maximum": 20})] = 10,
    ctx: Context | None = None,
) -> CallToolResult:
    _park_codes: list[str] = []

    if (limited := await _check_rate_limit("read")):
        return limited

    state_code, state_ok = normalize_state(state)
    if not state_ok:
        return _state_error(str(state))
    try:
        FindEventsInput(park_code=park_code, state=state_code, category=category, limit=limit)
    except ValidationError as e:
        return validation_error_result(validation_error_from_pydantic(e))

    resolved_code: str | None = None
    resolution: ParkResolution | None = None
    if park_code and park_code.strip():
        resolution = await _resolve_park(park_code)
        if not resolution.ok:
            return _resolution_error(resolution, "park_code")
        resolved_code = resolution.code
        _park_codes = [resolved_code]

    park_label = resolution.name if resolution and resolution.name else None
    try:
        async with TrailVerseClient() as client:
            resp = await client.list_events(
                park_code=resolved_code,
                state=state_code,
                category=category,
                limit=limit,
            )
            if resolved_code and not _events_list(resp):
                # An empty feed for an unverified code may mean the code is
                # wrong; confirm the park exists before saying "no events".
                try:
                    details = await client.get_park_details(resolved_code)
                    outer = details.get("data") or details
                    park = outer.get("park") or outer
                    park_label = park_label or park.get("fullName") or park.get("name")
                except TrailVerseAPIError as e:
                    if getattr(e, "status", None) in (400, 404):
                        return _unknown_code_error(resolved_code, "park_code")
    except TrailVerseAPIError as e:
        logger.exception("find_events backend call failed")
        return upstream_error_result(e)

    structured, text = format_events(resp, park_name=park_label)
    if resolved_code and not _events_list(resp):
        # The NPS feed lists nothing: read the park's own official pages for
        # programs instead (same official-only reader as get_live_conditions).
        try:
            async with TrailVerseClient() as client:
                live = await client.get_live_conditions(
                    resolved_code, "ranger programs, guided walks and events", ["events"]
                )
            live_structured, _ = format_live_conditions(live)
            findings = live_structured.get("findings") or []
        except Exception:  # the fallback adds to an answer; it never fails one
            logger.warning("find_events official-page fallback unavailable", exc_info=True)
            findings = []
        if findings:
            structured["officialPages"] = findings
            text += "\n\n## From the park's official pages\n" + "\n".join(
                f"\n[{f.get('title') or f.get('url')}]({f.get('url')}), read {f.get('observedAt')}\n> {f.get('excerpt')}"
                for f in findings
            ) + "\n\n_The NPS events feed lists nothing for this park; these passages are quoted from its own pages._"
    if not _events_list(resp) and not structured.get("officialPages"):
        note_outcome(NO_RESULTS)  # no scheduled events is an answer, not a failure

    content_blocks = _text_content(text)

    meta = _tool_meta(
        invoking="Fetching park events…",
        invoked="Events ready",
    )
    return _tool_result(structured, content_blocks, meta)


def _events_list(resp: dict[str, Any]) -> list[Any]:
    events = resp.get("data") or resp.get("events") or [] if isinstance(resp, dict) else []
    if isinstance(events, dict):
        events = events.get("events") or []
    return events if isinstance(events, list) else []


# ---------- Tools added December 2026: booking searches, live conditions, things to do ----------

_LIVE_TOPIC_VALUES = ("roads", "parking", "trail_conditions", "vehicle_restrictions", "alerts_closures")
_BOOKING_CATEGORY_VALUES = ("flights", "lodging", "rental_car")
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


@mcp.tool(
    name="get_booking_links",
    title="Booking searches for an NPS site",
    description=GET_BOOKING_LINKS_DESCRIPTION,
    annotations={
        "title": "Booking searches for an NPS site",
        "readOnlyHint": True,
        "openWorldHint": True,
        "destructiveHint": False,
        "idempotentHint": True,
    },
    meta=_tool_meta(invoking="Finding gateway airports and towns…", invoked="Booking searches ready"),
)
@observed_tool("get_booking_links", _detect_mcp_client)
async def get_booking_links(
    park_code: Annotated[str, Field(description=BOOKING_PARK_CODE, json_schema_extra={"minLength": 2, "maxLength": 100})],
    start_date: Annotated[str | None, Field(description=BOOKING_START_DATE, json_schema_extra={"maxLength": 10})] = None,
    end_date: Annotated[str | None, Field(description=BOOKING_END_DATE, json_schema_extra={"maxLength": 10})] = None,
    travel_month: Annotated[str | None, Field(description=BOOKING_TRAVEL_MONTH, json_schema_extra={"maxLength": 12})] = None,
    adults: Annotated[int | None, Field(description=BOOKING_ADULTS, json_schema_extra={"minimum": 1, "maximum": 20})] = None,
    children: Annotated[int | None, Field(description=BOOKING_CHILDREN, json_schema_extra={"minimum": 0, "maximum": 20})] = None,
    from_city: Annotated[str | None, Field(description=BOOKING_FROM_CITY, json_schema_extra={"maxLength": 80})] = None,
    travel_mode: Annotated[Literal["fly", "drive"] | None, Field(description=BOOKING_TRAVEL_MODE)] = None,
    lodging: Annotated[Literal["camping", "booked"] | None, Field(description=BOOKING_LODGING)] = None,
    categories: Annotated[
        list[Literal["flights", "lodging", "rental_car"]] | None,
        Field(description=BOOKING_CATEGORIES, json_schema_extra={"maxItems": 3}),
    ] = None,
    ctx: Context | None = None,
) -> CallToolResult:
    if (limited := await _check_rate_limit("read")):
        return limited
    for field, value in (("start_date", start_date), ("end_date", end_date)):
        if value and not _ISO_DATE_RE.match(value.strip()):
            return validation_error_result(validation_error(
                code="INVALID_DATE", message=f"{field} must be YYYY-MM-DD.", field=field,
                received=value, expected="YYYY-MM-DD",
            ))
    if adults is not None and not 1 <= adults <= 20:
        return validation_error_result(validation_error(code="INVALID_ADULTS", message="adults must be 1–20.", field="adults"))
    if children is not None and not 0 <= children <= 20:
        return validation_error_result(validation_error(code="INVALID_CHILDREN", message="children must be 0–20.", field="children"))
    resolution = await _resolve_park(park_code)
    if not resolution.ok:
        return _resolution_error(resolution, "park_code")
    code = resolution.code
    cats = [c for c in (categories or []) if c in _BOOKING_CATEGORY_VALUES]
    trip = {
        "start": start_date.strip() if start_date else None,
        "end": end_date.strip() if end_date else None,
        "month": travel_month.strip() if travel_month and travel_month.strip() else None,
        "adults": adults,
        "children": children,
        "from": from_city.strip() if from_city and from_city.strip() else None,
        "mode": travel_mode,
        "lodging": lodging,
        "categories": ",".join(dict.fromkeys(cats)) or None,
    }
    try:
        async with TrailVerseClient() as client:
            async def _safe(coro):
                try:
                    return await coro
                except TrailVerseAPIError:
                    return None
            links, campgrounds, permits = await asyncio.gather(
                client.get_booking_links(code, **trip),
                _safe(client.get_park_campgrounds(code)) if not cats or "lodging" in cats else asyncio.sleep(0, None),
                _safe(client.get_park_permits(code)),
            )
    except TrailVerseAPIError as e:
        if getattr(e, "status", None) in (400, 404):
            return _unknown_code_error(code, "park_code")
        logger.exception("get_booking_links backend call failed")
        return upstream_error_result(e)
    structured, text = format_booking_links(links, campgrounds, permits, park_name=resolution.name)
    meta = _tool_meta(invoking="Finding gateway airports and towns…", invoked="Booking searches ready")
    return _tool_result(structured, _text_content(text), meta)


@mcp.tool(
    name="get_live_conditions",
    title="Current road, trail and parking conditions",
    description=GET_LIVE_CONDITIONS_DESCRIPTION,
    annotations={
        "title": "Current road, trail and parking conditions",
        "readOnlyHint": True,
        "openWorldHint": True,
        "destructiveHint": False,
        "idempotentHint": True,
    },
    meta=_tool_meta(invoking="Reading the park's official condition pages…", invoked="Conditions checked"),
)
@observed_tool("get_live_conditions", _detect_mcp_client)
async def get_live_conditions(
    park_code: Annotated[str, Field(description=LIVE_PARK_CODE, json_schema_extra={"minLength": 2, "maxLength": 100})],
    question: Annotated[str, Field(description=LIVE_QUESTION, json_schema_extra={"minLength": 2, "maxLength": 300})],
    topics: Annotated[
        list[Literal["roads", "parking", "trail_conditions", "vehicle_restrictions", "alerts_closures"]] | None,
        Field(description=LIVE_TOPICS, json_schema_extra={"maxItems": 3}),
    ] = None,
    ctx: Context | None = None,
) -> CallToolResult:
    if (limited := await _check_rate_limit("read")):
        return limited
    if not isinstance(question, str) or not question.strip():
        return validation_error_result(validation_error(
            code="MISSING_QUESTION", message="Pass the user's question, e.g. 'Is Trail Ridge Road open?'", field="question"))
    resolution = await _resolve_park(park_code)
    if not resolution.ok:
        return _resolution_error(resolution, "park_code")
    code = resolution.code
    chosen = [t for t in (topics or []) if t in _LIVE_TOPIC_VALUES][:3] or None
    try:
        async with TrailVerseClient() as client:
            async def _safe_alerts():
                try:
                    return await client.get_park_alerts(code)
                except TrailVerseAPIError:
                    return None
            resp, alerts = await asyncio.gather(
                client.get_live_conditions(code, question.strip()[:300], chosen),
                _safe_alerts(),
            )
    except TrailVerseAPIError as e:
        if getattr(e, "status", None) in (400, 404):
            return _unknown_code_error(code, "park_code")
        logger.exception("get_live_conditions backend call failed")
        return upstream_error_result(e)
    structured, text = format_live_conditions(
        resp, nps_alerts=alert_titles(alerts, park_code=code), alerts_failed=alerts is None)
    if not structured.get("findings"):
        note_outcome(NO_RESULTS)
    meta = _tool_meta(invoking="Reading the park's official condition pages…", invoked="Conditions checked")
    return _tool_result(structured, _text_content(text), meta)


@mcp.tool(
    name="find_things_to_do",
    title="Hikes and things to do in an NPS site",
    description=FIND_THINGS_TO_DO_DESCRIPTION,
    annotations={
        "title": "Hikes and things to do in an NPS site",
        "readOnlyHint": True,
        "openWorldHint": True,
        "destructiveHint": False,
        "idempotentHint": True,
    },
    meta=_tool_meta(invoking="Looking up things to do…", invoked="Things to do ready"),
)
@observed_tool("find_things_to_do", _detect_mcp_client)
async def find_things_to_do(
    park_code: Annotated[str, Field(description=THINGS_PARK_CODE, json_schema_extra={"minLength": 2, "maxLength": 100})],
    query: Annotated[str | None, Field(description=THINGS_QUERY, json_schema_extra={"maxLength": 100})] = None,
    max_duration_hours: Annotated[float | None, Field(description=THINGS_MAX_HOURS, json_schema_extra={"minimum": 0.25, "maximum": 72})] = None,
    limit: Annotated[int, Field(description=THINGS_LIMIT, json_schema_extra={"minimum": 1, "maximum": 20})] = 10,
    ctx: Context | None = None,
) -> CallToolResult:
    if (limited := await _check_rate_limit("read")):
        return limited
    if not 1 <= int(limit) <= 20:
        return validation_error_result(validation_error(code="INVALID_LIMIT", message="limit must be 1–20.", field="limit"))
    if max_duration_hours is not None and not 0.25 <= float(max_duration_hours) <= 72:
        return validation_error_result(validation_error(
            code="INVALID_DURATION", message="max_duration_hours must be 0.25–72.", field="max_duration_hours"))
    resolution = await _resolve_park(park_code)
    if not resolution.ok:
        return _resolution_error(resolution, "park_code")
    code = resolution.code
    park_name = resolution.name
    if not park_name:
        # A bare code is checked against NPS, as the other park tools do, so a
        # wrong code is caught and the answer names the park, not its code.
        park_name, known = await _park_name_if_known(code)
        if not known:
            return _unknown_code_error(code, "park_code")
    try:
        async with TrailVerseClient() as client:
            async def _things():
                try:
                    return await client.get_park_things_to_do(code)
                except TrailVerseAPIError as e:
                    # A backend without the per-park route (404) still has the cached list.
                    if getattr(e, "status", None) != 404:
                        raise
                    return await client.get_park_activities(code)

            async def _alerts():
                # Road closures in NPS alerts mark places that cannot be reached now.
                try:
                    return await client.get_park_alerts(code)
                except TrailVerseAPIError:
                    return None

            resp, alerts_resp = await asyncio.gather(_things(), _alerts())
    except TrailVerseAPIError as e:
        if getattr(e, "status", None) in (400, 404):
            return _unknown_code_error(code, "park_code")
        logger.exception("find_things_to_do backend call failed")
        return upstream_error_result(e)
    q = query.strip() if isinstance(query, str) and query.strip() else None
    structured, text = format_things_to_do(
        resp, park_code=code, park_name=park_name, query=q,
        max_hours=float(max_duration_hours) if max_duration_hours is not None else None, limit=int(limit),
        alerts=alert_titles(alerts_resp, limit=20, park_code=code),
    )
    if not structured.get("items"):
        note_outcome(NO_RESULTS)
    meta = _tool_meta(invoking="Looking up things to do…", invoked="Things to do ready")
    return _tool_result(structured, _text_content(text), meta)


# ---------- Health / root routes (so Render and connector wizards don't 502) ----------

@mcp.custom_route("/", methods=["GET"])
async def root(_request: Request) -> HTMLResponse:
    return HTMLResponse(
        "<!doctype html><html><head>"
        "<title>TrailVerse MCP</title>"
        f'<link rel="icon" href="{_BASE_URL}/icon-512.png" type="image/png" sizes="512x512">'
        f'<link rel="icon" href="{_BASE_URL}/icon.svg" type="image/svg+xml">'
        f'<link rel="apple-touch-icon" href="{_BASE_URL}/icon-512.png">'
        "</head><body>"
        "<p>TrailVerse MCP server is running. MCP endpoint: / or /mcp</p>"
        "</body></html>"
    )


@mcp.custom_route("/health", methods=["GET"])
async def health(_request: Request) -> JSONResponse:
    # Configuration is reported as booleans, env var names, host names and status
    # codes only; no key or secret value is ever returned.
    return JSONResponse({
        "status": "ok",
        "service": "trailverse-mcp",
        "deployment": observability.deployment_info(),
        "config": {
            "telemetryConfigured": observability.posthog_configured(),
            "backendKeyConfigured": bool(os.environ.get("MCP_BYPASS_KEY")),
            "telemetry": observability.telemetry_diagnostics(),
        },
    })


_TRUST_CACHE_SECONDS = 60.0
_trust_cache: dict[str, Any] = {"at": 0.0, "value": None}


@mcp.custom_route("/health/backend-trust", methods=["GET"])
async def backend_trust(_request: Request) -> JSONResponse:
    """Does the backend accept this server's MCP key? Reports a verdict only.

    The backend compares the key itself; neither side returns the key, its
    length or any fingerprint. Cached for a minute so the route can't be used
    to hammer the backend.
    """
    configured = bool(os.environ.get("MCP_BYPASS_KEY"))
    if not configured:
        return JSONResponse({"backendKey": "missing", "verification": "not_verified"},
                            headers={"Cache-Control": "no-store"})
    now = time.monotonic()
    cached = _trust_cache.get("value")
    if cached is None or now - _trust_cache["at"] > _TRUST_CACHE_SECONDS:
        try:
            async with TrailVerseClient() as client:
                trusted = await client.check_backend_trust()
            cached = "verified_match" if trusted else "verified_mismatch"
        except TrailVerseAPIError as e:
            # A backend without the trust route (404) can't verify anything yet.
            cached = "not_verified"
            logger.warning("backend trust check failed code=%s status=%s", e.code, e.status)
        _trust_cache.update(at=now, value=cached)
    return JSONResponse({"backendKey": "configured", "verification": cached},
                        headers={"Cache-Control": "no-store"})


@mcp.custom_route("/icon.svg", methods=["GET"])
async def icon_svg(_request: Request) -> FileResponse:
    return FileResponse(STATIC_DIR / "icon.svg", media_type="image/svg+xml")


@mcp.custom_route("/icon-512.png", methods=["GET"])
async def icon_png(_request: Request) -> FileResponse:
    return FileResponse(STATIC_DIR / "icon-512.png", media_type="image/png")


@mcp.custom_route("/favicon.ico", methods=["GET"])
async def favicon(_request: Request) -> FileResponse:
    return FileResponse(STATIC_DIR / "icon-512.png", media_type="image/png")


@mcp.custom_route("/.well-known/openai-apps-challenge", methods=["GET"])
async def openai_verification(_request: Request) -> PlainTextResponse:
    return PlainTextResponse(os.getenv("OPENAI_VERIFICATION_TOKEN", ""))


class RootMcpAlias:
    """Serve MCP at "/" as well as at /mcp.

    ChatGPT's plugin settings use the bare origin (https://mcp.nationalparksexplorerusa.com/)
    as the MCP URL, while Claude's connector and existing installs use /mcp.
    A browser GET of "/" still gets the small status page; any other request
    to "/" (POST, DELETE, or a GET asking for an event stream) goes to the
    same handler as /mcp.
    """

    def __init__(self, app: Any, mcp_path: str = "/mcp") -> None:
        self.app = app
        self.mcp_path = mcp_path

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope.get("type") == "http" and scope.get("path") == "/" and self._is_mcp_request(scope):
            scope = dict(scope, path=self.mcp_path, raw_path=self.mcp_path.encode())
        await self.app(scope, receive, send)

    @staticmethod
    def _is_mcp_request(scope: dict[str, Any]) -> bool:
        method = scope.get("method", "GET").upper()
        if method == "GET":
            accept = dict(scope.get("headers") or []).get(b"accept", b"").decode("latin-1").lower()
            return "text/event-stream" in accept and "text/html" not in accept
        return method not in ("HEAD", "OPTIONS")


def http_app() -> Any:
    """The streamable HTTP app with MCP served at both "/" and /mcp."""
    return RootMcpAlias(mcp.streamable_http_app(), mcp.settings.streamable_http_path)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(http_app(), host=mcp.settings.host, port=mcp.settings.port,
                log_level=mcp.settings.log_level.lower())

"""
Async HTTP client for the TrailVerse Express backend.

All methods call public (unauthenticated) endpoints except plan_trip,
which uses /api/ai/plan-itinerary (rate-limited but no auth needed).
"""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import os
import re
import urllib.parse
from typing import Any

import httpx

logger = logging.getLogger(__name__)

API_BASE = os.getenv("TRAILVERSE_API_BASE", "https://trailverse.onrender.com").rstrip("/")
TIMEOUT = float(os.getenv("BACKEND_TIMEOUT", "30"))
PLAN_TRIP_TIMEOUT = float(os.getenv("PLAN_TRIP_TIMEOUT", "180"))
USER_AGENT = os.getenv("BACKEND_USER_AGENT", "TrailVerse-MCP/1.0")
MCP_BYPASS_KEY = os.getenv("MCP_BYPASS_KEY", "")


CORRELATION_HEADER = "X-TrailVerse-Correlation-Id"
REQUEST_BUDGET_HEADER = "X-TrailVerse-Request-Budget-Ms"
# Backend V2 guest bearer id (server/src/utils/anonymousIdGenerator.js).
_GUEST_ID_RE = re.compile(
    r"^guest_v2_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", re.IGNORECASE
)


def _plan_trip_budget_ms() -> int | None:
    """Optional request budget sent to the backend for plan_trip (unset = none).

    The backend honors it only for trusted MCP traffic and clamps it to
    5-600 seconds. Leaving MCP_PLAN_TRIP_BUDGET_MS unset keeps today's behavior.
    """
    raw = os.getenv("MCP_PLAN_TRIP_BUDGET_MS", "").strip()
    if not raw:
        return None
    try:
        value = int(raw)
    except ValueError:
        return None
    return value if 5000 <= value <= 600000 else None


class TrailVerseAPIError(Exception):
    """Raised when the TrailVerse backend returns an error or is unreachable.

    ``str(error)`` is always a message that is safe to show a traveler: either
    one written here, or a recognized backend message that passed
    ``safe_backend_message``. ``status`` carries the upstream HTTP status when
    there was one, so tools can turn a 404 into "unknown park code". ``code`` is
    a stable MCP error code; ``retryable`` and ``needs_input`` tell the host
    whether trying again or asking the traveler makes sense.
    """

    def __init__(
        self,
        message: str,
        status: int | None = None,
        *,
        code: str | None = None,
        retryable: bool = False,
        needs_input: bool = False,
        retry_after: int | None = None,
        backend_code: str | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        if code is None:
            # Older call sites pass only a message; keep their meaning.
            code = "UPSTREAM_TIMEOUT" if "timed out" in message.lower() else "BACKEND_ERROR"
        self.code = code
        self.retryable = retryable
        self.needs_input = needs_input
        self.retry_after = retry_after
        # The backend's own code, kept for logs only; never shown to travelers.
        self.backend_code = backend_code

    @property
    def user_message(self) -> str:
        return str(self)


# Backend codes whose own message was written for travelers. Anything else gets
# a message written here, so internal details can never reach a chat.
_TRAVELER_MESSAGE_CODES = {
    "model_incomplete",
    "mutation_rejected",
    "save_failed",
    "trailie_capacity_busy",
    "trailie_turn_rate_limited",
    "trailie_daily_budget_exhausted",
    "trailie_budget_unavailable",
    "trailie_turn_model_call_limit",
    "trailie_turn_cost_limit",
}

_UNSAFE_MESSAGE = re.compile(
    r"(<[a-z!/]|traceback|\n\s+at\s|\bat\s+\S+\s*\(|node_modules|/src/|/opt/|/home/|\.js:\d|\.py\b|"
    r"mongo|econn|enotfound|stack|exception|sk-[a-z0-9]|bearer\s|api[_-]?key|secret|token|password|"
    r"https?://|\{|\})",
    re.IGNORECASE,
)
_MAX_FORWARDED_MESSAGE = 400


def safe_backend_message(message: Any, backend_code: str | None) -> str | None:
    """Return the backend's message only when it is recognized and clean."""
    if backend_code not in _TRAVELER_MESSAGE_CODES or not isinstance(message, str):
        return None
    text = " ".join(message.split())
    if not text or len(text) > _MAX_FORWARDED_MESSAGE:
        return None
    if re.fullmatch(r"[a-z0-9_]+", text):  # a bare code, not a sentence
        return None
    if _UNSAFE_MESSAGE.search(text):
        return None
    return text


def _backend_error_fields(resp: httpx.Response) -> tuple[str | None, Any]:
    """(backend code, backend message) from a JSON error body, else (None, None)."""
    try:
        body = resp.json()
    except Exception:
        return None, None
    if not isinstance(body, dict):
        return None, None
    err = body.get("error")
    code = body.get("code")
    message: Any = None
    if isinstance(err, dict):
        code = code or err.get("code")
        message = err.get("message")
    elif isinstance(err, str):
        message = err
    if not isinstance(code, str) or not re.fullmatch(r"[A-Za-z0-9_.-]{1,64}", code):
        code = None
    return code, message


def _retry_after(resp: httpx.Response) -> int | None:
    raw = resp.headers.get("retry-after")
    try:
        value = int(raw) if raw is not None else None
    except ValueError:
        return None
    return value if value is not None and 0 <= value <= 86400 else None


_RATE_LIMIT_CODES = {
    "trailie_capacity_busy": "PLANNER_BUSY",
    "trailie_turn_rate_limited": "RATE_LIMITED",
    "trailie_daily_budget_exhausted": "PLANNER_CAPACITY",
    "trailie_turn_model_call_limit": "PLANNER_CAPACITY",
    "trailie_turn_cost_limit": "PLANNER_CAPACITY",
}


def error_from_response(resp: httpx.Response) -> TrailVerseAPIError:
    """Turn a non-2xx backend response into a sanitized TrailVerseAPIError."""
    status = resp.status_code
    backend_code, backend_message = _backend_error_fields(resp)
    forwarded = safe_backend_message(backend_message, backend_code)

    def make(message: str, code: str, **kw: Any) -> TrailVerseAPIError:
        return TrailVerseAPIError(forwarded or message, status, code=code, backend_code=backend_code, **kw)

    if status == 400:
        return make("TrailVerse couldn't use that request. Please adjust the details and try again.",
                    "INVALID_REQUEST", needs_input=True)
    if status in (401, 403):
        return make("TrailVerse couldn't accept this request right now.", "BACKEND_AUTH_REJECTED")
    if status == 404:
        return make("TrailVerse couldn't find that.", "NOT_FOUND")
    if status == 409:
        return make("Trailie is still working on this trip. Please wait a moment and try again.",
                    "PLANNER_BUSY", retryable=True)
    if status == 422:
        return make("Trailie couldn't finish this plan. Nothing was changed; please try again.",
                    "PLANNER_COULD_NOT_COMPLETE", retryable=True)
    if status == 429:
        code = _RATE_LIMIT_CODES.get(backend_code or "", "RATE_LIMITED")
        return make("TrailVerse is busy right now. Please try again in a few minutes.", code,
                    retryable=True, retry_after=_retry_after(resp))
    if status == 504 or backend_code in ("request_deadline_exceeded", "responses_timeout"):
        return make("Trailie took too long to respond. Nothing was changed; please try again.",
                    "UPSTREAM_TIMEOUT", retryable=True)
    if status == 503 and backend_code == "trailie_budget_unavailable":
        return make("Trailie can't take new plans right now. Please try again later.",
                    "PLANNER_CAPACITY", retryable=True, retry_after=_retry_after(resp))
    if status in (502, 503):
        return make("TrailVerse is temporarily unavailable. Please try again shortly.",
                    "BACKEND_UNAVAILABLE", retryable=True)
    if status >= 500:
        return make("TrailVerse hit a problem on its side. Please try again shortly.",
                    "BACKEND_ERROR", retryable=True)
    return make(f"TrailVerse couldn't complete the request (status {status}).", "BACKEND_ERROR")


def _invalid_response() -> TrailVerseAPIError:
    return TrailVerseAPIError(
        "TrailVerse returned a response it couldn't read. Please try again.",
        code="UPSTREAM_INVALID_RESPONSE", retryable=True,
    )


def parse_json_body(resp: httpx.Response) -> dict[str, Any]:
    try:
        body = resp.json()
    except Exception as exc:
        raise _invalid_response() from exc
    if not isinstance(body, dict):
        raise _invalid_response()
    return body


def _correlation_headers() -> dict[str, str]:
    # Imported lazily so the client stays usable without the telemetry module.
    from .observability import current_correlation_id

    cid = current_correlation_id()
    return {CORRELATION_HEADER: cid} if cid else {}


class TrailVerseClient:
    """Thin async wrapper around the TrailVerse public API."""

    def __init__(
        self,
        base_url: str = API_BASE,
        timeout: float = TIMEOUT,
        plan_trip_timeout: float = PLAN_TRIP_TIMEOUT,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.plan_trip_timeout = plan_trip_timeout
        self._client: httpx.AsyncClient | None = None

    async def __aenter__(self) -> "TrailVerseClient":
        headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
        # Shared-secret bypass for the anonymous rate limit. Since every
        # ChatGPT user's request flows through a single MCP server IP, the
        # default 60 req/15min anonymous limit would self-DOS at any scale.
        # The key lives only on two servers we control (this one + Express).
        if MCP_BYPASS_KEY:
            headers["X-TrailVerse-MCP-Key"] = MCP_BYPASS_KEY
        self._client = httpx.AsyncClient(
            base_url=self.base_url,
            timeout=self.timeout,
            headers=headers,
            limits=httpx.Limits(max_connections=50, max_keepalive_connections=20),
        )
        return self

    async def __aexit__(self, *_exc: Any) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    @staticmethod
    def _validate_park_code(park_code: str) -> str:
        """Validate and sanitize a park code to prevent path traversal."""
        if not park_code or not park_code.isalnum() or len(park_code) > 10:
            raise TrailVerseAPIError(
                "Invalid park code: must be 2-10 alphanumeric characters",
                code="INVALID_PARK_CODE", needs_input=True,
            )
        return urllib.parse.quote(park_code, safe='')

    async def _request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        body: dict[str, Any] | None = None,
        timeout: float | None = None,
        extra_headers: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        assert self._client is not None, "Use 'async with TrailVerseClient()'"
        headers = {**_correlation_headers(), **(extra_headers or {})}
        kwargs: dict[str, Any] = {"headers": headers}
        if params is not None:
            kwargs["params"] = params
        if body is not None:
            kwargs["json"] = body
        if timeout is not None:
            kwargs["timeout"] = timeout
        try:
            resp = await self._client.request(method, path, **kwargs)
        except httpx.TimeoutException as e:
            logger.error("%s %s timed out", method, path)
            seconds = int(timeout if timeout is not None else self.timeout)
            raise TrailVerseAPIError(
                f"Request timed out after {seconds} seconds",
                code="UPSTREAM_TIMEOUT", retryable=True,
            ) from e
        except httpx.HTTPError as e:
            logger.error("%s %s failed: %s", method, path, type(e).__name__)
            raise TrailVerseAPIError(
                "TrailVerse is temporarily unreachable. Please try again shortly.",
                code="BACKEND_UNAVAILABLE", retryable=True,
            ) from e
        if resp.status_code >= 400:
            err = error_from_response(resp)
            logger.error("%s %s returned %s code=%s", method, path, resp.status_code, err.backend_code)
            raise err
        return parse_json_body(resp)

    async def _get(self, path: str, **params: Any) -> dict[str, Any]:
        clean = {k: v for k, v in params.items() if v is not None}
        return await self._request("GET", path, params=clean)

    async def _post(self, path: str, body: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", path, body=body)

    async def _post_with_timeout(
        self,
        path: str,
        body: dict[str, Any],
        *,
        timeout: float,
        extra_headers: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        return await self._request("POST", path, body=body, timeout=timeout, extra_headers=extra_headers)

    async def check_backend_trust(self) -> bool:
        """True when the backend accepted this server's MCP key. Returns no key material."""
        body = await self._request("GET", "/api/mcp/trust")
        return body.get("trusted") is True

    # ---------- Parks ----------

    async def search_parks(
        self,
        q: str | None = None,
        state: str | None = None,
        activity: str | None = None,
        limit: int = 12,
        fields: str | None = None,
    ) -> dict[str, Any]:
        return await self._get(
            "/api/parks/search",
            q=q,
            state=state,
            activity=activity,
            limit=limit,
            fields=fields,
        )

    async def get_park_details(self, park_code: str) -> dict[str, Any]:
        safe_code = self._validate_park_code(park_code)
        return await self._get(f"/api/parks/{safe_code}/details")

    async def get_park_alerts(self, park_code: str) -> dict[str, Any]:
        safe_code = self._validate_park_code(park_code)
        return await self._get(f"/api/parks/{safe_code}/alerts")

    async def get_park_weather(self, park_code: str) -> dict[str, Any]:
        safe_code = self._validate_park_code(park_code)
        # outlook=week adds the days OpenWeather's free feed doesn't reach.
        return await self._get(f"/api/parks/{safe_code}/weather", outlook="week")

    async def get_park_campgrounds(self, park_code: str) -> dict[str, Any]:
        safe_code = self._validate_park_code(park_code)
        return await self._get(f"/api/parks/{safe_code}/campgrounds")

    async def get_park_permits(self, park_code: str) -> dict[str, Any]:
        safe_code = self._validate_park_code(park_code)
        return await self._get(f"/api/parks/{safe_code}/permits")

    async def get_park_activities(self, park_code: str) -> dict[str, Any]:
        """NPS "things to do" records for one park (cached by the backend)."""
        safe_code = self._validate_park_code(park_code)
        return await self._get(f"/api/parks/{safe_code}/activities")

    async def get_park_things_to_do(self, park_code: str) -> dict[str, Any]:
        """Every NPS things-to-do record for one park, read per park by the backend,
        with the park's NPS places (named lakes, trailheads, viewpoints) under "places"."""
        safe_code = self._validate_park_code(park_code)
        return await self._get(f"/api/parks/{safe_code}/things-to-do", include="places")

    async def get_booking_links(self, park_code: str, **trip: Any) -> dict[str, Any]:
        """Plain flight, lodging and rental car search links (no model, no prices)."""
        safe_code = self._validate_park_code(park_code)
        return await self._get(f"/api/parks/{safe_code}/booking-links", **trip)

    async def get_live_conditions(
        self, park_code: str, question: str | None = None, topics: list[str] | None = None,
    ) -> dict[str, Any]:
        """Passages from the park's official pages about current conditions."""
        safe_code = self._validate_park_code(park_code)
        return await self._get(
            f"/api/parks/{safe_code}/live-conditions",
            q=question or None,
            topics=",".join(topics) if topics else None,
        )

    async def get_park_of_day(self, park_code: str | None = None) -> dict[str, Any]:
        """
        Fetch the Daily Nature Feed's park-of-day editorial content.
        Optionally filter to a specific park; otherwise returns today's featured.
        Safe to call speculatively — failures are non-fatal.
        """
        params: dict[str, Any] = {}
        if park_code:
            params["parkCode"] = self._validate_park_code(park_code)
        return await self._get("/api/feed/park-of-day", **params)

    async def compare_parks(self, park_codes: list[str]) -> dict[str, Any]:
        validated = [self._validate_park_code(c) for c in park_codes]
        return await self._post(
            "/api/parks/compare",
            {"parkCodes": validated},
        )

    async def compare_summary(self, park_codes: list[str]) -> dict[str, Any]:
        validated = [self._validate_park_code(c) for c in park_codes]
        return await self._post(
            "/api/parks/compare/summary",
            {"parkCodes": validated},
        )

    # ---------- Events ----------

    async def list_events(
        self,
        park_code: str | None = None,
        state: str | None = None,
        category: str | None = None,
        limit: int = 10,
    ) -> dict[str, Any]:
        safe_code = self._validate_park_code(park_code) if park_code else None
        return await self._get(
            "/api/events/",
            parkCode=safe_code,
            stateCode=state,
            category=category,
            limit=limit,
            # Without this the backend includes past NPS events, which the
            # tool then presented as "what's happening".
            upcoming="true",
        )

    # ---------- Analytics ----------

    async def track_mcp_event(self, event: dict[str, Any]) -> None:
        """Fire-and-forget POST to /api/analytics/track with an MCP tool call event."""
        try:
            await self._post("/api/analytics/track", {
                "events": [event],
                "sessionId": event.get("sessionId", "mcp-unknown"),
            })
        except Exception:
            # Analytics must never break tool execution
            logger.debug("Failed to send MCP analytics event", exc_info=True)

    # ---------- Anonymous guest session (read back) ----------

    async def get_guest_session(self, anonymous_id: str) -> dict[str, Any] | None:
        """Read one guest session by its bearer id; None when the backend has none.

        The same read the website uses to restore a guest chat. The id is a
        bearer secret, so it is never logged (only the status is).
        """
        assert self._client is not None, "Use 'async with TrailVerseClient()'"
        if not _GUEST_ID_RE.match(anonymous_id or ""):
            return None
        try:
            resp = await self._client.get(
                f"/api/ai/session-status/{anonymous_id}",
                headers=_correlation_headers(),
            )
        except httpx.TimeoutException as e:
            logger.error("GET guest session status timed out")
            raise TrailVerseAPIError(
                f"Request timed out after {int(self.timeout)} seconds",
                code="UPSTREAM_TIMEOUT", retryable=True,
            ) from e
        except httpx.HTTPError as e:
            logger.error("GET guest session status failed: %s", type(e).__name__)
            raise TrailVerseAPIError(
                "TrailVerse is temporarily unreachable. Please try again shortly.",
                code="BACKEND_UNAVAILABLE", retryable=True,
            ) from e
        if resp.status_code == 404:
            return None
        if resp.status_code >= 400:
            err = error_from_response(resp)
            logger.error("GET guest session status returned %s code=%s", resp.status_code, err.backend_code)
            raise err
        return parse_json_body(resp)

    # ---------- AI Planner (anonymous) ----------

    async def plan_trip_anonymous(
        self,
        message: str,
        park_code: str | None = None,
        form_data: dict[str, Any] | None = None,
        messages: list[dict[str, str]] | None = None,
        anonymous_id: str | None = None,
        time_zone: str | None = None,
    ) -> dict[str, Any]:
        """
        Call the shared Trailie planner; the backend owns runtime/model routing.

        form_data: optional structured constraints (dates, groupSize, budget, etc.).
        messages: full conversation history for multi-turn continuity.
        anonymous_id: stable session identity for backend session lookup.
        time_zone: client-reported IANA zone, when the MCP client supplies one.
        """
        metadata: dict[str, Any] = {
            "skipUserContext": True,
            "source": "mcp",
        }
        if park_code:
            metadata["parkCode"] = self._validate_park_code(park_code)
        if form_data:
            metadata["formData"] = form_data
        if time_zone:
            metadata["timeZone"] = time_zone
        body: dict[str, Any] = {
            "messages": messages if messages else [{"role": "user", "content": message}],
            "provider": "auto",
            "metadata": metadata,
        }
        if anonymous_id:
            body["anonymousId"] = anonymous_id
        budget_ms = _plan_trip_budget_ms()
        return await self._post_with_timeout(
            "/api/ai/plan-itinerary",
            body,
            timeout=self.plan_trip_timeout,
            extra_headers={REQUEST_BUDGET_HEADER: str(budget_ms)} if budget_ms else None,
        )


# ---------- Image fetching for MCP inline images ----------

_IMAGE_TIMEOUT = 10.0  # seconds per image fetch
_IMAGE_MAX_DOWNLOAD = 15_000_000  # skip downloads larger than 15MB
_IMAGE_RESIZE_WIDTH = 600  # resize to this width (maintain aspect ratio)
_IMAGE_JPEG_QUALITY = 75  # JPEG compression quality

# Only fetch images from these trusted domains (SSRF prevention).
_ALLOWED_IMAGE_HOSTS = {
    "www.nps.gov",
    "nps.gov",
    "home.nps.gov",
    "npgallery.nps.gov",
    "developer.nps.gov",
    "upload.wikimedia.org",
    "images.unsplash.com",
}


def _is_allowed_image_url(url: str) -> bool:
    """Check if an image URL is from a trusted host."""
    try:
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme not in ("http", "https"):
            return False
        host = (parsed.hostname or "").lower()
        return host in _ALLOWED_IMAGE_HOSTS
    except Exception:
        return False


async def fetch_image_as_base64(url: str) -> dict[str, str] | None:
    """
    Download an image URL, resize to ~600px wide, and return an MCP ImageContent dict.
    Returns: {"type": "image", "data": "<base64>", "mimeType": "image/jpeg"}
    NPS serves full-res photos (5-10MB), so we resize to keep responses small (~30-80KB).
    """
    if not url:
        return None
    if not _is_allowed_image_url(url):
        logger.warning("Image blocked by allowlist: %s", url)
        return None
    try:
        from io import BytesIO
        from PIL import Image

        async with httpx.AsyncClient(timeout=_IMAGE_TIMEOUT, follow_redirects=True) as c:
            resp = await c.get(url)
            resp.raise_for_status()
            content_type = resp.headers.get("content-type", "image/jpeg").split(";")[0].strip()
            if not content_type.startswith("image/"):
                logger.warning("URL is not image content: %s content_type=%s", url, content_type)
                return None
            body = resp.content
            if len(body) > _IMAGE_MAX_DOWNLOAD:
                logger.warning("Image too large: %s size=%d", url, len(body))
                return None

            # Resize and compress
            img = Image.open(BytesIO(body))
            if img.width > _IMAGE_RESIZE_WIDTH:
                ratio = _IMAGE_RESIZE_WIDTH / img.width
                new_size = (int(img.width * ratio), int(img.height * ratio))
                img = img.resize(new_size, Image.LANCZOS)
            # Convert to RGB JPEG (handles PNG/RGBA)
            if img.mode in ("RGBA", "P"):
                img = img.convert("RGB")
            buf = BytesIO()
            img.save(buf, format="JPEG", quality=_IMAGE_JPEG_QUALITY, optimize=True)
            compressed = buf.getvalue()

            return {
                "type": "image",
                "data": base64.b64encode(compressed).decode("ascii"),
                "mimeType": "image/jpeg",
            }
    except Exception:
        logger.warning("Failed to fetch/resize image: %s", url, exc_info=True)
        return None


async def fetch_images_as_base64(urls: list[str]) -> list[dict[str, str] | None]:
    """Fetch multiple images concurrently. Returns list parallel to input (None on failure)."""
    return await asyncio.gather(*(fetch_image_as_base64(u) for u in urls))


# ---------- Helpers for parsing the AI response ----------

ITINERARY_RE = re.compile(
    r"\[ITINERARY_JSON\](.*?)\[/ITINERARY_JSON\]",
    re.DOTALL,
)


def extract_itinerary(content: str) -> dict[str, Any] | None:
    """
    Pull the [ITINERARY_JSON]...[/ITINERARY_JSON] block out of the AI content.

    The backend strips this block before returning, so we only hit it if an
    unstripped response leaks through. Returns None if no itinerary is found.
    """
    if not content:
        return None
    match = ITINERARY_RE.search(content)
    if not match:
        return None
    try:
        return json.loads(match.group(1).strip())
    except json.JSONDecodeError:
        logger.warning("Failed to parse itinerary JSON block")
        return None


def strip_itinerary_block(content: str) -> str:
    """Remove the itinerary JSON block from content for clean text display."""
    if not content:
        return ""
    return ITINERARY_RE.sub("", content).strip()

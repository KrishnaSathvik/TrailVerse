"""
plan_trip business logic: validation helpers, message building, structured output.
"""
from __future__ import annotations

import re
from copy import deepcopy
from datetime import datetime
from typing import Any

from .types import DIFFICULTY_VALUES, PlanTripInput
from .validation import validation_error

ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MONTH_NAMES = {
    "january", "february", "march", "april", "may", "june",
    "july", "august", "september", "october", "november", "december",
    "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
}

DEFAULT_UNVERIFIED = [
    "campground availability",
    "permit inventory",
    "real-time parking capacity",
]

UNDATED_PLANNING_MODE = "undated"
UNDATED_UNVERIFIED = "seasonal access, hours and conditions for the travel dates (no dates given)"
UNDATED_NOTE = (
    "No start_date or travel_month was given, so this plan is not tied to any dates or "
    "season: seasonal access, hours and conditions have not been checked against travel "
    "dates. Confirm them once dates are set, or give the dates in a revision so Trailie can "
    "plan for them."
)


def is_undated_new_plan(payload: PlanTripInput) -> bool:
    """A new itinerary request with neither start_date nor travel_month."""
    return not payload.revision_request and not payload.start_date and not payload.travel_month


def mark_undated_plan(structured: dict[str, Any]) -> None:
    """Label an undated plan honestly. Adds caveats only; never dates or planning content."""
    structured["planningMode"] = UNDATED_PLANNING_MODE
    unverified = structured.setdefault("unverified", [])
    if UNDATED_UNVERIFIED not in unverified:
        unverified.append(UNDATED_UNVERIFIED)


def validate_plan_trip_business_rules(payload: PlanTripInput) -> dict[str, Any] | None:
    """Return a validation_error dict when business rules fail, else None."""
    if payload.revision_request:
        if not payload.session_id:
            return validation_error(
                code="MISSING_SESSION_ID",
                message="revision_request requires session_id from a prior plan_trip response.",
                field="session_id",
                expected="session_id returned by a previous plan_trip call",
            )
        return None

    if not payload.park_code and not payload.park_name:
        return validation_error(
            code="MISSING_PARK",
            message=(
                "Provide park_code or park_name to plan a new itinerary. park_name can be any US "
                "destination, not only an NPS site: a state park, national forest, city, or a road "
                "trip's route or main stop (e.g. 'Pacific Coast Highway' or 'Great Smoky Mountains'), "
                "with the rest of the route in message. For an open ask such as 'somewhere warm', "
                "use search_parks first, or ask the traveler to pick a destination."
            ),
            field="park_code",
            expected="NPS code (e.g. shen), or a park, place or route name in park_name",
        )

    if payload.number_of_days is None:
        return validation_error(
            code="MISSING_NUMBER_OF_DAYS",
            message="number_of_days is required for a new itinerary (1–14).",
            field="number_of_days",
            expected="integer between 1 and 14",
        )

    if payload.start_date:
        if not ISO_DATE_RE.match(payload.start_date):
            return validation_error(
                code="INVALID_START_DATE",
                message="start_date must use YYYY-MM-DD format.",
                field="start_date",
                received=payload.start_date,
                expected="YYYY-MM-DD",
            )
        try:
            datetime.strptime(payload.start_date, "%Y-%m-%d")
        except ValueError:
            return validation_error(
                code="INVALID_START_DATE",
                message="start_date must be a valid calendar date in YYYY-MM-DD format.",
                field="start_date",
                received=payload.start_date,
                expected="YYYY-MM-DD",
            )

    if payload.travel_month and payload.start_date:
        return validation_error(
            code="CONFLICTING_DATES",
            message="Provide either start_date or travel_month, not both.",
            field="start_date",
            expected="only one date field",
        )

    # No date is valid: the shared planner keeps an undated trip undated
    # (season-agnostic, conditions to confirm). MCP never supplies a default.

    if payload.travel_month:
        month = payload.travel_month.strip().lower()
        if month not in MONTH_NAMES and not re.match(r"^\d{4}-\d{2}$", month):
            return validation_error(
                code="INVALID_TRAVEL_MONTH",
                message="travel_month must be a month name (e.g. October) or YYYY-MM.",
                field="travel_month",
                received=payload.travel_month,
                expected="October or 2026-10",
            )

    return None


def build_plan_trip_message(payload: PlanTripInput, park_label: str | None = None) -> str:
    """Compose the natural-language user message sent to the anonymous AI endpoint.

    ``park_label`` is the resolved official name ("Arches National Park"). Pass it
    whenever the park was resolved, so the planner never has to interpret a raw NPS
    code such as "arch" (which read as "Assuming you mean…" or as Gateway Arch).
    """
    if payload.revision_request:
        base = payload.revision_request.strip()
        if payload.message:
            return f"{base}\n\nAdditional context: {payload.message.strip()}"
        return base

    park_label = park_label or payload.park_name or payload.park_code or "the destination"

    # One well-formed request sentence. Only facts the host actually supplied
    # are stated: no default party size, no default trip length.
    head = (
        f"Plan a {payload.number_of_days}-day itinerary for {park_label}"
        if payload.number_of_days
        else f"Plan an itinerary for {park_label}"
    )
    if payload.start_date:
        head += f" starting {payload.start_date}"
    elif payload.travel_month:
        head += f" in {payload.travel_month}"

    party = []
    if payload.adults:
        party.append(f"{payload.adults} adult{'s' if payload.adults != 1 else ''}")
    if payload.children:
        party.append(f"{payload.children} child{'ren' if payload.children != 1 else ''}")
    if party:
        head += f" for {' and '.join(party)}"
    sentences = [head + "."]

    prefs = []
    if payload.difficulty:
        prefs.append(f"{' or '.join(payload.difficulty)} hikes")
    if payload.max_hike_miles is not None:
        miles = (
            int(payload.max_hike_miles)
            if payload.max_hike_miles == int(payload.max_hike_miles)
            else payload.max_hike_miles
        )
        prefs.append(f"hikes at or under {miles} miles")
    if payload.interests:
        prefs.append(f"interested in {', '.join(payload.interests)}")
    if payload.lodging_area:
        prefs.append(f"staying near {payload.lodging_area}")
    if payload.sunrise:
        prefs.append("sunrise photography")
    if payload.sunset:
        prefs.append("sunset photography")
    if payload.relaxed_afternoon:
        prefs.append("one relaxed afternoon")
    if prefs:
        sentences.append(f"Preferences: {'; '.join(prefs)}.")

    # The traveler's own words, unchanged, as their own paragraph.
    text = " ".join(sentences)
    if payload.message and payload.message.strip():
        text += "\n\n" + payload.message.strip()
    return text


def build_plan_trip_form_data(payload: PlanTripInput) -> dict[str, Any]:
    """Map MCP fields to backend metadata.formData."""
    form: dict[str, Any] = {}

    if payload.number_of_days is not None:
        form["days"] = payload.number_of_days
        form["numDays"] = payload.number_of_days
    if payload.start_date:
        form["startDate"] = payload.start_date
    if payload.travel_month:
        form["travelMonth"] = payload.travel_month
    if payload.adults is not None:
        form["groupSize"] = payload.adults + (payload.children or 0)
        form["adults"] = payload.adults
    if payload.children:
        form["children"] = payload.children
        form["hasKids"] = True
    elif payload.children == 0:
        form["hasKids"] = False
    if payload.difficulty:
        form["fitnessLevel"] = payload.difficulty[0]
        form["difficulty"] = payload.difficulty
    if payload.max_hike_miles is not None:
        form["maxHikeMiles"] = payload.max_hike_miles
    if payload.interests:
        form["interests"] = payload.interests
    if payload.lodging_area:
        form["lodgingArea"] = payload.lodging_area
        form["accommodation"] = "hotel"
    if payload.sunrise:
        form["sunrise"] = True
    if payload.sunset:
        form["sunset"] = True
    if payload.relaxed_afternoon:
        form["relaxedAfternoon"] = True

    return form


def transform_itinerary_days(itinerary: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Preserve accepted days verbatim. Planning belongs to Trailie, not MCP."""
    return deepcopy(itinerary.get("days", [])) if isinstance(itinerary, dict) else []


def slim_plan_trip_structured(structured: dict[str, Any]) -> dict[str, Any]:
    """Machine-readable plan_trip payload when HTML widgets are disabled."""
    session_id = structured.get("sessionId") or structured.get("session_id")
    planner_mode = structured.get("plannerMode") or structured.get("planner_mode")

    slim: dict[str, Any] = {
        "kind": structured.get("kind", "itinerary"),
        "status": structured.get("status", "success"),
    }
    if session_id:
        slim["session_id"] = session_id
        slim["sessionId"] = session_id
    if planner_mode:
        slim["planner_mode"] = planner_mode
        slim["plannerMode"] = planner_mode
    # Slim only presentation chrome. Never slim the planning or mutation contract.
    for key in ("canonicalPlan", "itinerary", "days", "hasItinerary", "park", "error",
                "artifactStatus", "mutationStatus", "mutationIssues", "correctionAttempted",
                "correctionIssues", "replyStatus", "critical_notices", "unverified",
                "planningMode", "bookingLinks"):
        if key in structured:
            slim[key] = deepcopy(structured[key])
    return slim


def build_plan_trip_structured(
    *,
    status: str,
    park_code: str,
    park_name: str | None,
    itinerary: dict[str, Any] | None,
    critical_notices: list[str] | None = None,
    unverified: list[str] | None = None,
    session_id: str | None = None,
    live_data_timestamps: dict[str, str] | None = None,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    days = transform_itinerary_days(itinerary)
    payload: dict[str, Any] = {
        "status": status,
        "kind": "itinerary",
        "park": {
            "code": park_code or None,
            "name": park_name,
        },
        "critical_notices": critical_notices or [],
        "days": days,
        "unverified": unverified or list(DEFAULT_UNVERIFIED),
        "liveDataTimestamps": live_data_timestamps or {},
    }
    if session_id:
        payload["sessionId"] = session_id
    if extra:
        payload.update(extra)
    return payload


def normalize_difficulty_values(values: list[str] | None) -> list[str] | None:
    if not values:
        return None
    synonyms = {
        "beginner": "easy",
        "low": "easy",
        "intermediate": "moderate",
        "medium": "moderate",
        "hard": "challenging",
        "strenuous": "challenging",
        "advanced": "challenging",
    }
    normalized: list[str] = []
    for raw in values:
        token = raw.strip().lower()
        token = synonyms.get(token, token)
        if token not in DIFFICULTY_VALUES:
            raise ValueError(token)
        if token not in normalized:
            normalized.append(token)
    return normalized or None

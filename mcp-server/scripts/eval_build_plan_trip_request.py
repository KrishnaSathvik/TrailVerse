"""Build the exact /api/ai/plan-itinerary request MCP plan_trip would send.

Evaluation helper for server/scripts/trailie-eval: reads one JSON object on
stdin ({"args": PlanTripInput fields, "park_label": str|None}) and prints
{"message", "formData", "parkCode"} using the production builders, so the
web-vs-MCP comparison exercises MCP's real input path. No network, no I/O
besides stdin/stdout.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from server.plan_trip_service import build_plan_trip_form_data, build_plan_trip_message  # noqa: E402
from server.types import PlanTripInput  # noqa: E402


def build(request: dict) -> dict:
    args = dict(request.get("args") or {})
    payload = PlanTripInput(**args)
    return {
        "message": build_plan_trip_message(payload, request.get("park_label")),
        "formData": build_plan_trip_form_data(payload),
        "parkCode": payload.park_code,
    }


if __name__ == "__main__":
    json.dump(build(json.load(sys.stdin)), sys.stdout)

"""Display identity: Trailie, the national park travel assistant powered by TrailVerse.

Only display metadata and identity wording change; the service name, tools,
schemas and endpoint stay as they were. The host keeps its own identity.
"""
from __future__ import annotations

import asyncio

from server import main
from server.host_instructions import MCP_HOST_INSTRUCTIONS
from server.observability import SERVICE_NAME


def test_server_identity_is_trailie_powered_by_trailverse():
    options = main.mcp._mcp_server.create_initialization_options()
    assert options.server_name == "Trailie"
    assert options.website_url == "https://www.nationalparksexplorerusa.com"
    assert SERVICE_NAME == "trailverse-mcp"


def test_original_tools_keep_their_names():
    tools = {t.name for t in asyncio.run(main.mcp.list_tools())}
    assert {"plan_trip", "get_park_details", "compare_parks", "search_parks", "find_events"} <= tools
    assert tools - {"plan_trip", "get_park_details", "compare_parks", "search_parks", "find_events"} == {
        "get_booking_links", "get_live_conditions", "find_things_to_do",
    }


def test_instructions_describe_trailie_without_replacing_the_host_identity():
    text = MCP_HOST_INSTRUCTIONS
    assert "Trailie is the national park travel assistant powered by TrailVerse" in text
    assert "U.S. national park discovery, itinerary planning, park comparisons, hikes and park information" in text
    assert "do not say that you are Trailie" in text
    assert "You are Trailie" not in text and text.count("you are Trailie") == 1  # only in "do not say that you are Trailie"


def test_welcome_prompt_asks_about_trailie():
    [message] = main.welcome()
    assert "What is Trailie" in message.content.text

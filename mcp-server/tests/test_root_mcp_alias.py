"""MCP answers at "/" (ChatGPT's plugin URL) as well as /mcp (Claude, existing installs)."""

from __future__ import annotations

import pytest
from starlette.testclient import TestClient

from server import main

HEADERS = {"content-type": "application/json", "accept": "application/json, text/event-stream"}
LIST = {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}}


@pytest.fixture(scope="module")
def client():
    # One app per module: the MCP session manager can be started only once.
    with TestClient(main.http_app(), base_url="http://localhost") as c:
        yield c


def test_tools_list_at_root_and_at_mcp_match(client):
    root = client.post("/", json=LIST, headers=HEADERS)
    legacy = client.post("/mcp", json=LIST, headers=HEADERS)
    assert root.status_code == 200 and legacy.status_code == 200
    names = [t["name"] for t in root.json()["result"]["tools"]]
    assert names == [t["name"] for t in legacy.json()["result"]["tools"]]
    assert len(names) == 8


def test_browser_get_of_root_still_shows_the_status_page(client):
    page = client.get("/", headers={"accept": "text/html"})
    health = client.get("/health")
    assert page.status_code == 200 and "TrailVerse MCP server is running" in page.text
    assert health.status_code == 200


def test_alias_only_touches_root():
    seen = []

    async def app(scope, receive, send):
        seen.append(scope["path"])

    alias = main.RootMcpAlias(app)
    import asyncio
    for path, method, accept in (("/", "POST", ""), ("/", "GET", "text/html"), ("/health", "POST", ""),
                                 ("/", "GET", "text/event-stream"), ("/", "HEAD", "")):
        scope = {"type": "http", "path": path, "method": method, "headers": [(b"accept", accept.encode())]}
        asyncio.run(alias(scope, None, None))
    assert seen == ["/mcp", "/", "/health", "/mcp", "/"]

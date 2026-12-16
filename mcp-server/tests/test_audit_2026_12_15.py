"""Regressions from the 2026-12-15 live MCP audit.

F15: Great Smoky Mountains showed an alert posted Dec 11 saying "closing at
4 PM this evening" as if it were current. Alerts are never dropped for their
wording; each shows its posted date, newest first, and stale wording gets a
caveat with the park's NPS alerts link.

F16: compare_parks printed identical, generic "Strengths" for Zion and Bryce.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta

from server import main
from server.formatters import _alert_today, format_compare, format_park_details
from tests.test_park_accuracy import FakeBackend, _text, run_tool

NOW = datetime(2026, 12, 15, 12, 0)  # naive: read as the alert zone's local time
GRSM = {"data": {"parkCode": "grsm", "fullName": "Great Smoky Mountains National Park", "states": "NC,TN"}}
NPS_ALERTS_PAGE = "https://www.nps.gov/grsm/planyourvisit/conditions.htm"


def _alert(title, desc, posted, category="Information", url=None):
    return {"title": title, "category": category, "description": desc, "url": url,
            "lastIndexedDate": f"{posted} 14:02:05.0"}


EVENING = _alert(
    "Newfound Gap Road closing",
    "Newfound Gap Road will be closing at 4 PM this evening due to ice. Drive slowly and plan ahead.",
    "2026-12-11", category="Park Closure",
)


def _alert_section(text: str) -> str:
    return text.split("## Active Alerts")[1].split("\n## ")[0]


# ---------- F15: alerts ----------

def test_relative_time_alert_from_four_days_ago_is_kept_with_date_and_caveat():
    structured, text = format_park_details(GRSM, {"data": [EVENING]}, now=NOW)
    [alert] = structured["alerts"]
    assert alert["title"] == "Newfound Gap Road closing"  # not dropped
    assert alert["postedDate"] == "2026-12-11"
    assert "Posted Dec 11" in alert["staleCaveat"] and "outdated" in alert["staleCaveat"]
    section = _alert_section(text)
    assert "closing at 4 PM this evening" in section
    assert "Posted Dec 11; it may be outdated" in section
    assert f"[NPS alerts page]({NPS_ALERTS_PAGE})" in section


def test_fresh_alert_has_date_but_no_caveat():
    fresh = _alert("Newfound Gap Road closing", EVENING["description"], "2026-12-15", category="Park Closure")
    structured, text = format_park_details(GRSM, {"data": [fresh]}, now=NOW)
    [alert] = structured["alerts"]
    assert alert["staleCaveat"] is None
    section = _alert_section(text)
    assert "— posted Dec 15" in section
    assert "outdated" not in section


def test_undated_relative_alert_is_kept_and_flagged():
    raw = dict(EVENING)
    raw.pop("lastIndexedDate")
    structured, text = format_park_details(GRSM, {"data": [raw]}, now=NOW)
    [alert] = structured["alerts"]
    assert alert["postedDate"] is None
    assert "no posting date" in alert["staleCaveat"]


def test_alert_whose_dates_have_passed_is_kept_with_caveat():
    old = _alert("Alum Cave Trail work",
                 "Alum Cave Trail is closed Mondays through Thursdays, March 3 through November 20, 2026.",
                 "2026-02-01")
    structured, text = format_park_details(GRSM, {"data": [old]}, now=NOW)
    [alert] = structured["alerts"]
    assert "dates it mentions have passed" in alert["staleCaveat"]
    assert "Alum Cave Trail work" in text


def test_long_running_closure_with_a_future_end_date_has_no_caveat():
    winter = _alert("Clingmans Dome Road seasonal closure",
                    "Clingmans Dome Road is closed to vehicles from December 1 through March 31 each winter season.",
                    "2026-11-28", category="Park Closure")
    structured, _ = format_park_details(GRSM, {"data": [winter]}, now=NOW)
    assert structured["alerts"][0]["staleCaveat"] is None


def test_alerts_are_newest_first_within_severity():
    alerts = [
        _alert("Info old", "Visitor center hours are reduced for the winter season at Oconaluftee.", "2026-11-02"),
        _alert("Closure old", "Roaring Fork Motor Nature Trail closed for the season to all vehicles.", "2026-11-30", "Park Closure"),
        _alert("Info new", "Picnic areas at Chimneys are open with limited services this winter season.", "2026-12-14"),
        _alert("Closure new", "Little River Road closed between Elkmont and Metcalf Bottoms for repairs.", "2026-12-13", "Park Closure"),
    ]
    structured, text = format_park_details(GRSM, {"data": alerts}, now=NOW)
    assert [a["title"] for a in structured["alerts"]] == ["Closure new", "Closure old", "Info new", "Info old"]
    section = _alert_section(text)
    order = [section.index(t) for t in ("Closure new", "Closure old", "Info new", "Info old")]
    assert order == sorted(order)


def test_the_six_alerts_shown_are_the_newest():
    alerts = [_alert(f"Info {d:02d}", "Visitor center hours are reduced for the winter season here.", f"2026-12-{d:02d}")
              for d in range(1, 10)]
    structured, _ = format_park_details(GRSM, {"data": alerts}, now=NOW)
    assert [a["title"] for a in structured["alerts"]] == [f"Info {d:02d}" for d in range(9, 3, -1)]


class _AlertBackend(FakeBackend):
    def __init__(self, alerts):
        super().__init__()
        self._alerts = alerts

    async def get_park_details(self, code):
        return GRSM

    async def get_park_alerts(self, code):
        return {"success": True, "data": self._alerts}


def test_get_park_details_tool_keeps_four_day_old_relative_alert_with_caveat():
    four_days_ago = (_alert_today() - timedelta(days=4)).isoformat()
    today = _alert_today().isoformat()
    backend = _AlertBackend([
        _alert("Road closing", EVENING["description"], four_days_ago, "Park Closure"),
        _alert("Road open", "Newfound Gap Road reopened this morning after crews cleared the ice overnight.", today, "Information"),
    ])
    result, _ = run_tool(main.get_park_details, "grsm", backend=backend)
    section = _alert_section(_text(result))
    assert "Road closing" in section and "this evening" in section
    assert "it may be outdated" in section and NPS_ALERTS_PAGE in section
    # The fresh one carries its date and no caveat.
    fresh_line = next(line for line in section.splitlines() if "Road open" in line)
    assert "— posted" in fresh_line
    assert section.count("may be outdated") == 1


# ---------- F16: compare strengths ----------

def _acts(*names):
    return [{"name": n} for n in names]


def _topics(*names):
    return [{"id": str(i), "name": n} for i, n in enumerate(names)]


ZION = {"parkCode": "zion", "fullName": "Zion National Park", "designation": "National Park", "states": "UT",
        "activities": _acts("Arts and Culture", "Biking", "Camping", "Canyoneering", "Rock Climbing", "Hiking",
                            "Horseback Riding", "Junior Ranger Program", "Scenic Driving", "Stargazing",
                            "Wildlife Watching"),
        "topics": _topics("Canyons and Canyonlands", "Geology", "Night Sky", "Rivers and Streams"),
        "entranceFees": [{"cost": "35.00"}], "crowdLevel": {"level": "Moderate"}}
BRYCE = {"parkCode": "brca", "fullName": "Bryce Canyon National Park", "designation": "National Park", "states": "UT",
         "activities": _acts("Arts and Culture", "Astronomy", "Camping", "Cross-Country Skiing", "Hiking",
                             "Horseback Riding", "Junior Ranger Program", "Scenic Driving", "Snowshoeing",
                             "Stargazing", "Wildlife Watching"),
         "topics": _topics("Geology", "Hoodoos", "Night Sky", "Rock Landscapes and Features"),
         "entranceFees": [{"cost": "35.00"}], "crowdLevel": {"level": "Moderate"}}


def _strength_lines(text: str) -> dict[str, str]:
    if "## Strengths" not in text:
        return {}
    section = text.split("## Strengths")[1].split("\n---")[0].split("\n\n")[0]
    out = {}
    for line in section.strip().splitlines():
        name, body = line[len("- **"):].split("**: ", 1)
        out[name] = body
    return out


def test_zion_and_bryce_strengths_differ_and_are_park_specific():
    structured, text = format_compare({"data": {"parks": [ZION, BRYCE]}}, {})
    lines = _strength_lines(text)
    zion, bryce = lines["Zion National Park"], lines["Bryce Canyon National Park"]
    assert zion != bryce
    assert "canyoneering" in zion and "Canyons and Canyonlands" in zion
    assert "snowshoeing" in bryce and "Hoodoos" in bryce
    # Shared by both parks, so never a strength.
    for shared in ("hiking", "stargazing", "Geology", "Night Sky", "$35"):
        assert shared not in zion and shared not in bryce
    assert not zion.startswith("National Park") and not bryce.startswith("National Park")
    assert "Known for" not in text
    assert structured["parks"][0]["strengths"] and structured["parks"][1]["strengths"]


def test_no_strength_phrase_is_identical_across_all_compared_parks():
    grca = {**ZION, "parkCode": "grca", "fullName": "Grand Canyon National Park",
            "activities": _acts("Hiking", "Rafting", "Mule Rides", "Stargazing", "Camping"),
            "topics": _topics("Canyons and Canyonlands", "Geology", "Night Sky"),
            "entranceFees": [{"cost": "35.00"}]}
    structured, text = format_compare({"data": {"parks": [ZION, BRYCE, grca]}}, {})
    per_park = [set(p["strengths"]) for p in structured["parks"]]
    assert not set.intersection(*per_park)
    lines = list(_strength_lines(text).values())
    assert len(set(lines)) == len(lines)


def test_identical_parks_print_no_strengths_section():
    twin = {**ZION, "parkCode": "zio2", "fullName": "Zion Twin"}
    _, text = format_compare({"data": {"parks": [ZION, twin]}}, {})
    assert "## Strengths" not in text


def test_strengths_use_fee_and_designation_differences():
    mon = {**BRYCE, "parkCode": "cebr", "fullName": "Cedar Breaks National Monument",
           "designation": "National Monument", "entranceFees": [{"cost": "0.00"}]}
    _, text = format_compare({"data": {"parks": [BRYCE, mon]}}, {})
    lines = _strength_lines(text)
    assert "free entry" in lines["Cedar Breaks National Monument"]
    assert lines["Cedar Breaks National Monument"].startswith("National Monument")
    assert "free entry" not in lines["Bryce Canyon National Park"]


def test_missing_fee_is_never_called_free():
    nofee = {**BRYCE, "parkCode": "cebr", "fullName": "Cedar Breaks National Monument",
             "designation": "National Monument", "entranceFees": []}
    structured, _ = format_compare({"data": {"parks": [BRYCE, nofee]}}, {})
    assert not any("free" in s or "fee" in s for p in structured["parks"] for s in p["strengths"])


# ---- Live checks after deploy (Dec 15) ----

def test_closure_until_further_notice_is_not_called_outdated_for_citing_an_old_event_date():
    biscuit = _alert("Biscuit Basin Closed Due to Hydrothermal Explosion",
                     "The parking lot, boardwalk, and Firehole River at Biscuit Basin is closed to all travel "
                     "until further notice due to the possibility of another event at the site of a "
                     "hydrothermal explosion that occurred July 23, 2024.",
                     "2026-07-01", category="Park Closure")
    structured, _ = format_park_details(GRSM, {"data": [biscuit]}, now=NOW)
    [alert] = structured["alerts"]
    assert alert["staleCaveat"] is None
    assert alert["postedDate"] == "2026-07-01"


def test_fee_strength_uses_the_fee_the_table_shows_not_the_largest_listed_fee():
    zion = {**ZION, "entranceFees": [{"title": "Entrance - Private Vehicle", "cost": "35.00"},
                                      {"title": "Commercial Tour - Van", "cost": "100.00"}]}
    bryce = {**BRYCE, "entranceFees": [{"title": "Entrance - Private Vehicle", "cost": "35.00"},
                                        {"title": "Commercial Tour - Bus", "cost": "300.00"}]}
    structured, text = format_compare({"data": {"parks": [zion, bryce]}}, {})
    assert not any("fee" in s for p in structured["parks"] for s in p["strengths"])
    assert "$100.00" not in text and "$300.00" not in text

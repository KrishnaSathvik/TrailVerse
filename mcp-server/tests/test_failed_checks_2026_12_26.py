"""A check that could not run is said to have failed, never shown as "no alerts" or an estimate."""
from server.formatters import format_compare, format_park_details
from server.travel_tools import format_live_conditions

PARK = {"data": {"parkCode": "yose", "fullName": "Yosemite National Park", "states": "CA"}}


def test_failed_alerts_check_is_unknown_not_empty():
    structured, text = format_park_details(PARK, None)
    assert "alerts check failed" in text
    assert "alerts and closures are unknown" in text
    assert "no active alerts" not in text
    assert structured["alerts"] == []


def test_empty_alerts_list_says_nps_lists_none():
    _, text = format_park_details(PARK, {"data": []})
    assert "NPS lists no active alerts" in text
    assert "check failed" not in text


def test_forecast_from_the_backend_is_shown_by_day():
    weather = {"data": {"current": {"temp": 29, "condition": "overcast clouds"}, "forecast": [
        {"date": "2026-12-27", "highF": 38, "lowF": 21, "description": "light snow"}]}}
    structured, text = format_park_details(PARK, {"data": []}, weather)
    assert "**Forecast:**" in text and "38°F / 21°F" in text and "light snow" in text
    assert structured["weather"]["forecast"][0]["date"] == "2026-12-27"


def test_forecast_shows_rain_a_week_and_where_it_ends():
    days = [{"date": f"2026-12-{27 + i}" if i < 5 else f"2027-01-0{i - 4}", "highF": 0, "lowF": -9,
             "description": "snow", "precipChance": 10 * i} for i in range(7)]
    days[1] |= {"rainIn": 0.12, "snow": True}
    days[6] |= {"lowF": None, "amounts": "at night: New snow accumulation of 1 to 3 inches possible"}
    structured, text = format_park_details(PARK, {"data": []}, {"data": {"current": {"temp": 5}, "forecast": days}})
    assert "0°F / -9°F — snow, 0% chance of rain or snow" in text
    assert "10% chance of rain or snow, about 0.12 in of rain, snow expected" in text
    assert "high 0°F — snow, 60% chance of rain or snow, at night: New snow accumulation of 1 to 3 inches possible" in text
    assert "The forecast ends on Sat Jan 02" in text
    _, warm = format_park_details(PARK, {"data": []}, {"data": {"forecast": [
        {"date": "2026-12-27", "highF": 82, "lowF": 79, "description": "light rain", "precipChance": 38}]}})
    assert "38% chance of rain" in warm and "rain or snow" not in warm
    # The reviewed tools' structured data keeps its shape.
    assert set(structured["weather"]["forecast"][0]) == {"date", "highF", "lowF", "description"}


def test_live_conditions_say_when_the_alerts_check_failed():
    resp = {"data": {"park": {"name": "Yosemite National Park"}, "topics": ["roads"], "findings": []}}
    _, failed = format_live_conditions(resp, nps_alerts=[], alerts_failed=True)
    assert "alerts check failed" in failed
    _, fine = format_live_conditions(resp, nps_alerts=[])
    assert "alerts check failed" not in fine


def test_compare_leaves_out_an_estimated_temperature():
    def park(code, name, temp, source=None):
        weather = {"current": {"temperature": temp}}
        if source:
            weather["source"] = source
        return {"parkCode": code, "fullName": name, "states": "UT", "weather": weather}

    resp = {"data": {"parks": [park("zion", "Zion National Park", 28), park("arch", "Arches National Park", 60, "fallback")]}}
    structured, text = format_compare(resp)
    temps = {p["parkCode"]: p["currentTempF"] for p in structured["parks"]}
    assert temps == {"zion": 28, "arch": None}
    assert "60" not in text.split("## Strengths")[0].replace("|", " ").split()

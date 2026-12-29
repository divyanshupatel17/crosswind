from dataclasses import replace

import pytest
from rest_framework.test import APIClient

from trips import planner
from trips.errors import ProviderError
from trips.providers.open_meteo import snap

from .conftest import START, forecast, straight_route

TRIP = {
    "origin": "40,-100",
    "destination": "40,-94.3",
    "depart": "2026-01-05T06:00",  # 12:00 UTC in Nebraska
    "load": 42_000,
    "interval": 25,
}


@pytest.fixture
def api():
    return APIClient()


@pytest.fixture
def world(monkeypatch):
    """Three parallel routes. The weather depends on the latitude."""
    routes = [
        straight_route(300, lat=40),
        straight_route(320, lat=41),
        straight_route(340, lat=39),
    ]
    by_lat = {40: forecast(), 41: forecast(), 39: forecast()}

    def fetch(points, start, hours):
        assert start == START
        return {snap(p): by_lat[min(by_lat, key=lambda lat: abs(lat - p[0]))] for p in points}

    monkeypatch.setattr(planner, "find_routes", lambda *_: routes)
    monkeypatch.setattr(planner.open_meteo, "fetch", fetch)
    return by_lat


def test_calm_weather_picks_the_fastest_route(api, world):
    body = api.get("/api/plan", TRIP).json()
    assert len(body["routes"]) == 3
    assert body["recommendation"]["route"] == 0
    assert body["recommendation"]["decided_by"] == "travel_time"
    assert body["recommendation"]["later"] is None


def test_departure_is_read_as_local_time_at_the_origin(api, world):
    body = api.get("/api/plan", TRIP).json()
    assert body["depart"] == {"iso": "2026-01-05T06:00-06:00", "zone": "CST"}


def test_storm_on_the_fastest_route_moves_the_pick(api, world):
    world[40] = forecast(wind=38.0)
    body = api.get("/api/plan", TRIP).json()
    stormy = body["routes"][0]
    assert stormy["miles_by_risk"][3] == pytest.approx(300, abs=0.1)
    assert stormy["checkpoints"][0]["load_rule"] is True
    assert stormy["rank"] == 3
    assert body["recommendation"]["route"] == 1
    assert body["recommendation"]["decided_by"] == "severe_miles"
    assert body["recommendation"]["minutes_over_fastest"] == 24


def test_weather_is_read_at_the_arrival_time(api, world):
    # Wind is only strong from hour 4 on, when the truck is at mile 200 or later.
    windy = [5.0] * 4 + [50.0]
    for lat in world:
        world[lat] = forecast(wind=windy)
    route = api.get("/api/plan", {**TRIP, "interval": 50}).json()["routes"][0]
    risks = {c["mile"]: c["risk"] for c in route["checkpoints"]}
    assert (risks[100], risks[150], risks[200], risks[250]) == (0, 0, 4, 4)


def test_a_later_departure_is_offered_when_it_is_safer(api, world):
    for lat in world:
        world[lat] = forecast(wind=[50.0] * 8 + [5.0])
    advice = api.get("/api/plan", TRIP).json()["recommendation"]
    assert advice["safe"] is False
    assert advice["later"]["delay_hours"] == 8
    assert advice["later"]["no_travel_miles"] == 0


def test_segments_join_up_and_heatmap_covers_48_hours(api, world):
    body = api.get("/api/plan", TRIP).json()
    segments = body["routes"][0]["segments"]
    assert all(a["line"][-1] == b["line"][0] for a, b in zip(segments, segments[1:], strict=False))
    heatmap = body["heatmap"]
    assert len(heatmap["wind"]) == len(heatmap["cells"])
    assert {len(series) for series in heatmap["wind"]} == {49}
    assert heatmap["wind_levels"] == [0, 1, 3, 4, 4]


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"origin": "Chicago"}, "origin"),
        ({"destination": "40,-100"}, "destination"),
        ({"depart": "tomorrow"}, "depart"),
        ({"depart": "2026-02-31T08:00"}, "depart"),
        ({"depart": "2019-01-01T08:00"}, "depart"),
        ({"depart": "2099-01-01T08:00"}, "depart"),
        ({"load": "heavy"}, "load"),
        ({"load": -1}, "load"),
        ({"interval": 12}, "interval"),
    ],
)
def test_bad_input_names_the_field(api, world, change, field):
    response = api.get("/api/plan", TRIP | change)
    assert response.status_code in (400, 422)
    assert response.json()["error"]["field"] == field
    assert response["Cache-Control"] == "no-store"


def test_weather_failure_is_an_error_not_a_safe_route(api, world, monkeypatch):
    def down(*_):
        raise ProviderError("The weather service is not answering.", "weather_down")

    monkeypatch.setattr(planner.open_meteo, "fetch", down)
    response = api.get("/api/plan", TRIP)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "weather_down"


def test_city_search_puts_large_cities_first(api):
    labels = [p["label"] for p in api.get("/api/places", {"q": "chicago"}).json()["places"]]
    assert labels[0] == "Chicago, IL"
    assert api.get("/api/places", {"q": "st louis mo"}).json()["places"][0]["label"] == (
        "St. Louis, MO"
    )


def test_a_busy_weather_service_says_when_to_try_again(api, world, monkeypatch):
    def busy(*_):
        raise ProviderError("At its limit.", "weather_busy", retry_after=42)

    monkeypatch.setattr(planner.open_meteo, "fetch", busy)
    error = api.get("/api/plan", TRIP).json()["error"]
    assert (error["code"], error["retry_after"]) == ("weather_busy", 42)


def test_car_routes_are_cached_for_a_short_time_only(api, world, monkeypatch):
    def lifetime():
        return api.get("/api/plan", TRIP).headers["Cache-Control"].split("s-maxage=")[1]

    assert lifetime() == str(30 * 86_400)  # The trip is in the past, so its weather is final.
    cars = [replace(straight_route(300 + i, lat=40 + i), truck=False) for i in range(2)]
    monkeypatch.setattr(planner, "find_routes", lambda *_: cars)
    assert lifetime() == "60"

"""Every cell of the risk table and every load rule in the brief, on both sides of each limit."""

import pytest

from trips.rules import Risk, Weather, assess, rain_risk, snow_risk, wind_risk

LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = Risk


@pytest.mark.parametrize(
    ("mph", "expected"),
    [
        (0, LOW),
        (24.9, LOW),
        (25, MODERATE),
        (34.9, MODERATE),
        (35, HIGH),
        (44.9, HIGH),
        (45, SEVERE),
        (54.9, SEVERE),
        (55, NO_TRAVEL),
        (90, NO_TRAVEL),
    ],
)
def test_wind_for_a_light_load(mph, expected):
    assert wind_risk(mph, 20_000) is expected


@pytest.mark.parametrize(
    ("mph", "load", "expected"),
    [
        (55, 0, NO_TRAVEL),
        (45, 30_000, SEVERE),
        (45, 30_001, NO_TRAVEL),
        (54.9, 48_000, NO_TRAVEL),
        (35, 40_000, HIGH),
        (35, 40_001, SEVERE),
        (44.9, 48_000, SEVERE),
        (34.9, 48_000, MODERATE),
    ],
)
def test_load_rules(mph, load, expected):
    assert wind_risk(mph, load) is expected


@pytest.mark.parametrize(
    ("rate", "expected"),
    [
        (0, LOW),
        (0.09, LOW),
        (0.10, MODERATE),
        (0.25, HIGH),
        (0.50, SEVERE),
        (1.00, SEVERE),
        (1.01, NO_TRAVEL),
    ],
)
def test_rain(rate, expected):
    assert rain_risk(rate) is expected


@pytest.mark.parametrize(
    ("rate", "expected"),
    [
        (0.49, LOW),
        (0.5, MODERATE),
        (1.0, HIGH),
        (2.0, SEVERE),
        (3.0, SEVERE),
        (3.1, NO_TRAVEL),
    ],
)
def test_snow(rate, expected):
    assert snow_risk(rate) is expected


def test_the_worst_condition_sets_the_risk():
    result = assess(Weather(wind_mph=26, gust_mph=40, rain_in_hr=0, snow_in_hr=2.5), 20_000)
    assert (result.risk, result.cause, result.load_rule) == (SEVERE, "snow", False)


def test_the_load_rule_is_named_only_when_it_changed_the_result():
    windy = Weather(wind_mph=38, gust_mph=50, rain_in_hr=0, snow_in_hr=0)
    assert assess(windy, 42_000).load_rule
    assert not assess(windy, 38_000).load_rule


def test_calm_weather_has_no_cause():
    assert assess(Weather(5, 8, 0, 0), 42_000).cause is None

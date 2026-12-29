"""Weather risk rules from the brief. Every threshold in the app lives in this file."""

from bisect import bisect_right
from dataclasses import dataclass
from enum import IntEnum


class Risk(IntEnum):
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4


# Where Moderate, High, Severe and No Travel begin.
WIND_MPH = (25, 35, 45, 55)
RAIN_IN_HR = (0.10, 0.25, 0.50, 1.00)
SNOW_IN_HR = (0.5, 1.0, 2.0, 3.0)


@dataclass(frozen=True, slots=True)
class Weather:
    wind_mph: float
    gust_mph: float | None
    rain_in_hr: float
    snow_in_hr: float


@dataclass(frozen=True, slots=True)
class Assessment:
    risk: Risk
    cause: str | None  # "wind", "rain" or "snow"; None when everything is Low
    load_rule: bool  # True when the load weight raised the wind risk


def wind_levels(load_lb: float) -> tuple[Risk, ...]:
    """The risk of each wind band for this load. Heavier loads raise the upper bands."""
    levels = list(Risk)
    if load_lb > 40_000:
        levels[Risk.HIGH] = Risk.SEVERE
    if load_lb > 30_000:
        levels[Risk.SEVERE] = Risk.NO_TRAVEL
    return tuple(levels)


def wind_risk(mph: float, load_lb: float) -> Risk:
    return wind_levels(load_lb)[bisect_right(WIND_MPH, mph)]


def _precipitation_risk(rate: float, limits: tuple[float, ...]) -> Risk:
    # A value on a shared boundary counts as the higher risk, except the last one:
    # the brief says No Travel starts above it (> 1.00 rain, > 3.0 snow).
    if rate > limits[-1]:
        return Risk.NO_TRAVEL
    return Risk(min(bisect_right(limits, rate), Risk.SEVERE))


def rain_risk(in_hr: float) -> Risk:
    return _precipitation_risk(in_hr, RAIN_IN_HR)


def snow_risk(in_hr: float) -> Risk:
    return _precipitation_risk(in_hr, SNOW_IN_HR)


def assess(weather: Weather, load_lb: float) -> Assessment:
    """A checkpoint is as risky as its worst condition."""
    by_cause = {
        "wind": wind_risk(weather.wind_mph, load_lb),
        "snow": snow_risk(weather.snow_in_hr),
        "rain": rain_risk(weather.rain_in_hr),
    }
    cause = max(by_cause, key=by_cause.get)
    risk = by_cause[cause]
    if risk is Risk.LOW:
        return Assessment(risk, None, False)
    raised = cause == "wind" and risk > wind_risk(weather.wind_mph, 0)
    return Assessment(risk, cause, raised)

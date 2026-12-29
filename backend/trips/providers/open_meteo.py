"""Hourly forecasts from Open-Meteo. Past dates use its archive of real forecasts."""

import logging
import math
import time
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import httpx
from django.core.cache import cache

from ..errors import ProviderError
from ..geo import Point
from ..rules import Weather
from .http import request

log = logging.getLogger("trips")

LIVE_URL = "https://api.open-meteo.com/v1/forecast"
PAST_URL = "https://historical-forecast-api.open-meteo.com/v1/forecast"

FORECAST_DAYS = 15
PAST_SINCE = datetime(2022, 1, 1, tzinfo=UTC)
LIVE_KEEPS_DAYS = 60

VARIABLES = ("wind_speed_10m", "wind_gusts_10m", "rain", "showers", "snowfall")

# The free plan allows 600 points a minute, but one request may hold up to 1,000 of them. A
# single large request therefore works for a coast-to-coast trip where many small ones fail.
MAX_POINTS = 1000

CACHE_SECONDS = 30 * 60

# Weather models are no finer than about 2 miles. Rounding lets nearby points share a forecast.
GRID_DEGREES = 0.05


@dataclass(frozen=True, slots=True)
class Forecast:
    """Weather at one place for each hour from `start`. A missing value is None."""

    start: datetime
    wind: list[float | None]
    gust: list[float | None]
    rain: list[float | None]  # rain[i] fell during the hour that begins at start + i
    snow: list[float | None]

    def at(self, moment: datetime) -> Weather | None:
        """Wind is a reading on the hour, so it is interpolated. Rain and snow are hourly totals."""
        hours = (moment - self.start).total_seconds() / 3600
        i = int(hours)
        if hours < 0 or i >= len(self.rain):
            return None
        wind = _between(self.wind, hours)
        if wind is None or self.rain[i] is None or self.snow[i] is None:
            return None
        return Weather(wind, _between(self.gust, hours), self.rain[i], self.snow[i])


def _between(values: list[float | None], hours: float) -> float | None:
    i = int(hours)
    a, b = values[i], values[i + 1]
    if a is None or b is None:
        return a
    return a + (b - a) * (hours - i)


def snap(point: Point) -> Point:
    return tuple(round(round(value / GRID_DEGREES) * GRID_DEGREES, 2) for value in point)


def fetch(points: list[Point], start: datetime, hours: int) -> dict[Point, Forecast]:
    """Forecasts for `hours` hours from `start`, keyed by snapped point."""
    start = start.replace(minute=0, second=0, microsecond=0)
    wanted = {snap(point) for point in points}
    prefix = f"wx:{start:%Y%m%d%H}:{hours}:"
    cached = cache.get_many([f"{prefix}{lat},{lon}" for lat, lon in wanted])
    found = {
        point: cached[key]
        for point in wanted
        if (key := f"{prefix}{point[0]},{point[1]}") in cached
    }
    missing = sorted(wanted - found.keys())
    for i in range(0, len(missing), MAX_POINTS):
        fresh = _download(missing[i : i + MAX_POINTS], start, hours)
        cache.set_many({f"{prefix}{p[0]},{p[1]}": f for p, f in fresh.items()}, CACHE_SECONDS)
        found |= fresh
    return found


def _download(points: list[Point], start: datetime, hours: int) -> dict[Point, Forecast]:
    # One extra hour: rain and snow are reported at the end of their hour, wind needs both ends.
    end = start + timedelta(hours=hours)
    is_past = datetime.now(UTC) - start > timedelta(days=LIVE_KEEPS_DAYS)
    try:
        response = request(
            "POST",
            PAST_URL if is_past else LIVE_URL,
            data={
                "latitude": ",".join(str(p[0]) for p in points),
                "longitude": ",".join(str(p[1]) for p in points),
                "hourly": ",".join(VARIABLES),
                "wind_speed_unit": "mph",
                "precipitation_unit": "inch",
                "timeformat": "unixtime",
                "start_hour": f"{start:%Y-%m-%dT%H:00}",
                "end_hour": f"{end:%Y-%m-%dT%H:00}",
            },
        )
        if response.status_code == 429:
            raise _busy(response)
        response.raise_for_status()
    except httpx.HTTPError as error:
        log.warning("Weather failed: %s", type(error).__name__)
        raise ProviderError(
            "The weather service is not answering. Try again in a minute.", "weather_down"
        ) from error
    places = response.json()
    places = places if isinstance(places, list) else [places]
    return {
        point: _to_forecast(place["hourly"], start)
        for point, place in zip(points, places, strict=True)
    }


def _busy(response: httpx.Response) -> ProviderError:
    """The free plan has a limit per minute. The reply says when the next minute starts."""
    seconds = float(response.headers.get("x-ratelimit-reset", 0)) - time.time()
    wait = min(max(math.ceil(seconds) + 1, 5), 61)
    log.warning("Weather limit reached, free again in %d s", wait)
    return ProviderError(
        "The free weather service is at its limit. Try again in a minute.",
        "weather_busy",
        retry_after=wait,
    )


def _to_forecast(hourly: dict, start: datetime) -> Forecast:
    rain = [
        None if rain is None else rain + (showers or 0)
        for rain, showers in zip(hourly["rain"], hourly["showers"], strict=True)
    ]
    return Forecast(
        start,
        wind=hourly["wind_speed_10m"],
        gust=hourly["wind_gusts_10m"],
        rain=rain[1:],
        snow=hourly["snowfall"][1:],
    )

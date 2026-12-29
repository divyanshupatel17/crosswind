import os
from datetime import UTC, datetime, timedelta

import django
import pytest

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django.setup()

from django.core.cache import cache  # noqa: E402

from trips.providers.open_meteo import Forecast  # noqa: E402
from trips.route import Route, measure  # noqa: E402

START = datetime(2026, 1, 5, 12, tzinfo=UTC)


@pytest.fixture(autouse=True)
def empty_cache():
    cache.clear()


def straight_route(miles: float, mph: float = 50, lat: float = 40.0, highways=None) -> Route:
    """An eastbound route along one parallel, with a point about every mile."""
    count = max(2, int(miles))
    degrees = miles / measure([(lat, -100.0), (lat, -99.0)])[-1]
    points = [(lat, -100.0 + degrees * i / count) for i in range(count + 1)]
    along = measure(points)
    return Route(points, along, [m / mph for m in along], highways or {}, truck=True)


def forecast(wind=5.0, rain=0.0, snow=0.0, hours=120, start=START) -> Forecast:
    """The same weather every hour. Pass a list to change it by the hour."""

    def series(value, extra=0):
        if isinstance(value, list):
            return value + [value[-1]] * (hours + extra - len(value))
        return [value] * (hours + extra)

    return Forecast(start, series(wind, 1), series(wind, 1), series(rain), series(snow))


def hour(value: float) -> datetime:
    return START + timedelta(hours=value)

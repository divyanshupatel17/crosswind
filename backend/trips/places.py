"""Place names: city search, address search, and the nearest city to a point."""

import csv
import math
from collections import defaultdict
from functools import lru_cache
from pathlib import Path
from typing import NamedTuple

import httpx
from django.core.cache import cache

from .geo import Point, haversine
from .providers import photon

CITIES_FILE = Path(__file__).parent / "data" / "cities.csv"
RESULT_COUNT = 6


class City(NamedTuple):
    name: str
    state: str
    country: str
    lat: float
    lon: float
    population: int

    @property
    def label(self) -> str:
        return f"{self.name}, {self.state}"

    @property
    def point(self) -> Point:
        return self.lat, self.lon


@lru_cache(maxsize=1)
def cities() -> list[City]:
    """US and Canadian cities over 5,000 people, largest first (GeoNames)."""
    with CITIES_FILE.open(encoding="utf-8", newline="") as file:
        return [
            City(
                r["name"],
                r["state"],
                r["country"],
                float(r["lat"]),
                float(r["lon"]),
                int(r["population"]),
            )
            for r in csv.DictReader(file)
        ]


@lru_cache(maxsize=1)
def _cities_by_square() -> dict[tuple[int, int], list[City]]:
    squares = defaultdict(list)
    for city in cities():
        squares[math.floor(city.lat), math.floor(city.lon)].append(city)
    return squares


def search(text: str) -> list[dict]:
    """Cities come from the local list at once. Street addresses need the online search."""
    query = " ".join(text.lower().replace(",", " ").split())
    if len(query) < 2:
        return []
    local = [_from_city(city) for city in cities() if _matches(city, query)][:RESULT_COUNT]
    is_address = any(c.isdigit() for c in query)
    if local and not is_address:
        return local
    key = "places:" + query.replace(" ", "_")
    found = cache.get(key)
    if found is None:
        try:
            found = photon.search(query, RESULT_COUNT)
        except httpx.HTTPError:
            return local
        cache.set(key, found, 24 * 3600)
    return (found + local)[:RESULT_COUNT]


def _matches(city: City, query: str) -> bool:
    """True for "den", "denver" and "denver co"."""
    return f"{city.name} {city.state}".lower().replace(".", "").startswith(query.replace(".", ""))


def _from_city(city: City) -> dict:
    return {
        "label": city.label,
        "detail": "Canada" if city.country == "CA" else "",
        "lat": city.lat,
        "lon": city.lon,
    }


def nearest_city(point: Point) -> str | None:
    """The closest city within about 60 miles."""
    row, column = math.floor(point[0]), math.floor(point[1])
    squares = _cities_by_square()
    near = [
        city
        for r in (row - 1, row, row + 1)
        for c in (column - 1, column, column + 1)
        for city in squares.get((r, c), ())
    ]
    return min(near, key=lambda city: haversine(point, city.point)).label if near else None

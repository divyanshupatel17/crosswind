"""Truck routes from the public Valhalla server run by FOSSGIS (OpenStreetMap data)."""

import re
from collections import Counter
from collections.abc import Mapping
from dataclasses import replace
from threading import BoundedSemaphore

from httpx import Response

from ..geo import Point, decode_polyline
from ..route import Route, join, measure
from .http import request

URL = "https://valhalla1.openstreetmap.de"

# The server refuses truck requests over 1,500 km in a straight line.
MAX_MILES = 930

# It is a free shared server that turns away bursts, so stay under its limit.
_slots = BoundedSemaphore(2)

# A loaded five-axle semi, in metres and tonnes: 13'6" high, 8'6" wide, 71 ft long, 80,000 lb
# gross. Each value is just under the legal limit, so a road signed with the limit is allowed.
TRUCK = {
    "weight": 36.0,
    "height": 4.11,
    "width": 2.59,
    "length": 21.6,
    "country_crossing_penalty": 7200,
}

# Most fleets limit their trucks to about this speed. It is applied to the times here, because
# the server's own `top_speed` setting also steers trucks off roads with a higher speed limit.
TOP_MPH = 65


def find_routes(stops: list[Point], alternates: int = 0) -> list[Route]:
    """Routes through `stops`, fastest first. Empty when no road connects them."""
    direct = len(stops) == 2
    locations = [
        {"lat": lat, "lon": lon}
        # Via points must sit on a trunk road, on either side of it, and are never a U-turn.
        | ({} if i in (0, len(stops) - 1) else {"type": "through", "radius": 60, **HIGHWAY})
        for i, (lat, lon) in enumerate(stops)
    ]
    response = _post(
        "route",
        {
            "locations": locations,
            "costing": "truck",
            "costing_options": {"truck": TRUCK},
            "alternates": alternates if direct else 0,
            "units": "miles",
        },
    )
    if response.status_code == 400:
        return []
    response.raise_for_status()
    body = response.json()
    trips = [body["trip"], *(a["trip"] for a in body.get("alternates", []))]
    return [_to_route(trip) for trip in trips]


HIGHWAY_NUMBER = re.compile(r"(I|US|[A-Z]{2})[ -](\d+)")
HIGHWAY = {"search_filter": {"min_road_class": "trunk"}, "search_cutoff": 60_000}


def snap_to_highways(points: list[Point]) -> list[Point | None]:
    """The nearest trunk road or motorway to each point, or None when there is none close."""
    response = _post(
        "locate",
        {
            "locations": [{"lat": lat, "lon": lon, **HIGHWAY} for lat, lon in points],
            "costing": "truck",
            "verbose": False,
        },
    )
    if response.status_code == 400:
        return [None] * len(points)
    response.raise_for_status()
    return [
        (edges[0]["correlated_lat"], edges[0]["correlated_lon"])
        if (edges := place.get("edges"))
        else None
        for place in response.json()
    ]


def _post(action: str, body: dict) -> Response:
    with _slots:
        return request("POST", f"{URL}/{action}", json=body)


def _to_route(trip: dict) -> Route:
    legs, names = [], Counter()
    for leg in trip["legs"]:
        points = decode_polyline(leg["shape"], 6)
        miles = measure(points)
        hours = [0.0] * len(points)
        for step in leg["maneuvers"]:
            # Valhalla times each maneuver, so speed changes between city and highway are kept.
            first, last = step["begin_shape_index"], step["end_shape_index"]
            length = miles[last] - miles[first]
            step_hours = max(step["time"] / 3600, length / TOP_MPH)
            for i in range(first + 1, last + 1):
                share = (miles[i] - miles[first]) / length if length else 1.0
                hours[i] = hours[first] + share * step_hours
            for name in step.get("street_names", []):
                names[name] += step["length"]
        legs.append(Route(points, miles, hours, {}, truck=True))
    return replace(join(legs), highways=highway_miles(names))


def highway_miles(miles_by_name: Mapping[str, float]) -> dict[str, float]:
    """Keeps numbered highways only, and adds up spellings such as "I 90 East" and "I-90"."""
    numbered = Counter()
    for name, miles in miles_by_name.items():
        if match := HIGHWAY_NUMBER.match(name):
            numbered["-".join(match.groups())] += miles
    return dict(numbered)

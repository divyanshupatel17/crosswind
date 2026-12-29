"""
Car routes from the public OSRM server (OpenStreetMap data).

Used for trips too long for the truck server, and when that server is down.
"""

from collections import Counter

from ..geo import Point, decode_polyline
from ..route import Route, measure
from .http import request
from .valhalla import highway_miles

URL = "https://router.project-osrm.org"


def find_routes(stops: list[Point], alternates: int = 0) -> list[Route]:
    path = ";".join(f"{lon:.6f},{lat:.6f}" for lat, lon in stops)
    response = request(
        "GET",
        f"{URL}/route/v1/driving/{path}",
        params={
            "alternatives": alternates if len(stops) == 2 and alternates else "false",
            "overview": "full",
            "geometries": "polyline6",
            "steps": "true",
            "continue_straight": "true",
        },
    )
    if response.status_code == 400:
        return []
    response.raise_for_status()
    return [_to_route(found) for found in response.json()["routes"]]


def _to_route(found: dict) -> Route:
    points = decode_polyline(found["geometry"], 6)
    miles = measure(points)
    names, step_miles, step_hours = Counter(), [0.0], [0.0]
    for leg in found["legs"]:
        for step in leg["steps"]:
            step_miles.append(step_miles[-1] + step["distance"] / 1609.344)
            step_hours.append(step_hours[-1] + step["duration"] / 3600)
            for name in filter(None, step.get("ref", "").split("; ")):
                names[name] += step["distance"] / 1609.344
    scale = step_miles[-1] / miles[-1] if miles[-1] else 1.0
    hours, i = [], 0
    for mile in miles:
        while i < len(step_miles) - 2 and step_miles[i + 1] < mile * scale:
            i += 1
        span = step_miles[i + 1] - step_miles[i]
        share = min(1.0, (mile * scale - step_miles[i]) / span) if span else 1.0
        hours.append(step_hours[i] + share * (step_hours[i + 1] - step_hours[i]))
    return Route(points, miles, hours, highway_miles(names), truck=False)

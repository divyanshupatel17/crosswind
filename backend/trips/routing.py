"""
Finds three truck routes that really differ.

Free routing servers often return one or two routes for a trip. When that happens, this module
asks for more, each through a highway point to the left or right of the direct line, and keeps
the fastest ones that do not share most of their road.
"""

import hashlib
import logging
from concurrent.futures import ThreadPoolExecutor

import httpx
from django.core.cache import cache

from .errors import ProviderError, TripError
from .geo import Point, haversine, offset_from_line
from .providers import osrm, valhalla
from .route import Route, join

log = logging.getLogger("trips")

ROUTE_COUNT = 3
CACHE_SECONDS = 24 * 3600

# After a failure, use car routes for a few minutes instead of making each search wait.
TRUCK_DOWN = "truck-routing-down"
TRUCK_RETRY_SECONDS = 2 * 60

# How far to the side a via point goes, as a share of the trip's straight-line length.
SIDE_OFFSETS = (0.1, -0.1, 0.2, -0.2, 0.3, -0.3)

# (most shared road with a chosen route, slowest time against the fastest route).
# The strict pair is tried first; the loose ones only when it finds fewer than three.
SELECTION_STEPS = ((0.75, 1.35), (0.85, 1.6), (0.93, 2.0))
MAX_BACKTRACK_MILES = 4


def find_routes(origin: Point, destination: Point) -> list[Route]:
    """Up to three distinct routes, fastest first."""
    key = "routes:" + hashlib.sha256(f"{origin}{destination}".encode()).hexdigest()
    routes = cache.get(key)
    if routes is None:
        routes = _search(origin, destination)
        by_truck = all(route.truck for route in routes) or _too_long(origin, destination)
        cache.set(key, routes, CACHE_SECONDS if by_truck else TRUCK_RETRY_SECONDS)
    return routes


def _search(origin: Point, destination: Point) -> list[Route]:
    candidates = []
    if not _too_long(origin, destination) and not cache.get(TRUCK_DOWN):
        try:
            candidates = _candidates(origin, destination, _truck_routes)
        except httpx.HTTPError as error:
            log.warning("Truck routing failed (%s), using car routes", type(error).__name__)
            cache.set(TRUCK_DOWN, True, TRUCK_RETRY_SECONDS)
    if not candidates:
        try:
            candidates = _candidates(origin, destination, osrm.find_routes)
        except httpx.HTTPError as error:
            raise ProviderError(
                "The routing service is not answering. Try again in a minute.", "routing_down"
            ) from error
    if not candidates:
        raise TripError(
            "No road connects these two places. Pick another origin or destination.",
            "no_route",
            "destination",
        )
    return choose_distinct(candidates)


def _too_long(origin: Point, destination: Point) -> bool:
    return haversine(origin, destination) > valhalla.MAX_MILES


def _candidates(origin: Point, destination: Point, find) -> list[Route]:
    """The direct routes, plus side routes until three of them are clearly different."""
    routes = find([origin, destination], ROUTE_COUNT - 1)
    if not routes:
        return []
    sides = [offset_from_line(origin, destination, share) for share in SIDE_OFFSETS]
    vias = None
    for pair in (slice(0, 2), slice(2, 4), slice(4, 6)):
        if len(choose_distinct(routes, SELECTION_STEPS[:1])) == ROUTE_COUNT:
            break
        vias = vias or _snap(sides)
        with ThreadPoolExecutor(2) as pool:
            for found in pool.map(lambda via: _detour(origin, via, destination, find), vias[pair]):
                routes += found
    return routes


def _snap(points: list[Point]) -> list[Point]:
    try:
        snapped = valhalla.snap_to_highways(points)
    except httpx.HTTPError:
        return points
    return [near or point for near, point in zip(snapped, points, strict=True)]


def _detour(origin: Point, via: Point, destination: Point, find) -> list[Route]:
    try:
        return find([origin, via, destination])
    except httpx.HTTPError as error:
        log.warning("A side route failed: %s", type(error).__name__)
        return []


def _truck_routes(stops: list[Point], alternates: int = 0) -> list[Route]:
    pairs = list(zip(stops, stops[1:], strict=False))
    if sum(haversine(a, b) for a, b in pairs) <= valhalla.MAX_MILES:
        return valhalla.find_routes(stops, alternates)
    # Too long for one request with the via point included, so drive each half on its own.
    halves = [valhalla.find_routes([a, b]) for a, b in pairs]
    if not all(halves):
        return []
    return [join([half[0] for half in halves])]


def choose_distinct(candidates: list[Route], steps=SELECTION_STEPS) -> list[Route]:
    """The fastest routes that differ from each other, loosening the rules if needed."""
    ordered = sorted(candidates, key=lambda route: route.drive_hours)
    fastest = ordered[0]
    direct = [r for r in ordered if r is fastest or r.backtrack_miles() <= MAX_BACKTRACK_MILES]
    cells = {id(route): route.cells() for route in direct}
    chosen = [fastest]
    for max_shared, max_slower in steps:
        for route in direct:
            if len(chosen) == ROUTE_COUNT:
                break
            if route in chosen or route.drive_hours > fastest.drive_hours * max_slower:
                continue
            own = cells[id(route)]
            if all(len(own & cells[id(c)]) / len(own) <= max_shared for c in chosen):
                chosen.append(route)
    return sorted(chosen, key=lambda route: route.drive_hours)

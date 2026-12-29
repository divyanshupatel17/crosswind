"""Plans a trip: routes, then weather at each arrival time, then risk, then the best route."""

import math
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from itertools import groupby
from zoneinfo import ZoneInfo

from tzfpy import get_tz

from . import ranking, rules
from .corridor import HEATMAP_HOURS, Grid, build_grid
from .errors import TripError
from .geo import Point
from .places import nearest_city
from .providers import open_meteo
from .providers.open_meteo import Forecast, snap
from .route import Route, names
from .routing import find_routes
from .rules import Risk, Weather
from .schedule import Rest, Stop, place_checkpoints, plan_rests

# How many hours later the planner looks for a safer departure.
MAX_DELAY_HOURS = 24


@dataclass(frozen=True)
class TripRequest:
    origin: Point
    destination: Point
    depart: datetime  # wall-clock time at the origin, without a timezone
    load_lb: int
    interval: int
    rest: bool


@dataclass(frozen=True)
class Plan:
    """One route with its checkpoints placed in time."""

    route: Route
    rests: list[Rest]
    stops: list[Stop]
    points: list[Point]

    @property
    def travel_hours(self) -> float:
        return self.stops[-1].hours

    def weather(self, forecasts: dict[Point, Forecast], depart: datetime) -> list[Weather | None]:
        return [
            forecasts[snap(point)].at(depart + timedelta(hours=stop.hours))
            for stop, point in zip(self.stops, self.points, strict=True)
        ]

    def score(self, weather: list[Weather | None], load_lb: int) -> ranking.Score:
        risks = [
            (stop.end - stop.start, rules.assess(w, load_lb).risk if w else None)
            for stop, w in zip(self.stops, weather, strict=True)
        ]
        return ranking.score(risks, self.travel_hours)


def plan_trip(trip: TripRequest) -> dict:
    depart = trip.depart.replace(tzinfo=_timezone(trip.origin)).astimezone(UTC)
    _check_dates(depart, 0)
    routes = find_routes(trip.origin, trip.destination)
    plans = [_place(route, trip) for route in routes]
    longest = max(plan.travel_hours for plan in plans)
    _check_dates(depart, longest)

    points = {snap(point) for plan in plans for point in plan.points}
    grid = build_grid(routes, max_cells=min(160, open_meteo.MAX_POINTS - len(points)))
    points |= {snap(grid.point(cell)) for cell in grid.cells}
    hours = max(math.ceil(longest) + MAX_DELAY_HOURS, HEATMAP_HOURS) + 2
    forecasts = open_meteo.fetch(list(points), depart, hours)

    weather = [plan.weather(forecasts, depart) for plan in plans]
    scores = [plan.score(w, trip.load_lb) for plan, w in zip(plans, weather, strict=True)]
    order = ranking.rank(scores)
    best = order[0]
    return {
        "depart": _local(depart, trip.origin),
        "load_lb": trip.load_lb,
        "interval_miles": trip.interval,
        "truck_routes": all(route.truck for route in routes),
        "past_weather": depart < datetime.now(UTC) - timedelta(days=open_meteo.LIVE_KEEPS_DAYS),
        "routes": [
            _describe_route(plan, name, w, s, trip.load_lb, depart, order.index(i) + 1)
            for i, (plan, name, w, s) in enumerate(
                zip(plans, names(routes), weather, scores, strict=True)
            )
        ],
        "recommendation": {
            "route": best,
            "decided_by": ranking.deciding_criterion(scores, order),
            "safe": scores[best].miles[Risk.NO_TRAVEL] == 0,
            "minutes_over_fastest": round(
                (scores[best].travel_hours - min(s.travel_hours for s in scores)) * 60
            ),
            "later": _safer_departure(plans, forecasts, depart, trip, scores[best]),
        },
        "heatmap": _describe_heatmap(grid, forecasts, depart, trip.load_lb),
    }


def _place(route: Route, trip: TripRequest) -> Plan:
    rests = plan_rests(route) if trip.rest else []
    stops = place_checkpoints(route, trip.interval, rests)
    return Plan(route, rests, stops, [route.point_at(stop.mile) for stop in stops])


def _check_dates(depart: datetime, hours: float) -> None:
    last = datetime.now(UTC) + timedelta(days=open_meteo.FORECAST_DAYS)
    if depart < open_meteo.PAST_SINCE:
        raise TripError("Weather records start on 1 January 2022.", "too_early", "depart")
    if depart + timedelta(hours=max(hours, HEATMAP_HOURS) + MAX_DELAY_HOURS) > last:
        raise TripError(
            "This trip ends after the forecast does. Pick an earlier departure.",
            "too_late",
            "depart",
        )


def _safer_departure(
    plans: list[Plan],
    forecasts: dict[Point, Forecast],
    depart: datetime,
    trip: TripRequest,
    now: ranking.Score,
) -> dict | None:
    """The earliest later start with the fewest dangerous miles. None when waiting is no help."""
    if now.dangerous_miles == (0, 0, 0):
        return None
    options = []
    for delay in range(1, MAX_DELAY_HOURS + 1):
        later = depart + timedelta(hours=delay)
        scores = [plan.score(plan.weather(forecasts, later), trip.load_lb) for plan in plans]
        best = ranking.rank(scores)[0]
        options.append((scores[best].dangerous_miles, delay, best))
    dangerous, delay, route = min(options)
    if dangerous >= now.dangerous_miles:
        return None
    return {
        "delay_hours": delay,
        "depart": _local(depart + timedelta(hours=delay), trip.origin),
        "route": route,
        "no_travel_miles": dangerous[0],
        "severe_miles": dangerous[1],
        "high_miles": dangerous[2],
    }


def _describe_route(
    plan: Plan,
    name: str,
    weather: list[Weather | None],
    score: ranking.Score,
    load_lb: int,
    depart: datetime,
    place: int,
) -> dict:
    checkpoints = [
        _describe_checkpoint(stop, point, w, load_lb, depart)
        for stop, point, w in zip(plan.stops, plan.points, weather, strict=True)
    ]
    return {
        "rank": place,
        "via": name,
        "distance_miles": round(plan.route.distance, 1),
        "drive_minutes": round(plan.route.drive_hours * 60),
        "rest_minutes": round(sum(rest.hours for rest in plan.rests) * 60),
        "arrive": checkpoints[-1]["eta"],
        "average_risk": round(score.average_risk, 2),
        "miles_by_risk": [round(score.miles[risk], 1) for risk in Risk],
        "unknown_miles": round(score.unknown_miles, 1),
        "checkpoints": checkpoints,
        "segments": _segments(plan, checkpoints),
        "rests": [
            {
                "mile": round(rest.mile, 1),
                "hours": rest.drive_hour + sum(r.hours for r in plan.rests[:i]),
                "minutes": round(rest.hours * 60),
                "near": nearest_city(plan.route.point_at(rest.mile)),
            }
            for i, rest in enumerate(plan.rests)
        ],
    }


def _describe_checkpoint(
    stop: Stop, point: Point, weather: Weather | None, load_lb: int, depart: datetime
) -> dict:
    described = {
        "mile": round(stop.mile, 1),
        "lat": round(point[0], 5),
        "lon": round(point[1], 5),
        "near": nearest_city(point),
        "hours": round(stop.hours, 3),
        "eta": _local(depart + timedelta(hours=stop.hours), point),
        "risk": None,
        "cause": None,
        "load_rule": False,
        "weather": None,
    }
    if weather:
        result = rules.assess(weather, load_lb)
        described |= {
            "risk": result.risk,
            "cause": result.cause,
            "load_rule": result.load_rule,
            "weather": {
                "wind_mph": round(weather.wind_mph, 1),
                "gust_mph": None if weather.gust_mph is None else round(weather.gust_mph, 1),
                "rain_in_hr": round(weather.rain_in_hr, 2),
                "snow_in_hr": round(weather.snow_in_hr, 2),
            },
        }
    return described


def _segments(plan: Plan, checkpoints: list[dict]) -> list[dict]:
    """The route line cut where the risk changes, as [longitude, latitude] for the map."""
    pairs = zip(plan.stops, checkpoints, strict=True)
    segments = []
    for risk, group in groupby(pairs, key=lambda pair: pair[1]["risk"]):
        stops = [stop for stop, _ in group]
        line = plan.route.slice(stops[0].start, stops[-1].end)
        segments.append(
            {"risk": risk, "line": [[round(lon, 5), round(lat, 5)] for lat, lon in line]}
        )
    return segments


def _describe_heatmap(
    grid: Grid, forecasts: dict[Point, Forecast], depart: datetime, load_lb: int
) -> dict:
    """Hourly wind, rain and snow for each grid point, starting at the departure time."""
    wind, rain, snow = [], [], []
    for cell in grid.cells:
        forecast = forecasts[snap(grid.point(cell))]
        series = [forecast.at(depart + timedelta(hours=h)) for h in range(HEATMAP_HOURS + 1)]
        wind.append([w and round(w.wind_mph, 1) for w in series])
        rain.append([w and round(w.rain_in_hr, 3) for w in series])
        snow.append([w and round(w.snow_in_hr, 2) for w in series])
    return {
        "south": grid.south,
        "west": grid.west,
        "step": grid.step,
        "rows": grid.rows,
        "columns": grid.columns,
        "cells": grid.cells,
        "wind": wind,
        "rain": rain,
        "snow": snow,
        "limits": {"wind": rules.WIND_MPH, "rain": rules.RAIN_IN_HR, "snow": rules.SNOW_IN_HR},
        "wind_levels": rules.wind_levels(load_lb),
    }


def _timezone(point: Point) -> ZoneInfo:
    return ZoneInfo(get_tz(point[1], point[0]) or "UTC")


def _local(moment: datetime, point: Point) -> dict:
    """A moment as the driver's clock shows it there."""
    local = moment.astimezone(_timezone(point))
    return {"iso": local.isoformat(timespec="minutes"), "zone": local.tzname()}

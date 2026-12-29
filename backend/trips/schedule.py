"""Where the truck is, and when: checkpoints along a route with arrival times."""

from dataclasses import dataclass

from .route import Route

# US hours-of-service limits for one driver (49 CFR 395.3).
BREAK_AFTER_HOURS, BREAK_HOURS = 8.0, 0.5
SLEEP_AFTER_HOURS, SLEEP_HOURS = 11.0, 10.0


@dataclass(frozen=True, slots=True)
class Rest:
    mile: float
    drive_hour: float  # driving time already done when the rest starts
    hours: float


@dataclass(frozen=True, slots=True)
class Stop:
    """A checkpoint. It stands for the miles from `start` to `end` nearest to it."""

    mile: float
    start: float
    end: float
    hours: float  # hours after departure, rest included


def plan_rests(route: Route) -> list[Rest]:
    """A 30 minute break after 8 h of driving, and 10 h off after 11 h of driving."""
    rests, shift_start = [], 0.0
    while True:
        for after, length in ((BREAK_AFTER_HOURS, BREAK_HOURS), (SLEEP_AFTER_HOURS, SLEEP_HOURS)):
            at = shift_start + after
            if at >= route.drive_hours:
                return rests
            rests.append(Rest(route.mile_at_hour(at), at, length))
        shift_start += SLEEP_AFTER_HOURS


def place_checkpoints(route: Route, interval: float, rests: list[Rest]) -> list[Stop]:
    """One checkpoint at the origin, one every `interval` miles, and one at the destination."""
    miles = [i * interval for i in range(int(route.distance / interval) + 1)]
    # A last checkpoint almost on top of the destination would only repeat it.
    if len(miles) > 1 and route.distance - miles[-1] < interval * 0.1:
        miles.pop()
    miles.append(route.distance)

    stops = []
    for i, mile in enumerate(miles):
        start = (miles[i - 1] + mile) / 2 if i else 0.0
        end = (mile + miles[i + 1]) / 2 if i < len(miles) - 1 else mile
        driven = route.hours_at(mile)
        rested = sum(rest.hours for rest in rests if rest.drive_hour < driven)
        stops.append(Stop(mile, start, end, driven + rested))
    return stops

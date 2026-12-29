"""A drivable route: its shape, and how far and how long it is to each point of that shape."""

from bisect import bisect_left, bisect_right
from collections import Counter
from dataclasses import dataclass

from .geo import Point, haversine, interpolate, lerp_point, simplify


@dataclass(frozen=True)
class Route:
    points: list[Point]
    miles: list[float]  # distance from the origin at each point
    hours: list[float]  # driving time from the origin at each point, without rest
    highways: dict[str, float]  # miles on each numbered highway, such as {"I-80": 640.0}
    truck: bool  # False when the source only knows car routes

    @property
    def distance(self) -> float:
        return self.miles[-1]

    @property
    def drive_hours(self) -> float:
        return self.hours[-1]

    def point_at(self, mile: float) -> Point:
        i = min(max(bisect_right(self.miles, mile), 1), len(self.miles) - 1)
        span = self.miles[i] - self.miles[i - 1]
        t = min(1.0, (mile - self.miles[i - 1]) / span) if span else 0.0
        return lerp_point(self.points[i - 1], self.points[i], t)

    def hours_at(self, mile: float) -> float:
        return interpolate(mile, self.miles, self.hours)

    def mile_at_hour(self, hour: float) -> float:
        return interpolate(hour, self.hours, self.miles)

    def slice(self, start: float, end: float, tolerance: float = 0.0008) -> list[Point]:
        """The shape between two miles, thinned to about 90 m for drawing."""
        lo, hi = bisect_right(self.miles, start), bisect_left(self.miles, end)
        return simplify([self.point_at(start), *self.points[lo:hi], self.point_at(end)], tolerance)

    def cells(self, size: float = 0.05) -> frozenset[tuple[int, int]]:
        """Map squares (about 3 miles) the route crosses. Used to compare routes."""
        steps = max(1, int(self.distance / 1.5))
        points = (self.point_at(self.distance * i / steps) for i in range(steps + 1))
        return frozenset((round(lat / size), round(lon / size)) for lat, lon in points)

    def backtrack_miles(self) -> float:
        """Miles driven twice, which happens when a via point sits on a dead-end detour."""
        seen: dict[tuple[int, int], float] = {}
        repeated, last = 0.0, 0.0
        for point, mile in zip(self.points, self.miles, strict=True):
            if mile - last < 0.5:
                continue
            square = (round(point[0] / 0.004), round(point[1] / 0.004))
            if mile - seen.setdefault(square, mile) > 4:
                repeated += min(mile - last, 2.0)
            last = mile
        return repeated


def measure(points: list[Point]) -> list[float]:
    miles = [0.0]
    for a, b in zip(points, points[1:], strict=False):
        miles.append(miles[-1] + haversine(a, b))
    return miles


def join(parts: list[Route]) -> Route:
    """Put consecutive legs together into one route."""
    points, miles, hours = list(parts[0].points), list(parts[0].miles), list(parts[0].hours)
    for part in parts[1:]:
        mile0, hour0 = miles[-1], hours[-1]
        points += part.points
        miles += [mile0 + m for m in part.miles]
        hours += [hour0 + h for h in part.hours]
    highways = sum((Counter(part.highways) for part in parts), Counter())
    return Route(points, miles, hours, dict(highways), all(p.truck for p in parts))


def names(routes: list[Route]) -> list[str]:
    """
    Up to three highways that describe each route, such as "I-80, I-76".
    After the longest one, highways the other routes do not use are preferred, so three
    similar routes read differently.
    """
    main = [
        [name for name, miles in Counter(r.highways).most_common() if miles >= 0.05 * r.distance]
        for r in routes
    ]
    labels = []
    for i, own in enumerate(main):
        shared = {name for j, other in enumerate(main) if j != i for name in other}
        picked = sorted(own, key=lambda name: (name != own[0], name in shared))[:3]
        labels.append(", ".join(name for name in own if name in picked))
    return labels

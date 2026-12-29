"""Small geometry helpers. Points are (latitude, longitude) in degrees, distances in miles."""

import math
from bisect import bisect_right
from collections.abc import Sequence

Point = tuple[float, float]

EARTH_DIAMETER_MI = 7917.5
MILES_PER_DEGREE = 69.0


def haversine(a: Point, b: Point) -> float:
    lat1, lat2 = math.radians(a[0]), math.radians(b[0])
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2
    )
    return EARTH_DIAMETER_MI * math.asin(math.sqrt(h))


def interpolate(x: float, xs: Sequence[float], ys: Sequence[float]) -> float:
    """Linear interpolation of y at x. `xs` must not decrease; x is clamped to its range."""
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    i = bisect_right(xs, x)
    span = xs[i] - xs[i - 1]
    return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / span


def lerp_point(a: Point, b: Point, t: float) -> Point:
    return a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t


def offset_from_line(a: Point, b: Point, fraction: float) -> Point:
    """The midpoint of a-b pushed sideways by `fraction` of its length."""
    mid = lerp_point(a, b, 0.5)
    squash = math.cos(math.radians(mid[0]))
    dx, dy = (b[1] - a[1]) * squash, b[0] - a[0]
    return mid[0] + dx * fraction, mid[1] - dy * fraction / squash


def decode_polyline(text: str, precision: int) -> list[Point]:
    scale = 10**precision
    points, lat, lon, i = [], 0, 0, 0
    while i < len(text):
        deltas = []
        for _ in range(2):
            shift = value = 0
            while True:
                byte = ord(text[i]) - 63
                i += 1
                value |= (byte & 0x1F) << shift
                shift += 5
                if byte < 0x20:
                    break
            deltas.append(~(value >> 1) if value & 1 else value >> 1)
        lat, lon = lat + deltas[0], lon + deltas[1]
        points.append((lat / scale, lon / scale))
    return points


def simplify(points: Sequence[Point], tolerance: float) -> list[Point]:
    """Douglas-Peucker with a tolerance in degrees. Iterative, so long routes are safe."""
    if len(points) < 3:
        return list(points)
    keep = {0, len(points) - 1}
    stack = [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        (y1, x1), (y2, x2) = points[first], points[last]
        squash = math.cos(math.radians(y1))
        dx, dy = (x2 - x1) * squash, y2 - y1
        length = dx * dx + dy * dy
        worst, index = tolerance * tolerance, -1
        for i in range(first + 1, last):
            px, py = (points[i][1] - x1) * squash, points[i][0] - y1
            t = max(0.0, min(1.0, (px * dx + py * dy) / length)) if length else 0.0
            gap = (px - t * dx) ** 2 + (py - t * dy) ** 2
            if gap > worst:
                worst, index = gap, i
        if index > 0:
            keep.add(index)
            stack += [(first, index), (index, last)]
    return [points[i] for i in sorted(keep)]

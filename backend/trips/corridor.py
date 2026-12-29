"""The grid of weather points behind the heatmap: only squares close to one of the routes."""

import math
from dataclasses import dataclass

from .geo import MILES_PER_DEGREE, Point
from .route import Route

HEATMAP_HOURS = 48
HALF_WIDTH_MILES = 45
STEPS_DEGREES = (0.25, 0.35, 0.5, 0.7, 0.9, 1.2, 1.6, 2.0, 2.5)


@dataclass(frozen=True)
class Grid:
    south: float
    west: float
    step: float  # degrees of latitude and longitude between points
    rows: int
    columns: int
    cells: list[int]  # row * columns + column, rows counted from the south

    def point(self, cell: int) -> Point:
        row, column = divmod(cell, self.columns)
        return round(self.south + row * self.step, 4), round(self.west + column * self.step, 4)


def build_grid(routes: list[Route], max_cells: int) -> Grid:
    """The finest grid that covers the corridor with at most `max_cells` points."""
    samples = [
        route.point_at(route.distance * i / steps)
        for route in routes
        for steps in [max(2, int(route.distance / 12))]
        for i in range(steps + 1)
    ]
    for step in STEPS_DEGREES:
        # Reaching a full square past the edge keeps the drawn corridor filled to its border.
        grid = _grid(samples, step, max(HALF_WIDTH_MILES, step * MILES_PER_DEGREE))
        if len(grid.cells) <= max_cells:
            break
    return grid


def _grid(samples: list[Point], step: float, reach: float) -> Grid:
    chosen = set()
    for lat, lon in samples:
        miles_per_lon = MILES_PER_DEGREE * math.cos(math.radians(lat))
        d_lat, d_lon = reach / MILES_PER_DEGREE, reach / miles_per_lon
        for row in range(math.ceil((lat - d_lat) / step), math.floor((lat + d_lat) / step) + 1):
            for column in range(
                math.ceil((lon - d_lon) / step), math.floor((lon + d_lon) / step) + 1
            ):
                dy = (row * step - lat) * MILES_PER_DEGREE
                dx = (column * step - lon) * miles_per_lon
                if dx * dx + dy * dy <= reach * reach:
                    chosen.add((row, column))
    south, west = min(r for r, _ in chosen), min(c for _, c in chosen)
    rows = max(r for r, _ in chosen) - south + 1
    columns = max(c for _, c in chosen) - west + 1
    cells = sorted((r - south) * columns + c - west for r, c in chosen)
    return Grid(round(south * step, 4), round(west * step, 4), step, rows, columns, cells)

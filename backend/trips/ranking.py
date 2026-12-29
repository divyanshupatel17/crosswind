"""Scores a route from its checkpoints and picks the best one, in the order the brief gives."""

from collections.abc import Sequence
from dataclasses import dataclass

from .rules import Risk


@dataclass(frozen=True)
class Score:
    miles: dict[Risk, float]  # miles driven at each risk level
    unknown_miles: float  # miles without a forecast
    average_risk: float  # 0 (Low) to 4 (No Travel), weighted by miles
    travel_hours: float

    @property
    def dangerous_miles(self) -> tuple[int, int, int]:
        """Whole No Travel, Severe and High miles."""
        return tuple(round(self.miles[r]) for r in (Risk.NO_TRAVEL, Risk.SEVERE, Risk.HIGH))

    @property
    def rank_key(self) -> tuple:
        """
        No Travel miles come first: the brief forbids them, so they outrank Severe.
        Miles are whole and the average has one decimal, so a difference too small to
        matter on the road never beats a shorter trip.
        """
        return (*self.dangerous_miles, round(self.average_risk, 1), self.travel_hours)


CRITERIA = ("no_travel_miles", "severe_miles", "high_miles", "average_risk", "travel_time")


def score(risks: Sequence[tuple[float, Risk | None]], travel_hours: float) -> Score:
    """`risks` holds (miles, risk) for each checkpoint. A risk of None has no forecast."""
    miles = dict.fromkeys(Risk, 0.0)
    unknown = 0.0
    for length, risk in risks:
        if risk is None:
            unknown += length
        else:
            miles[risk] += length
    known = sum(miles.values())
    average = sum(risk * length for risk, length in miles.items()) / known if known else 0.0
    return Score(miles, unknown, average, travel_hours)


def rank(scores: Sequence[Score]) -> list[int]:
    """Route indexes, best first. Routes with gaps in the forecast go last."""
    return sorted(range(len(scores)), key=lambda i: (_gaps(scores[i]), scores[i].rank_key))


def deciding_criterion(scores: Sequence[Score], order: Sequence[int]) -> str:
    """The rule that decided it: why not the fastest route, or if that won, why not the next."""
    if len(order) < 2:
        return "only_route"
    best = scores[order[0]]
    fastest = min(scores, key=lambda s: s.travel_hours)
    rival = scores[order[1]] if fastest is best else fastest
    if _gaps(best) != _gaps(rival):
        return "forecast_coverage"
    for name, a, b in zip(CRITERIA, best.rank_key, rival.rank_key, strict=True):
        if a != b:
            return name
    return "travel_time"


def _gaps(value: Score) -> bool:
    return value.unknown_miles > 0.05 * (value.unknown_miles + sum(value.miles.values()))

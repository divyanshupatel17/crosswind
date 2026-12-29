from trips.ranking import deciding_criterion, rank, score
from trips.rules import Risk

LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = Risk


def test_miles_and_average_are_weighted_by_distance():
    result = score([(90, LOW), (10, SEVERE)], 2)
    assert result.miles[SEVERE] == 10
    assert result.average_risk == 0.3


def test_fewest_severe_miles_beats_everything_after_it():
    short_severe = score([(10, SEVERE), (290, LOW)], 5)
    long_high = score([(200, HIGH), (300, MODERATE)], 9)
    assert rank([short_severe, long_high]) == [1, 0]
    assert deciding_criterion([short_severe, long_high], [1, 0]) == "severe_miles"


def test_then_fewest_high_miles():
    a = score([(50, HIGH), (250, LOW)], 5)
    b = score([(25, HIGH), (375, MODERATE)], 7)
    assert rank([a, b]) == [1, 0]
    assert deciding_criterion([a, b], [1, 0]) == "high_miles"


def test_then_lowest_average_risk():
    a = score([(150, MODERATE), (150, LOW)], 5)
    b = score([(30, MODERATE), (370, LOW)], 7)
    assert rank([a, b]) == [1, 0]
    assert deciding_criterion([a, b], [1, 0]) == "average_risk"


def test_then_shortest_travel_time():
    a, b = score([(300, LOW)], 6), score([(280, LOW)], 5)
    assert rank([a, b]) == [1, 0]
    assert deciding_criterion([a, b], [1, 0]) == "travel_time"


def test_no_travel_miles_rank_last():
    closed = score([(1, NO_TRAVEL), (299, LOW)], 4)
    severe = score([(300, SEVERE)], 9)
    assert rank([closed, severe]) == [1, 0]


def test_a_tiny_risk_difference_does_not_beat_a_faster_trip():
    fast = score([(300.0, LOW), (6.0, MODERATE)], 5)
    slow = score([(420.0, LOW)], 8)
    assert rank([slow, fast]) == [1, 0]


def test_a_route_without_a_forecast_is_never_called_safest():
    unknown = score([(300, None)], 4)
    known = score([(300, HIGH)], 6)
    assert rank([unknown, known]) == [1, 0]


def test_the_reason_compares_with_the_fastest_route():
    stormy = score([(300, SEVERE)], 5)
    best, slower = score([(320, LOW)], 6), score([(340, LOW)], 7)
    assert deciding_criterion([stormy, best, slower], [1, 2, 0]) == "severe_miles"

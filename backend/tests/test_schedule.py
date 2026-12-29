import pytest

from trips.schedule import place_checkpoints, plan_rests

from .conftest import straight_route


@pytest.mark.parametrize("interval", [10, 25, 50])
def test_checkpoints_sit_on_the_interval_and_cover_every_mile_once(interval):
    route = straight_route(312)
    stops = place_checkpoints(route, interval, [])
    assert [stop.mile for stop in stops[:-1]] == [i * interval for i in range(len(stops) - 1)]
    assert stops[-1].mile == route.distance
    assert stops[0].start == 0
    assert all(a.end == b.start for a, b in zip(stops, stops[1:], strict=False))
    assert sum(stop.end - stop.start for stop in stops) == pytest.approx(route.distance)


def test_arrival_time_follows_the_driving_time():
    stops = place_checkpoints(straight_route(200, mph=50), 50, [])
    assert [round(stop.hours, 2) for stop in stops] == [0, 1, 2, 3, 4]


def test_a_short_trip_still_has_both_ends():
    assert len(place_checkpoints(straight_route(6), 50, [])) == 2


def test_no_rest_under_eight_hours():
    assert plan_rests(straight_route(390, mph=50)) == []


def test_rests_follow_the_driving_limits():
    rests = plan_rests(straight_route(1200, mph=50))  # 24 hours of driving
    assert [(round(r.drive_hour), r.hours) for r in rests] == [
        (8, 0.5),
        (11, 10),
        (19, 0.5),
        (22, 10),
    ]


def test_rest_delays_only_the_checkpoints_after_it():
    route = straight_route(600, mph=50)
    stops = place_checkpoints(route, 50, plan_rests(route))
    by_mile = {round(stop.mile): stop.hours for stop in stops}
    assert by_mile[400] == pytest.approx(8)
    assert by_mile[450] == pytest.approx(9.5)
    assert by_mile[600] == pytest.approx(12 + 10.5, abs=0.01)

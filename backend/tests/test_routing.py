import httpx
import pytest

from trips import routing
from trips.errors import ProviderError, TripError
from trips.geo import decode_polyline, offset_from_line, simplify
from trips.providers.valhalla import _to_route, highway_miles
from trips.route import names

from .conftest import straight_route

HERE, THERE = (40.0, -100.0), (40.0, -95.0)


def test_near_copies_are_left_out():
    routes = [
        straight_route(300),
        straight_route(301),
        straight_route(320, lat=41),
        straight_route(340, lat=39),
    ]
    chosen = routing.choose_distinct(routes)
    assert [round(r.distance) for r in chosen] == [300, 320, 340]


def test_a_route_over_twice_as_slow_is_not_offered():
    chosen = routing.choose_distinct([straight_route(300), straight_route(700, lat=41)])
    assert len(chosen) == 1


def test_side_routes_fill_up_to_three(monkeypatch):
    def find(stops, alternates=0):
        lat = stops[1][0] if len(stops) == 3 else 40.0
        return [straight_route(300 + abs(lat - 40) * 20, lat=lat)]

    monkeypatch.setattr(routing.valhalla, "find_routes", find)
    monkeypatch.setattr(routing.valhalla, "snap_to_highways", lambda points: [None] * len(points))
    assert len(routing.find_routes(HERE, THERE)) == 3


def test_car_routes_are_used_when_truck_routing_is_down(monkeypatch):
    def down(*_, **__):
        raise httpx.ConnectTimeout("down")

    monkeypatch.setattr(routing.valhalla, "find_routes", down)
    monkeypatch.setattr(routing.valhalla, "snap_to_highways", down)
    monkeypatch.setattr(routing.osrm, "find_routes", lambda *_: [straight_route(300)])
    assert len(routing.find_routes(HERE, THERE)) == 1

    monkeypatch.setattr(routing.osrm, "find_routes", down)
    with pytest.raises(ProviderError):
        routing.find_routes(THERE, HERE)


def test_no_road_is_a_clear_error(monkeypatch):
    monkeypatch.setattr(routing.valhalla, "find_routes", lambda *_: [])
    monkeypatch.setattr(routing.osrm, "find_routes", lambda *_: [])
    with pytest.raises(TripError, match="No road connects"):
        routing.find_routes(HERE, THERE)


def test_highway_spellings_are_merged():
    miles = {"I 90 East": 80, "I-90": 40, "US-20": 60, "Main Street": 90}
    assert highway_miles(miles) == {"I-90": 120, "US-20": 60}


def test_similar_routes_get_names_that_tell_them_apart():
    first = straight_route(300, highways={"I-80": 200, "I-76": 90, "I-88": 5})
    second = straight_route(310, highways={"I-80": 180, "I-76": 90, "I-88": 40})
    assert names([first, second]) == ["I-80, I-76", "I-80, I-76, I-88"]


def test_polyline_and_geometry():
    assert decode_polyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@", 5) == [
        (38.5, -120.2),
        (40.7, -120.95),
        (43.252, -126.453),
    ]
    side = offset_from_line((40, -100), (40, -90), 0.1)
    assert abs(side[0] - 40) == pytest.approx(0.766, abs=0.01)
    assert side[1] == pytest.approx(-95)
    assert simplify([(0, 0), (0, 1), (0, 2), (1, 2)], 0.01) == [(0, 0), (0, 2), (1, 2)]


def test_a_truck_never_averages_more_than_65_mph():
    # One leg of about 69 miles that the server drives in 45 minutes.
    step = {"begin_shape_index": 0, "end_shape_index": 1, "time": 2700, "length": 69}
    route = _to_route({"legs": [{"shape": "__lhkA~nov}D_c`|@?", "maneuvers": [step]}]})
    assert route.distance / route.drive_hours == pytest.approx(65)

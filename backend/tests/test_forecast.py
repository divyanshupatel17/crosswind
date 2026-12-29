import pytest

from trips.providers.open_meteo import _to_forecast, snap

from .conftest import START, forecast, hour


def test_wind_is_interpolated_between_hours():
    assert forecast(wind=[10.0, 20.0]).at(hour(0.25)).wind_mph == 12.5


def test_rain_uses_the_hour_the_truck_is_in():
    rain = forecast(rain=[0.0, 0.4, 0.0])
    assert [rain.at(hour(h)).rain_in_hr for h in (0.9, 1.0, 1.9, 2.0)] == [0, 0.4, 0.4, 0]


def test_provider_totals_are_moved_to_the_start_of_their_hour():
    # Open-Meteo stamps 0.3 in at 13:00 for rain that fell from 12:00 to 13:00.
    result = _to_forecast(
        {
            "wind_speed_10m": [5, 5, 5],
            "wind_gusts_10m": [9, 9, 9],
            "rain": [0.0, 0.1, 0.0],
            "showers": [0.0, 0.2, 0.0],
            "snowfall": [0.0, 1.5, 0.0],
        },
        START,
    )
    assert result.at(hour(0.5)).rain_in_hr == pytest.approx(0.3)
    assert result.at(hour(0.5)).snow_in_hr == 1.5
    assert result.at(hour(1.5)).rain_in_hr == 0


def test_missing_weather_is_unknown_not_calm():
    assert forecast(wind=[None]).at(hour(0)) is None
    assert forecast(hours=10).at(hour(11)) is None


def test_nearby_points_share_a_forecast():
    assert snap((41.8781, -87.6298)) == snap((41.8799, -87.6401)) == (41.9, -87.65)

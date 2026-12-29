from rest_framework import serializers

from .geo import haversine
from .planner import TripRequest

INTERVALS = (10, 25, 50)
MAX_LOAD_LB = 80_000


class PointField(serializers.CharField):
    """A "latitude,longitude" pair, rounded to about 40 ft so equal places share a cache entry."""

    default_error_messages = {"point": "Pick a place from the list."}

    def to_internal_value(self, data):
        try:
            lat, lon = (
                round(float(part), 4) for part in super().to_internal_value(data).split(",")
            )
        except ValueError:
            self.fail("point")
        if not (14 <= lat <= 72 and -170 <= lon <= -50):
            self.fail("point")
        return lat, lon


class TripSerializer(serializers.Serializer):
    origin = PointField(error_messages={"required": "Enter where the trip starts."})
    destination = PointField(error_messages={"required": "Enter where the trip ends."})
    depart = serializers.RegexField(
        r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$",
        error_messages={
            "required": "Enter a departure date and time.",
            "invalid": "Enter a departure date and time.",
        },
    )
    load = serializers.IntegerField(
        min_value=0,
        max_value=MAX_LOAD_LB,
        error_messages={
            "required": "Enter the load weight in pounds.",
            "invalid": "Enter the load weight in pounds.",
            "min_value": "The load weight cannot be below 0 lb.",
            "max_value": f"Enter a load weight up to {MAX_LOAD_LB:,} lb.",
        },
    )
    interval = serializers.ChoiceField(choices=INTERVALS, default=25)
    rest = serializers.BooleanField(default=True)

    def validate_depart(self, value):
        return serializers.DateTimeField(default_timezone=None).to_internal_value(value)

    def validate(self, data):
        if haversine(data["origin"], data["destination"]) < 1:
            raise serializers.ValidationError(
                {"destination": "The destination is the same place as the origin."}
            )
        return data

    def to_trip(self) -> TripRequest:
        data = self.validated_data
        return TripRequest(
            data["origin"],
            data["destination"],
            data["depart"].replace(tzinfo=None),
            data["load"],
            int(data["interval"]),
            data["rest"],
        )

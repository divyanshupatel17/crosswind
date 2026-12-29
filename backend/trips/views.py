from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework.views import APIView

from .places import search
from .planner import plan_trip
from .serializers import TripSerializer


@api_view(["GET"])
def health(request):
    return Response({"ok": True})


class PlacesView(APIView):
    """GET /api/places?q=denv"""

    throttle_scope = "places"

    def get(self, request):
        found = search(request.query_params.get("q", "")[:120])
        return Response({"places": found}, headers=_cache_for(86_400))


class PlanView(APIView):
    """GET /api/plan?origin=lat,lon&destination=lat,lon&depart=YYYY-MM-DDTHH:MM&load=42000"""

    throttle_scope = "plan"

    def get(self, request):
        form = TripSerializer(data=request.query_params.dict())
        form.is_valid(raise_exception=True)
        plan = plan_trip(form.to_trip())
        return Response(plan, headers=_cache_for(_lifetime(plan)))


def _lifetime(plan: dict) -> int:
    """Car routes are a stand-in, so they expire fast. Past weather does not change."""
    if not plan["truck_routes"]:
        return 60
    return 30 * 86_400 if plan["past_weather"] else 600


def _cache_for(seconds: int) -> dict[str, str]:
    """Lets the CDN answer repeated searches."""
    return {"Cache-Control": f"public, max-age=60, s-maxage={seconds}"}

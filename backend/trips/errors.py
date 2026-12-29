"""Errors the user can act on, always sent as {"error": {"code", "message", ...}}."""

from rest_framework import status
from rest_framework.exceptions import APIException, Throttled, ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_handler


class TripError(APIException):
    status_code = status.HTTP_422_UNPROCESSABLE_ENTITY
    default_code = "trip_error"

    def __init__(
        self, message: str, code: str, field: str | None = None, retry_after: int | None = None
    ):
        super().__init__(message, code)
        self.field = field
        self.retry_after = retry_after


class ProviderError(TripError):
    """A routing, weather or place service did not answer."""

    status_code = status.HTTP_503_SERVICE_UNAVAILABLE


def exception_handler(exc, context) -> Response | None:
    response = drf_handler(exc, context)
    if response is None:
        return None
    if isinstance(exc, ValidationError):
        field, messages = next(iter(exc.detail.items()))
        error = {"code": "invalid", "message": str(messages[0]), "field": field}
    elif isinstance(exc, Throttled):
        error = {"code": "busy", "message": "Too many searches. Wait a minute and try again."}
    else:
        error = {"code": exc.get_codes(), "message": str(exc.detail)}
        for extra in ("field", "retry_after"):
            if getattr(exc, extra, None):
                error[extra] = getattr(exc, extra)
    response.data = {"error": error}
    response["Cache-Control"] = "no-store"
    return response

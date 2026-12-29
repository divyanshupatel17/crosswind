"""One shared HTTP client. Reusing connections saves a TLS handshake on every call."""

import logging
import time

import httpx

log = logging.getLogger("trips")

client = httpx.Client(
    timeout=httpx.Timeout(15, connect=4),
    headers={"User-Agent": "crosswind-truck-routing/1.0"},
    limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
)

RETRY_STATUS = {500, 502, 503, 504}


def request(method: str, url: str, *, attempts: int = 3, **kwargs) -> httpx.Response:
    """Send a request, trying again after a short wait when the service has a problem."""
    for attempt in range(1, attempts + 1):
        try:
            response = client.request(method, url, **kwargs)
            if response.status_code not in RETRY_STATUS or attempt == attempts:
                return response
            reason = f"HTTP {response.status_code}"
        except httpx.TransportError as error:
            # A service that is silent for 15 seconds will not get better by asking again.
            if attempt == attempts or isinstance(error, httpx.TimeoutException):
                raise
            reason = type(error).__name__
        log.warning("%s from %s, attempt %d", reason, httpx.URL(url).host, attempt)
        time.sleep(attempt)
    raise AssertionError("unreachable")

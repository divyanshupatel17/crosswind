"""Address search from Photon (OpenStreetMap data)."""

from .http import request

URL = "https://photon.komoot.io/api/"
US_AND_CANADA = "-168,24,-52,72"


def search(text: str, limit: int) -> list[dict]:
    response = request(
        "GET",
        URL,
        attempts=1,
        params={"q": text, "limit": limit * 2, "lang": "en", "bbox": US_AND_CANADA},
    )
    response.raise_for_status()
    places, seen = [], set()
    for feature in response.json()["features"]:
        info = feature["properties"]
        if info.get("countrycode") not in ("US", "CA"):
            continue
        street = " ".join(filter(None, (info.get("housenumber"), info.get("street"))))
        label = info.get("name") or street
        detail = ", ".join(
            dict.fromkeys(
                part
                for part in (street, info.get("city"), info.get("state"), info.get("postcode"))
                if part and part != label
            )
        )
        if not label or (label, detail) in seen:
            continue
        seen.add((label, detail))
        lon, lat = feature["geometry"]["coordinates"]
        places.append(
            {"label": label, "detail": detail, "lat": round(lat, 5), "lon": round(lon, 5)}
        )
    return places[:limit]

# Crosswind

Weather-aware truck routing. Enter a trip, a departure time and a load weight. Crosswind compares
three truck routes by the weather at the hour the truck reaches each checkpoint, and recommends the
safest one.

**Live app: [crosswind-routing.vercel.app](https://crosswind-routing.vercel.app)**

![Three routes from Denver to Salt Lake City during the wind storm of March 12, 2026](docs/crosswind.webp)

The screenshot is a real storm. I-80 is the fastest way to Salt Lake City, but it has 40 No Travel
miles for a 44,000 lb load. I-70 takes 7 minutes longer and has none, so it wins.

## What it does

- Finds three clearly different truck routes, with free truck routing data.
- Checks wind, rain and snow every 10, 25 or 50 miles, at the arrival time of each checkpoint.
- Applies the risk table and the load rules, then ranks the routes and says why the best one won.
- Shows routes, checkpoints, risk levels and ETAs on a map, with a summary card for each route.
- Draws a weather heatmap along the corridor. The slider covers 0 to 48 hours, and Play runs it.
- Suggests a later departure when that avoids the dangerous miles.
- Replays past storms: pick a departure date from 2022 on.

## Run it

You need [uv](https://docs.astral.sh/uv/) and Node 24 or later. No API keys, no database.

```bash
cd backend && uv sync && uv run python manage.py runserver
```

```bash
cd frontend && npm install && npm run dev
```

Open http://localhost:5173.

| Check | Backend | Frontend |
| --- | --- | --- |
| Tests | `uv run pytest` | `npm test` |
| Lint | `uv run ruff check .` | `npm run lint` |

## How it works

```
React + MapLibre  ──  GET /api/plan  ──  Django
                                          1. routing.py    three distinct routes    Valhalla, OSRM
                                          2. schedule.py   checkpoints, rests, ETAs
                                          3. open_meteo.py hourly weather           Open-Meteo
                                          4. rules.py      risk of each checkpoint
                                          5. ranking.py    score and pick
                                          6. corridor.py   grid for the heatmap
```

- **Every rule is in one place.** `rules.py` holds the thresholds. The API sends them to the map, so
  the heatmap and the checkpoints cannot disagree.
- **The heatmap runs on the graphics card.** All 49 hours sit in one 3D texture. Moving the slider
  changes one number, so there are no requests and no redrawing in JavaScript.
- **One weather request per search.** Checkpoints and heatmap points are merged first.

## Decisions

| Question in the brief | Choice |
| --- | --- |
| A value on two bands, such as 0.25 in/hr | The higher risk counts. No Travel starts above 1.00 and 3.0, as written. |
| Several conditions at one checkpoint | The worst one sets the risk. |
| Where No Travel ranks | Before Severe miles. A route the rules forbid should never win on Severe miles. |
| Miles at each risk | Each mile belongs to the nearest checkpoint. |
| Nearly equal routes | Miles are compared whole and the average with one decimal, so tiny differences do not beat a shorter trip. |
| Wind speed | Sustained wind sets the risk. Gusts are shown next to it. |
| Long trips | 30 minutes of rest after 8 hours of driving and 10 hours after 11, because they change every ETA after them. It can be switched off. |
| Times | The departure is local time at the origin. Each ETA is local time at that checkpoint. |

## Limits

- The free truck routing server covers trips up to 930 miles in a straight line. Longer trips, or
  times when it is down, use car routes, and the app says so.
- Truck size is fixed: 13'6" high, 8'6" wide, 80,000 lb. Speeds are capped at 65 mph. Traffic is not
  included.
- The forecast covers the next 15 days. Past storms use the archive of real forecasts.

## Data

Truck routes by [Valhalla](https://valhalla.github.io/valhalla/) on the FOSSGIS server, car routes by
[OSRM](https://project-osrm.org). Weather by [Open-Meteo](https://open-meteo.com) (CC BY 4.0). Place search by
[Photon](https://photon.komoot.io) and [GeoNames](https://www.geonames.org) (CC BY 4.0). Map by
[OpenFreeMap](https://openfreemap.org), © [OpenStreetMap](https://www.openstreetmap.org/copyright)
contributors.

## Author

**Divyanshu Patel**, full-stack engineer.
[divyanshupatel.com](https://divyanshupatel.com) ·
[LinkedIn](https://linkedin.com/in/patel-divyanshu) ·
[GitHub](https://github.com/divyanshupatel17) ·
divyanshupatel.dev@gmail.com

[MIT license](LICENSE)

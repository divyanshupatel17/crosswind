import type { FeatureCollection, LineString, Point } from 'geojson'
import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  LayerSpecification,
  Map,
} from 'maplibre-gl'
import { RISKS, UNKNOWN } from '../lib/risk'
import type { Plan, Route } from '../lib/types'

const ROUTES = 'routes'
const CHECKPOINTS = 'checkpoints'
export const ROUTE_HIT = 'route-hit'
export const CHECKPOINT_LAYER = 'checkpoint'

const riskColor: ExpressionSpecification = [
  'match',
  ['get', 'risk'],
  ...RISKS.flatMap((risk, i) => [i, risk.color]),
  UNKNOWN.color,
] as unknown as ExpressionSpecification

const others = (selected: number): FilterSpecification => ['!=', ['get', 'route'], selected]
const chosen = (selected: number): FilterSpecification => ['==', ['get', 'route'], selected]

/** Lines get thicker as the map zooms in. */
const zoomed = (far: number, near: number): ExpressionSpecification => [
  'interpolate',
  ['linear'],
  ['zoom'],
  4,
  far,
  10,
  near,
]

const round = { 'line-cap': 'round', 'line-join': 'round' } as const

const LAYERS: LayerSpecification[] = [
  {
    id: 'other-casing',
    type: 'line',
    source: ROUTES,
    layout: round,
    paint: { 'line-color': '#fff', 'line-width': zoomed(5, 9) },
  },
  {
    id: 'other-line',
    type: 'line',
    source: ROUTES,
    layout: round,
    paint: { 'line-color': riskColor, 'line-width': zoomed(2.5, 5) },
  },
  {
    id: 'other-checkpoint',
    type: 'circle',
    source: CHECKPOINTS,
    paint: {
      'circle-radius': zoomed(1.6, 5),
      'circle-color': '#fff',
      'circle-stroke-color': riskColor,
      'circle-stroke-width': 1.25,
    },
  },
  {
    id: 'chosen-casing',
    type: 'line',
    source: ROUTES,
    layout: round,
    paint: { 'line-color': '#083b48', 'line-width': zoomed(8.5, 14) },
  },
  {
    id: 'chosen-line',
    type: 'line',
    source: ROUTES,
    layout: round,
    paint: { 'line-color': riskColor, 'line-width': zoomed(4.5, 8) },
  },
  {
    id: CHECKPOINT_LAYER,
    type: 'circle',
    source: CHECKPOINTS,
    paint: {
      'circle-radius': zoomed(2.6, 9),
      'circle-color': riskColor,
      'circle-stroke-color': '#fff',
      'circle-stroke-width': zoomed(1.2, 2.5),
    },
  },
  {
    id: ROUTE_HIT,
    type: 'line',
    source: ROUTES,
    paint: { 'line-color': '#000', 'line-width': 20, 'line-opacity': 0.001 },
  },
]

/** The first text layer of the base map. Our layers go under it so city names stay readable. */
export const firstLabel = (map: Map) =>
  map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id

export function showRoutes(map: Map, plan: Plan | undefined, selected: number) {
  const lines = plan ? lineFeatures(plan.routes) : empty<LineString>()
  const points = plan ? checkpointFeatures(plan.routes) : empty<Point>()
  if (!map.getSource(ROUTES)) {
    map.addSource(ROUTES, { type: 'geojson', data: lines })
    map.addSource(CHECKPOINTS, { type: 'geojson', data: points })
    const before = firstLabel(map)
    LAYERS.forEach((layer) => map.addLayer(layer, before))
  } else {
    map.getSource<GeoJSONSource>(ROUTES)!.setData(lines)
    map.getSource<GeoJSONSource>(CHECKPOINTS)!.setData(points)
  }
  selectRoute(map, selected)
}

export function selectRoute(map: Map, selected: number) {
  if (!map.getSource(ROUTES)) return
  for (const id of ['other-casing', 'other-line', 'other-checkpoint']) {
    map.setFilter(id, others(selected))
  }
  for (const id of ['chosen-casing', 'chosen-line', CHECKPOINT_LAYER]) {
    map.setFilter(id, chosen(selected))
  }
}

const empty = <T extends LineString | Point>(): FeatureCollection<T> => ({
  type: 'FeatureCollection',
  features: [],
})

const lineFeatures = (routes: Route[]): FeatureCollection<LineString> => ({
  type: 'FeatureCollection',
  features: routes.flatMap((route, i) =>
    route.segments.map(({ risk, line }) => ({
      type: 'Feature' as const,
      properties: { route: i, risk: risk ?? -1 },
      geometry: { type: 'LineString' as const, coordinates: line },
    })),
  ),
})

const checkpointFeatures = (routes: Route[]): FeatureCollection<Point> => ({
  type: 'FeatureCollection',
  features: routes.flatMap((route, i) =>
    route.checkpoints.map(({ risk, lat, lon }, index) => ({
      type: 'Feature' as const,
      properties: { route: i, index, risk: risk ?? -1 },
      geometry: { type: 'Point' as const, coordinates: [lon, lat] },
    })),
  ),
})

/** A checkpoint far from the other routes, so the three labels do not sit on each other. */
export function labelPosition(routes: Route[], index: number): [number, number] {
  const rest = routes.filter((_, i) => i !== index).flatMap((route) => route.checkpoints)
  const own = routes[index].checkpoints
  let best = own[Math.floor(own.length / 2)]
  let widest = 0
  for (const point of own.slice(1, -1)) {
    const gap = Math.min(
      ...rest.map((other) => Math.hypot(other.lat - point.lat, (other.lon - point.lon) * 0.77)),
    )
    if (Number.isFinite(gap) && gap > widest) {
      widest = gap
      best = point
    }
  }
  return [best.lon, best.lat]
}

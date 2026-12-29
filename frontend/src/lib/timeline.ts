import type { Route } from './types'

export type LngLat = [number, number]

/** Finds where the truck is on a route at any moment of the trip. */
export function buildTimeline(route: Route) {
  const line = route.segments.flatMap((segment, i) => (i ? segment.line.slice(1) : segment.line))
  const along = [0]
  for (let i = 1; i < line.length; i++) {
    along.push(along[i - 1] + flatDistance(line[i - 1], line[i]))
  }
  const scale = along[along.length - 1] / route.distance_miles

  // A rest is two moments at the same mile, so the truck stands still between them.
  const moments = [
    ...route.checkpoints.map(({ hours, mile }) => ({ hours, mile })),
    ...route.rests.flatMap(({ hours, minutes, mile }) => [
      { hours, mile },
      { hours: hours + minutes / 60, mile },
    ]),
  ].sort((a, b) => a.hours - b.hours || a.mile - b.mile)
  const times = moments.map((moment) => moment.hours)
  const places = moments.map((moment) => moment.mile)

  return {
    hours: times[times.length - 1],
    mileAt: (hours: number) => interpolate(hours, times, places),
    positionAt(hours: number): LngLat {
      const distance = interpolate(hours, times, places) * scale
      const i = indexAfter(distance, along)
      const span = along[i] - along[i - 1]
      const t = span ? (distance - along[i - 1]) / span : 0
      const [a, b] = [line[i - 1], line[i]]
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    },
  }
}

export type Timeline = ReturnType<typeof buildTimeline>

/** Good enough between points a few miles apart; only the ratio along the line matters. */
function flatDistance(a: LngLat, b: LngLat) {
  const squash = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180)
  return Math.hypot((b[0] - a[0]) * squash, b[1] - a[1])
}

function interpolate(x: number, xs: number[], ys: number[]) {
  if (x <= xs[0]) return ys[0]
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1]
  const i = indexAfter(x, xs)
  return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1])
}

function indexAfter(x: number, xs: number[]) {
  let low = 1
  let high = xs.length - 1
  while (low < high) {
    const middle = (low + high) >> 1
    if (xs[middle] > x) high = middle
    else low = middle + 1
  }
  return low
}

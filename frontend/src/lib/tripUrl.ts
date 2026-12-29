import { INTERVALS, type Interval, type Place, type Trip } from './types'

/** A trip lives in the address bar, so it can be reloaded, shared and reached with Back. */
export function tripToUrl(trip: Trip) {
  const params = new URLSearchParams({
    from: writePlace(trip.origin),
    to: writePlace(trip.destination),
    depart: trip.depart,
    load: String(trip.load),
    every: String(trip.interval),
  })
  if (!trip.rest) params.set('rest', 'off')
  return `?${params}`
}

export function tripFromUrl(search: string): Trip | null {
  const params = new URLSearchParams(search)
  const origin = readPlace(params.get('from'))
  const destination = readPlace(params.get('to'))
  const depart = params.get('depart') ?? ''
  const load = Number(params.get('load'))
  const interval = Number(params.get('every')) as Interval
  if (!origin || !destination || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(depart)) return null
  return {
    origin,
    destination,
    depart,
    load: Number.isFinite(load) ? load : 0,
    interval: INTERVALS.includes(interval) ? interval : 25,
    rest: params.get('rest') !== 'off',
  }
}

const writePlace = (place: Place) =>
  `${place.label}@${place.lat.toFixed(4)},${place.lon.toFixed(4)}`

function readPlace(text: string | null): Place | null {
  const match = text?.match(/^(.+)@(-?[\d.]+),(-?[\d.]+)$/)
  if (!match) return null
  return { label: match[1], detail: '', lat: Number(match[2]), lon: Number(match[3]) }
}

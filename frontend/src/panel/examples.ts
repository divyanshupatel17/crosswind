import { defaultDeparture } from '../lib/format'
import type { Place, Trip } from '../lib/types'

const place = (label: string, lat: number, lon: number): Place => ({ label, detail: '', lat, lon })

/** Two real past storms that reach the top risk levels, and one trip in the live forecast. */
export const EXAMPLES: { name: string; note: string; trip: () => Trip }[] = [
  {
    name: 'Denver to Salt Lake City',
    note: 'Wind storm of March 12, 2026',
    trip: () => ({
      origin: place('Denver, CO', 39.7392, -104.9847),
      destination: place('Salt Lake City, UT', 40.7608, -111.891),
      depart: '2026-03-12T06:00',
      load: 44_000,
      interval: 10,
      rest: true,
    }),
  },
  {
    name: 'Cleveland to Buffalo',
    note: 'Blizzard of December 23, 2022',
    trip: () => ({
      origin: place('Cleveland, OH', 41.4995, -81.6954),
      destination: place('Buffalo, NY', 42.8864, -78.8784),
      depart: '2022-12-23T14:00',
      load: 42_000,
      interval: 10,
      rest: true,
    }),
  },
  {
    name: 'Chicago to Denver',
    note: 'Tomorrow, live forecast',
    trip: () => ({
      origin: place('Chicago, IL', 41.85, -87.65),
      destination: place('Denver, CO', 39.7392, -104.9847),
      depart: defaultDeparture(),
      load: 42_000,
      interval: 25,
      rest: true,
    }),
  },
]

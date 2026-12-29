import { describe, expect, it } from 'vitest'
import { buildField, HOURS, mercatorX, mercatorY } from '../map/field'
import { defaultDeparture, duration, shortTime, timeAfter } from './format'
import { legendBands } from './risk'
import { buildTimeline } from './timeline'
import { tripFromUrl, tripToUrl } from './tripUrl'
import type { Checkpoint, Heatmap, Route, Trip } from './types'

const series = (value: number) => Array<number>(HOURS).fill(value)

const heatmap: Heatmap = {
  south: 40,
  west: -100,
  step: 0.5,
  rows: 3,
  columns: 3,
  // The top right corner is outside the corridor.
  cells: [0, 1, 2, 3, 4, 5, 6, 7],
  wind: [10, 20, 30, 10, 20, 30, 10, 20].map(series),
  rain: Array.from({ length: 8 }, () => series(0)),
  snow: Array.from({ length: 8 }, () => series(0)),
  limits: { wind: [25, 35, 45, 55], rain: [0.1, 0.25, 0.5, 1], snow: [0.5, 1, 2, 3] },
  wind_levels: [0, 1, 3, 4, 4],
}

describe('trip address', () => {
  const trip: Trip = {
    origin: { label: 'St. Louis, MO', detail: '', lat: 38.6273, lon: -90.1979 },
    destination: { label: 'Denver, CO', detail: '', lat: 39.7392, lon: -104.9847 },
    depart: '2026-12-31T08:00',
    load: 42_000,
    interval: 10,
    rest: false,
  }

  it('brings the same trip back', () => {
    expect(tripFromUrl(tripToUrl(trip))).toEqual(trip)
  })

  it('ignores a broken address', () => {
    expect(tripFromUrl('')).toBeNull()
    expect(tripFromUrl('?from=Denver&to=Buffalo&depart=soon')).toBeNull()
  })
})

describe('times', () => {
  const time = { iso: '2026-12-31T08:00-06:00', zone: 'CST' }

  it('shows the clock at that place, not the one of the viewer', () => {
    expect(shortTime(time)).toBe('Thu 8:00 AM CST')
    expect(timeAfter(time, 18)).toBe('Fri, Jan 1, 2:00 AM CST')
  })

  it('writes durations and the default departure', () => {
    expect([45, 60, 978].map(duration)).toEqual(['45 min', '1 h', '16 h 18 min'])
    expect(defaultDeparture(new Date(2026, 11, 31, 22))).toBe('2027-01-01T08:00')
  })
})

describe('timeline', () => {
  const at = (mile: number, hours: number) => ({ mile, hours }) as Checkpoint
  const route = {
    distance_miles: 100,
    checkpoints: [at(0, 0), at(50, 1), at(100, 12)],
    rests: [{ mile: 50, hours: 1, minutes: 600, near: null }],
    segments: [
      {
        risk: 0,
        line: [
          [-100, 40],
          [-99, 40],
        ],
      },
      {
        risk: 1,
        line: [
          [-99, 40],
          [-98, 40],
        ],
      },
    ],
  } as unknown as Route
  const timeline = buildTimeline(route)

  it('moves the truck with the driving time and stops it during a rest', () => {
    expect(timeline.mileAt(0.5)).toBe(25)
    expect(timeline.mileAt(6)).toBe(50)
    expect(timeline.mileAt(11.5)).toBe(75)
    expect(timeline.positionAt(6)[0]).toBeCloseTo(-99)
  })

  it('stays at the destination after arrival', () => {
    expect(timeline.positionAt(48)).toEqual([-98, 40])
  })
})

describe('heatmap', () => {
  it('passes through the forecast values and fills the squares without one', () => {
    const { bounds, width, height, data } = buildField(heatmap)
    const windAt = (lat: number, lon: number) => {
      const i = Math.floor(((mercatorX(lon) - bounds.x0) / (bounds.x1 - bounds.x0)) * width)
      const j = Math.floor(((mercatorY(lat) - bounds.y0) / (bounds.y1 - bounds.y0)) * height)
      return data[(j * width + i) * 4]
    }
    expect(windAt(40.5, -100)).toBeCloseTo(10, 0)
    expect(windAt(40.5, -99.5)).toBeGreaterThan(18)
    expect(windAt(40.5, -99.5)).toBeLessThan(22)
    expect(windAt(41, -99)).toBeGreaterThan(20)
    expect(data).toHaveLength(width * height * HOURS * 4)
  })

  it('shows the load rules in the wind legend', () => {
    expect(legendBands(heatmap, 'wind')).toEqual([
      { label: '<25', risk: 0 },
      { label: '25–34', risk: 1 },
      { label: '35–44', risk: 3 },
      { label: '45–54', risk: 4 },
      { label: '55+', risk: 4 },
    ])
    expect(legendBands(heatmap, 'rain').at(-1)).toEqual({ label: '>1.00', risk: 4 })
  })
})

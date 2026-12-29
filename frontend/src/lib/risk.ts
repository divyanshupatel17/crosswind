import type { Cause, Heatmap, Reason, Risk } from './types'

export const RISKS: { name: string; color: string; ink: string }[] = [
  { name: 'Low', color: '#2f9c7c', ink: '#1d6b54' },
  { name: 'Moderate', color: '#f0b429', ink: '#855a00' },
  { name: 'High', color: '#ec7a1c', ink: '#a04a00' },
  { name: 'Severe', color: '#cf2438', ink: '#b01a2d' },
  { name: 'No Travel', color: '#54206b', ink: '#54206b' },
]

export const UNKNOWN = { name: 'No forecast', color: '#8a979c', ink: '#55636a' }

export const riskOf = (risk: Risk | null) => (risk === null ? UNKNOWN : RISKS[risk])

export const UNITS: Record<Cause, string> = { wind: 'mph', rain: 'in/hr', snow: 'in/hr' }

export interface LegendBand {
  risk: Risk
  label: string
}

/** The legend for one weather type, with the load rules already applied to wind. */
export function legendBands(heatmap: Heatmap, cause: Cause): LegendBand[] {
  const limits = heatmap.limits[cause]
  const digits = cause === 'rain' ? 2 : cause === 'snow' ? 1 : 0
  const show = (value: number) => value.toFixed(digits)
  const last = cause === 'wind' ? `${show(limits[3])}+` : `>${show(limits[3])}`
  return [
    `<${show(limits[0])}`,
    ...limits.slice(1).map((limit, i) => {
      const end = cause === 'wind' ? limit - 1 : limit
      return `${show(limits[i])}–${show(end)}`
    }),
    last,
  ].map((label, band) => ({
    label,
    risk: cause === 'wind' ? heatmap.wind_levels[band] : (band as Risk),
  }))
}

export const REASONS: Record<Reason, string> = {
  no_travel_miles: 'Fewest No Travel miles',
  severe_miles: 'Fewest Severe miles',
  high_miles: 'Fewest High miles',
  average_risk: 'Lowest average risk',
  travel_time: 'Shortest travel time',
  forecast_coverage: 'Only route with a full forecast',
  only_route: 'Only route found',
}

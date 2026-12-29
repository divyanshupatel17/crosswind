/** 0 Low, 1 Moderate, 2 High, 3 Severe, 4 No Travel. */
export type Risk = 0 | 1 | 2 | 3 | 4

export type Cause = 'wind' | 'rain' | 'snow'

export interface Place {
  label: string
  detail: string
  lat: number
  lon: number
}

/** `iso` is the clock time at that place, `zone` its short name, such as CST. */
export interface LocalTime {
  iso: string
  zone: string
}

export interface Checkpoint {
  mile: number
  lat: number
  lon: number
  near: string | null
  hours: number
  eta: LocalTime
  risk: Risk | null
  cause: Cause | null
  load_rule: boolean
  weather: {
    wind_mph: number
    gust_mph: number | null
    rain_in_hr: number
    snow_in_hr: number
  } | null
}

export interface Rest {
  mile: number
  hours: number
  minutes: number
  near: string | null
}

export interface Route {
  rank: number
  via: string
  distance_miles: number
  drive_minutes: number
  rest_minutes: number
  arrive: LocalTime
  average_risk: number
  miles_by_risk: [number, number, number, number, number]
  unknown_miles: number
  checkpoints: Checkpoint[]
  segments: { risk: Risk | null; line: [number, number][] }[]
  rests: Rest[]
}

export type Reason =
  | 'no_travel_miles'
  | 'severe_miles'
  | 'high_miles'
  | 'average_risk'
  | 'travel_time'
  | 'forecast_coverage'
  | 'only_route'

export interface LaterDeparture {
  delay_hours: number
  depart: LocalTime
  route: number
  no_travel_miles: number
  severe_miles: number
  high_miles: number
}

export interface Heatmap {
  south: number
  west: number
  step: number
  rows: number
  columns: number
  cells: number[]
  wind: (number | null)[][]
  rain: (number | null)[][]
  snow: (number | null)[][]
  limits: Record<Cause, [number, number, number, number]>
  wind_levels: Risk[]
}

export interface Plan {
  depart: LocalTime
  load_lb: number
  interval_miles: number
  truck_routes: boolean
  past_weather: boolean
  routes: Route[]
  recommendation: {
    route: number
    decided_by: Reason
    safe: boolean
    minutes_over_fastest: number
    later: LaterDeparture | null
  }
  heatmap: Heatmap
}

export const INTERVALS = [10, 25, 50] as const
export type Interval = (typeof INTERVALS)[number]

export interface Trip {
  origin: Place
  destination: Place
  /** Clock time at the origin, as YYYY-MM-DDTHH:MM. */
  depart: string
  load: number
  interval: Interval
  rest: boolean
}

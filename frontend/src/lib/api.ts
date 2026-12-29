import type { Place, Plan, Trip } from './types'

export class ApiError extends Error {
  readonly field?: string
  /** Seconds until the same request can work again. */
  readonly retryAfter?: number

  constructor(message: string, field?: string, retryAfter?: number) {
    super(message)
    this.field = field
    this.retryAfter = retryAfter
  }
}

// A plan takes 1 to 6 seconds. After this long the connection is stuck, so ask again.
const PATIENCE_MS = 15_000

async function get<T>(path: string, params: Record<string, string>, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(PATIENCE_MS)
  let response: Response
  let body
  try {
    response = await fetch(`/api/${path}?${new URLSearchParams(params)}`, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    body = await response.json().catch((error) => {
      if (timeout.aborted || signal?.aborted) throw error
      return null
    })
  } catch (error) {
    if (signal?.aborted) throw error
    if (timeout.aborted)
      throw new ApiError('The server is slow to answer. Try again.', undefined, 0)
    throw new ApiError('Could not reach the server. Check your connection and try again.')
  }
  if (!response.ok) {
    const error = body?.error
    throw new ApiError(
      error?.message ?? 'Something went wrong. Try again.',
      error?.field,
      error?.retry_after,
    )
  }
  return body as T
}

const point = (place: Place) => `${place.lat.toFixed(4)},${place.lon.toFixed(4)}`

export const fetchPlan = (trip: Trip, signal?: AbortSignal) =>
  get<Plan>(
    'plan',
    {
      origin: point(trip.origin),
      destination: point(trip.destination),
      depart: trip.depart,
      load: String(trip.load),
      interval: String(trip.interval),
      rest: String(trip.rest),
    },
    signal,
  )

export const searchPlaces = (text: string, signal?: AbortSignal) =>
  get<{ places: Place[] }>('places', { q: text }, signal).then((body) => body.places)

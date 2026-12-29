import { afterEach, expect, it, vi } from 'vitest'
import { searchPlaces } from './api'

afterEach(() => vi.unstubAllGlobals())

const answer = (body: unknown, status = 200) =>
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json(body, { status })))

it('returns the places', async () => {
  answer({ places: [{ label: 'Denver, CO' }] })
  expect(await searchPlaces('den')).toEqual([{ label: 'Denver, CO' }])
})

it('passes on the message and the wait of a server error', async () => {
  answer({ error: { message: 'Weather is busy.', retry_after: 20 } }, 503)
  await expect(searchPlaces('den')).rejects.toMatchObject({
    message: 'Weather is busy.',
    retryAfter: 20,
  })
})

it('asks again at once when the connection is stuck', async () => {
  vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(AbortSignal.abort())
  vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) => Promise.reject(signal!.reason))
  await expect(searchPlaces('den')).rejects.toMatchObject({ retryAfter: 0 })
})

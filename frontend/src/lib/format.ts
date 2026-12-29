import type { LocalTime } from './types'

/** Reads the clock time as written, so a viewer's own timezone never shifts it. */
const clock = (iso: string) => new Date(`${iso.slice(0, 16)}Z`)

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' })
  return (date: Date) => formatter.format(date)
}
const dayAndTime = format({ weekday: 'short', hour: 'numeric', minute: '2-digit' })
const fullDate = format({
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})
const withYear = format({ month: 'short', day: 'numeric', year: 'numeric' })

export const shortTime = (time: LocalTime) => `${dayAndTime(clock(time.iso))} ${time.zone}`
export const longTime = (time: LocalTime) => `${fullDate(clock(time.iso))} ${time.zone}`
export const dateOnly = (iso: string) => withYear(clock(iso))

/** The clock at the origin a number of hours after departure. */
export function timeAfter(depart: LocalTime, hours: number) {
  const date = new Date(clock(depart.iso).getTime() + hours * 3_600_000)
  return `${fullDate(date)} ${depart.zone}`
}

export function duration(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = Math.round(minutes % 60)
  if (!hours) return `${rest} min`
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}

export const miles = (value: number) => `${Math.round(value).toLocaleString('en-US')} mi`
export const pounds = (value: number) => `${value.toLocaleString('en-US')} lb`

export const routeLetter = (index: number) => 'ABC'[index]

/** Tomorrow at 8:00, as the date input wants it. */
export function defaultDeparture(now = new Date()) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T08:00`
}

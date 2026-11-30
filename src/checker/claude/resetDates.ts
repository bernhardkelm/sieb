import { MINUTE_MS } from '#core/timeUnits.ts'
import { wallTimeOf, zonedToEpoch, type WallTime } from '#core/zonedTime.ts'

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

/** A time that passed less than this ago may mean now or the next time, so it counts as none */
const JUST_PASSED_MS = 10 * MINUTE_MS

const TIME = String.raw`(\d{1,2})(?::(\d{2}))?\s?([ap])?\.?(?:m\b)?\.?`
const MONTH_DAY = new RegExp(
  String.raw`^(?:at |on )?([a-z]{3})[a-z]*\.? (\d{1,2})(?:,? (\d{4}))?(?:,? (?:at )?${TIME})?`,
  'iu',
)
const WEEKDAY = new RegExp(String.raw`^(?:at |on )?([a-z]{3})[a-z]*\.?,? (?:at )?${TIME}`, 'iu')
const CLOCK = new RegExp(String.raw`^(?:at )?${TIME}`, 'iu')

/**
 * Reads hour and minute.
 * @param {(string | undefined)[]} match - Hour, minute and the letter of am or pm
 * @returns {Pick<WallTime, 'hour' | 'minute'> | null} - Time of day, null for an impossible one or a bare number
 */
const timeOfDay = ([hours, minutes, half]: (string | undefined)[]): Pick<
  WallTime,
  'hour' | 'minute'
> | null => {
  const hour = Number(hours)
  const minute = Number(minutes ?? 0)

  if (
    minute > 59 ||
    (half === undefined ? minutes === undefined || hour > 23 : hour < 1 || hour > 12)
  ) {
    return null
  }

  if (half === undefined) {
    return { hour, minute }
  }

  return { hour: (hour % 12) + (half.toLowerCase() === 'p' ? 12 : 0), minute }
}

/**
 * Returns the next of several moments, unless one passed so recently that it may be meant.
 * @param {number[]} moments - Epoch milliseconds
 * @param {Date} now - Current time
 * @returns {number | null} - Next moment, null when ambiguous or none is ahead
 */
const nextOf = (moments: number[], now: Date): number | null => {
  const ahead = moments.map((moment) => moment - now.getTime())

  if (ahead.some((ms) => ms <= 0 && ms > -JUST_PASSED_MS)) {
    return null
  }

  const next = ahead.filter((ms) => ms > 0).toSorted((a, b) => a - b)[0]

  return next === undefined ? null : now.getTime() + next
}

/**
 * Reads a month and day, for example "Dec 3, 3pm" or "Jan 2, 2027, 12:30am".
 * @param {string} text - Text behind "resets"
 * @param {string} zone - Time zone
 * @param {Date} now - Current time
 * @returns {number | null} - Epoch milliseconds, null when it is none
 */
export const monthDay = (text: string, zone: string, now: Date): number | null => {
  const match = MONTH_DAY.exec(text)
  const month = MONTHS.indexOf(match?.[1]?.toLowerCase() ?? '') + 1
  const time = match?.[4] === undefined ? { hour: 0, minute: 0 } : timeOfDay(match.slice(4, 7))

  if (match === null || month === 0 || time === null) {
    return null
  }

  const year = match[3] === undefined ? wallTimeOf(now.getTime(), zone).year : Number(match[3])
  const years = match[3] === undefined ? [year, year + 1] : [year]
  const day = Number(match[2])

  return nextOf(
    years.map((candidate) => zonedToEpoch({ year: candidate, month, day, ...time }, zone)),
    now,
  )
}

/**
 * Reads a time of day with an optional weekday, for example "3pm", "3:45pm" or "Mon 12:00am".
 * @param {string} text - Text behind "resets"
 * @param {string} zone - Time zone
 * @param {Date} now - Current time
 * @returns {number | null} - Epoch milliseconds, null when it is none
 */
export const dayTime = (text: string, zone: string, now: Date): number | null => {
  const named = WEEKDAY.exec(text)
  const weekday = WEEKDAYS.indexOf(named?.[1]?.toLowerCase() ?? '')
  const time = timeOfDay((weekday < 0 ? CLOCK.exec(text)?.slice(1) : named?.slice(2)) ?? ['99'])

  if (time === null) {
    return null
  }

  const today = wallTimeOf(now.getTime(), zone)
  const days = [-1, 0, 1, 2, 3, 4, 5, 6, 7].filter((offset) => {
    const date = new Date(Date.UTC(today.year, today.month - 1, today.day + offset))

    return weekday < 0 || date.getUTCDay() === weekday
  })

  return nextOf(
    days.map((offset) => zonedToEpoch({ ...today, day: today.day + offset, ...time }, zone)),
    now,
  )
}

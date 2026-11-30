import { HOUR_MS } from '#core/timeUnits.ts'
import { wallTimeOf, zonedToEpoch, type WallTime } from '#core/zonedTime.ts'

/** A calendar day of a time zone */
export interface LocalDay {
  day: string // YYYY-MM-DD
  start: number // epoch ms of its first moment
}

const MAX_TIME_ZONE_LENGTH = 64

/**
 * Returns whether a value names a time zone this runtime knows.
 * @param {string} value - Value
 * @returns {boolean} - True for an IANA name such as Europe/Berlin
 */
export const isTimeZone = (value: string): boolean => {
  if (value === '' || value.length > MAX_TIME_ZONE_LENGTH) {
    return false
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

/**
 * Formats the date of a wall-clock time.
 * @param {Pick<WallTime, 'year' | 'month' | 'day'>} time - Wall-clock time, a day past the month rolls over
 * @returns {string} - YYYY-MM-DD
 */
const dateText = ({ year, month, day }: Pick<WallTime, 'year' | 'month' | 'day'>): string =>
  new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10)

/**
 * Returns the first moment of a day. A clock change at midnight can skip 00:00 or repeat it, so the
 * hours around it are tried in order.
 * @param {string} day - YYYY-MM-DD
 * @param {number} midnight - Epoch milliseconds of 00:00 as far as it exists
 * @param {string} zone - IANA time zone
 * @returns {number} - Epoch milliseconds
 */
const firstMoment = (day: string, midnight: number, zone: string): number =>
  [midnight - HOUR_MS, midnight, midnight + HOUR_MS].find(
    (candidate) => dateText(wallTimeOf(candidate, zone)) === day,
  ) ?? midnight

/**
 * Lists the last calendar days of a time zone, today last. A day is 23 or 25 hours long where the
 * clock changes.
 * @param {Date} now - Current time
 * @param {string} zone - IANA time zone
 * @param {number} count - Days, today included
 * @returns {LocalDay[]} - Days, oldest first
 * @throws {RangeError} - For an unknown time zone
 */
export const lastLocalDays = (now: Date, zone: string, count: number): LocalDay[] => {
  const { year, month, day: today } = wallTimeOf(now.getTime(), zone)

  return Array.from({ length: count }, (_, index) => {
    const date = { year, month, day: today - (count - 1 - index) }
    const day = dateText(date)

    return {
      day,
      start: firstMoment(day, zonedToEpoch({ ...date, hour: 0, minute: 0 }, zone), zone),
    }
  })
}

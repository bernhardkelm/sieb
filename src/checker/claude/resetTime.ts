import { HOUR_MS } from '#core/timeUnits.ts'
import { isPlausibleReset, MAX_RESET_AHEAD_MS, type UsageLimit } from '#core/usageLimit.ts'
import { dayTime, monthDay } from '#checker/claude/resetDates.ts'

/** The 5-hour window never resets later, with slack */
const MAX_SESSION_AHEAD_MS = 6 * HOUR_MS

const EPOCH = /^(?:at )?(\d{10}|\d{13})\b/u
const ISO =
  /^(?:at |on )?(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2}(?:\.\d{1,3})?)?\s?(Z|UTC|[+-]\d{2}:?\d{2})?/u
const ZONE = /\(([A-Za-z0-9_+/-]{1,60})\)/u

/**
 * Reads an absolute time: epoch seconds or milliseconds, or an ISO time.
 * @param {string} text - Text behind "resets"
 * @returns {number | null} - Epoch milliseconds, null when it is none
 */
const absolute = (text: string): number | null => {
  const epoch = EPOCH.exec(text)?.[1]
  const iso = ISO.exec(text)

  if (epoch !== undefined) {
    return Number(epoch) * (epoch.length === 10 ? 1000 : 1)
  }

  if (iso === null) {
    return null
  }

  const zone = iso[4] === undefined || iso[4] === 'UTC' ? 'Z' : iso[4]

  return Date.parse(`${iso[1]}T${iso[2]}${iso[3] ?? ''}${zone}`)
}

/**
 * Reads the text behind one "resets".
 * @param {string} text - Text behind "resets"
 * @param {Date} now - Current time
 * @returns {number | null} - Epoch milliseconds, null when unreadable
 */
const readReset = (text: string, now: Date): number | null => {
  const zone = ZONE.exec(text.split('·')[0] ?? '')?.[1] ?? 'UTC'

  try {
    return absolute(text) ?? monthDay(text, zone, now) ?? dayTime(text, zone, now)
  } catch {
    return null
  }
}

/**
 * Reads the reset time an error text of Claude Code names. A time without a zone counts as UTC, the
 * clock of the worker container. Of several times the earliest plausible one counts.
 * @param {string} text - Error text
 * @param {UsageLimit} limit - Limit, the 5-hour window has the shorter plausible wait
 * @param {Date} now - Current time
 * @returns {string | null} - ISO time, null when unreadable or implausible
 */
export const parseResetTime = (text: string, limit: UsageLimit, now: Date): string | null => {
  const maxAhead = limit === 'session' ? MAX_SESSION_AHEAD_MS : MAX_RESET_AHEAD_MS
  const times = text
    .split(/\bresets?(?:\s+|:\s*)|reached\|/iu)
    .slice(1)
    .map((rest) => readReset(rest, now))
    .filter((at) => at !== null && isPlausibleReset(at, now, maxAhead))
    .toSorted((a, b) => (a ?? 0) - (b ?? 0))

  return times.length === 0 ? null : new Date(times[0]!).toISOString()
}

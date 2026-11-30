import { DAY_MS, HOUR_MS, MINUTE_MS } from '#core/timeUnits.ts'

const STEP_MINUTES = 5
const HALF_HOURS_BELOW_MS = 10 * HOUR_MS

/**
 * Formats an estimated duration in the coarsest sensible unit: five-minute steps below an hour,
 * half hours below ten, hours below two days, then days.
 * @param {number} ms - Duration in ms
 * @returns {string} - Text such as "a few minutes", "about 35 min", "about 2.5 h" or "about 3 days"
 */
export const approxDuration = (ms: number): string => {
  const minutes = Math.round(ms / MINUTE_MS / STEP_MINUTES) * STEP_MINUTES

  if (minutes < STEP_MINUTES) {
    return 'a few minutes'
  }

  if (minutes < 60) {
    return `about ${minutes} min`
  }

  if (ms < HALF_HOURS_BELOW_MS) {
    return `about ${Math.round((ms / HOUR_MS) * 2) / 2} h`
  }

  return ms < 2 * DAY_MS
    ? `about ${Math.round(ms / HOUR_MS)} h`
    : `about ${Math.round(ms / DAY_MS)} days`
}

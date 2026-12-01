import { DAY_MS } from '#core/timeUnits.ts'

export type DueTone = 'overdue' | 'due' | 'later'

export interface DueState {
  tone: DueTone
  text: string
}

/**
 * Returns the local calendar day of a time.
 * @param {Date} at - Time
 * @returns {string} - Day as YYYY-MM-DD
 */
export const localDay = (at: Date): string => {
  const year = String(at.getFullYear()).padStart(4, '0')
  const month = String(at.getMonth() + 1).padStart(2, '0')
  const date = String(at.getDate()).padStart(2, '0')

  return `${year}-${month}-${date}`
}

/**
 * Returns the number of days between two days.
 * @param {string} day - Day as YYYY-MM-DD
 * @param {string} today - Today as YYYY-MM-DD
 * @returns {number} - Days, negative for a past day
 */
export const daysUntil = (day: string, today: string): number =>
  Math.round((Date.parse(day) - Date.parse(today)) / DAY_MS)

/**
 * Describes how far away a day is.
 * @param {string} day - Day as YYYY-MM-DD
 * @param {string} today - Today as YYYY-MM-DD
 * @returns {DueState} - Tone and text, such as "5d overdue", "today" or "in 12d"
 */
export const dueState = (day: string, today: string): DueState => {
  const days = daysUntil(day, today)

  if (days < 0) {
    return { tone: 'overdue', text: `${-days}d overdue` }
  }

  return days === 0 ? { tone: 'due', text: 'today' } : { tone: 'later', text: `in ${days}d` }
}

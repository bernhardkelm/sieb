import type { CheckView } from '#core/check.ts'

/** Position in the ended checks, which are ordered by end time and id */
export interface CheckHistoryCursor {
  finishedAt: string
  id: number
}

const CURSOR_PATTERN = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)_([1-9]\d{0,14})$/u

/**
 * Writes the cursor behind a check, so ids of checks that end in the same millisecond keep apart.
 * @param {Pick<CheckView, 'id' | 'finishedAt'>} check - Ended check
 * @returns {string} - Cursor such as "2026-06-01T12:00:00.000Z_12"
 */
export const formatHistoryCursor = (check: Pick<CheckView, 'id' | 'finishedAt'>): string =>
  `${check.finishedAt}_${check.id}`

/**
 * Reads a cursor of a request.
 * @param {string} value - Raw cursor
 * @returns {CheckHistoryCursor | null} - Cursor, null when malformed
 */
export const parseHistoryCursor = (value: string): CheckHistoryCursor | null => {
  const match = CURSOR_PATTERN.exec(value)

  return match === null ? null : { finishedAt: match[1]!, id: Number(match[2]) }
}

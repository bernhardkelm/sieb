import type { CheckView } from '#core/check.ts'
import { MAX_RECENT_CHECKS } from '#core/checkLimits.ts'

/**
 * Orders ended checks as the server does, newest end first, then the higher id.
 * @param {CheckView} a - First check
 * @param {CheckView} b - Second check
 * @returns {number} - Negative when a comes first
 */
const byEnd = (a: CheckView, b: CheckView): number =>
  Date.parse(b.finishedAt ?? '') - Date.parse(a.finishedAt ?? '') || b.id - a.id

/**
 * Returns whether the newest ended checks connect to a loaded history: they reach back to a known
 * check, or they are all ended checks there are.
 * @param {readonly CheckView[]} rows - Loaded history
 * @param {readonly CheckView[]} recent - Newest ended checks of the poll
 * @returns {boolean} - False when checks between the two are missing
 */
export const connects = (rows: readonly CheckView[], recent: readonly CheckView[]): boolean => {
  if (recent.length < MAX_RECENT_CHECKS) {
    return true
  }

  const known = new Set(rows.map((row) => row.id))

  return recent.some((check) => known.has(check.id))
}

/**
 * Puts the newest ended checks of the poll into a loaded history: new ones at their place, known
 * ones with their current proposal state.
 * @param {readonly CheckView[]} rows - Loaded history, newest first
 * @param {readonly CheckView[]} recent - Newest ended checks of the poll
 * @returns {readonly CheckView[]} - Merged history, the same array when nothing changed
 */
export const mergeRecent = (
  rows: readonly CheckView[],
  recent: readonly CheckView[],
): readonly CheckView[] => {
  const known = new Map(rows.map((row) => [row.id, row]))
  const changed = recent.filter(
    (check) => JSON.stringify(known.get(check.id)) !== JSON.stringify(check),
  )

  if (changed.length === 0) {
    return rows
  }

  changed.forEach((check) => known.set(check.id, check))
  return [...known.values()].sort(byEnd)
}

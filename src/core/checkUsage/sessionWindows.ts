import { SESSION_WINDOW_MS, type LimitCapacity } from '#core/checkUsage/limitSignal.ts'

/** Newest measured windows the capacity rests on */
export const CAPACITY_WINDOWS = 5

/** A hit of the session limit, times in epoch ms */
export interface SessionHit {
  at: number
  resetsAt: number | null
}

/** Part of a session window from its start to the hit that used it up */
export interface MeasuredWindow {
  start: number
  end: number
}

/**
 * Returns the start of the session window a hit used up: the newest earlier reset within the
 * window length before the hit, or the window length before its own reset, whichever is later.
 * @param {SessionHit} hit - Hit
 * @param {number | undefined} lastReset - Newest reset time of the earlier hits that had come by the hit
 * @returns {number | null} - Start, null when neither is known
 */
const windowStart = (hit: SessionHit, lastReset: number | undefined): number | null => {
  const own = hit.resetsAt === null ? null : hit.resetsAt - SESSION_WINDOW_MS
  const starts = [
    ...(lastReset !== undefined && lastReset >= hit.at - SESSION_WINDOW_MS ? [lastReset] : []),
    ...(own === null || own > hit.at ? [] : [own]),
  ]

  return starts.length === 0 ? null : Math.max(...starts)
}

/**
 * Measures session windows. A hit whose window overlaps the one before it repeats the same window,
 * after a resume that came too early, and extends it. A reset lies after its own hit, so the ones that
 * had come by a hit belong to earlier hits. One pass over the hits and one over their sorted resets.
 * @param {readonly SessionHit[]} hits - Session hits, oldest first
 * @returns {MeasuredWindow[]} - Windows, oldest first
 */
export const measuredWindows = (hits: readonly SessionHit[]): MeasuredWindow[] => {
  const windows: MeasuredWindow[] = []
  const resets = hits
    .flatMap(({ at, resetsAt }) => (resetsAt === null || resetsAt <= at ? [] : [resetsAt]))
    .sort((a, b) => a - b)
  let come = 0

  for (const hit of hits) {
    while (come < resets.length && resets[come]! <= hit.at) {
      come += 1
    }

    const start = windowStart(hit, resets[come - 1])
    const last = windows.at(-1)

    if (start !== null && last !== undefined && start < last.end) {
      last.end = hit.at
    } else if (start !== null) {
      windows.push({ start, end: hit.at })
    }
  }

  return windows
}

/**
 * Returns the median of values.
 * @param {readonly number[]} values - Values, at least one
 * @returns {number} - Middle value, the mean of the two middle ones for an even count
 */
export const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)

  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

/**
 * Returns the measured capacity of a session window: the median over the newest windows of the
 * checks that got through between the start of the window and its hit.
 * @param {readonly MeasuredWindow[]} windows - Windows, oldest first
 * @param {readonly number[]} endedAt - End times of the checks that got through
 * @returns {LimitCapacity | null} - Capacity, null without a window
 */
export const capacityOf = (
  windows: readonly MeasuredWindow[],
  endedAt: readonly number[],
): LimitCapacity | null => {
  const recent = windows.slice(-CAPACITY_WINDOWS)

  if (recent.length === 0) {
    return null
  }

  const counts = recent.map(
    ({ start, end }) => endedAt.filter((at) => at > start && at <= end).length,
  )

  return { checksPerWindow: median(counts), windows: recent.length }
}

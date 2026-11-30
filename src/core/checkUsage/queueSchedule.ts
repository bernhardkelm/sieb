/** A running check, the start is null when it is not known yet */
export interface RunningStart {
  startedAt: string | null
}

export interface QueueScheduleInput {
  remainingMs: readonly number[] // per running check
  queued: number
  averageDurationMs: number
  concurrency: number // checks that may run at once, at least 1
  pauseMs: number // time until queued checks may start
}

/**
 * Returns what is left of the average duration per running check, nothing once it ran longer.
 * @param {readonly RunningStart[]} running - Running checks
 * @param {number} averageDurationMs - Run time of one check
 * @param {Date} now - Current time
 * @returns {number[]} - Milliseconds per check
 */
export const remainingRuns = (
  running: readonly RunningStart[],
  averageDurationMs: number,
  now: Date,
): number[] =>
  running.map(({ startedAt }) => {
    const elapsed = startedAt === null ? 0 : Math.max(0, now.getTime() - Date.parse(startedAt))

    return Math.max(0, averageDurationMs - elapsed)
  })

/**
 * Returns when each slot takes a queued check. With more checks running than slots, the first ones
 * to end free none.
 * @param {readonly number[]} remainingMs - Time left per running check
 * @param {number} concurrency - Slots
 * @returns {number[]} - Milliseconds from now per slot
 */
const slotTimes = (remainingMs: readonly number[], concurrency: number): number[] => {
  const idle = Array.from({ length: Math.max(0, concurrency - remainingMs.length) }, () => 0)

  return [...idle, ...remainingMs].sort((a, b) => b - a).slice(0, concurrency)
}

/**
 * Returns when the last open check ends: running ones go on during a pause, every queued one takes
 * the slot that is free first once the pause is over.
 * @param {QueueScheduleInput} input - Running checks, queue, slots and pause
 * @returns {number} - Milliseconds from now
 */
export const scheduleEnd = (input: QueueScheduleInput): number => {
  const { remainingMs, queued, averageDurationMs, concurrency, pauseMs } = input
  const slots = slotTimes(remainingMs, concurrency)

  for (let check = 0; check < queued; check += 1) {
    const next = slots.indexOf(Math.min(...slots))

    slots[next] = Math.max(slots[next]!, pauseMs) + averageDurationMs
  }

  return Math.max(0, ...remainingMs, ...slots)
}

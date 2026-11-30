import type { LimitHitView } from '#core/checkUsage/limitSignal.ts'
import { limitSignalOf } from '#core/checkUsage/limitSignalOf.ts'
import type { LocalDay } from '#core/checkUsage/localDays.ts'
import {
  USAGE_WINDOW_MS,
  USAGE_WINDOWS,
  type CheckUsageOverview,
  type UsageDay,
  type UsageWindow,
} from '#core/checkUsage/overview.ts'
import type { UsageRun } from '#core/checkUsage/usageRun.ts'
import { usageSplitsOf } from '#core/checkUsage/usageSplits.ts'
import { usageTotalsOf } from '#core/checkUsage/usageTotals.ts'
import { groupBy } from '#core/groupBy.ts'

export interface UsageOverviewInput {
  now: Date
  timeZone: string
  days: readonly LocalDay[] // oldest first
  since: Date // runs and hits are complete from here on
  runs: readonly UsageRun[] // oldest first
  hits: readonly LimitHitView[] // oldest first
}

/**
 * Returns the index of the day a moment falls into.
 * @param {readonly LocalDay[]} days - Days, oldest first
 * @param {number} at - Epoch milliseconds
 * @returns {number} - Index, -1 before the first day
 */
const dayIndex = (days: readonly LocalDay[], at: number): number =>
  days.filter((day) => day.start <= at).length - 1

/**
 * Sums the runs and counts the hits of each day.
 * @param {UsageOverviewInput} input - Days, runs and hits
 * @returns {UsageDay[]} - One entry per day
 */
const usageDaysOf = ({ days, runs, hits }: UsageOverviewInput): UsageDay[] => {
  const runsByDay = groupBy(runs, (run) => dayIndex(days, run.endedAt))
  const hitsByDay = groupBy(hits, (hit) => dayIndex(days, Date.parse(hit.hitAt)))

  return days.map(({ day }, index) => ({
    day,
    ...usageTotalsOf(runsByDay.get(index) ?? []),
    limitHits: hitsByDay.get(index)?.length ?? 0,
  }))
}

/**
 * Builds the usage overview.
 * @param {UsageOverviewInput} input - Runs, hits, days and current time
 * @returns {CheckUsageOverview} - Overview
 */
export const usageOverviewOf = (input: UsageOverviewInput): CheckUsageOverview => {
  const { now, runs, hits, since, timeZone } = input

  /**
   * Maps every window to a value of its runs.
   * @param {(runs: readonly UsageRun[]) => T} value - Value of the runs of a window
   * @returns {Record<UsageWindow, T>} - Value per window
   */
  const perWindow = <T>(value: (runs: readonly UsageRun[]) => T): Record<UsageWindow, T> =>
    Object.fromEntries(
      USAGE_WINDOWS.map((window) => {
        const start = now.getTime() - USAGE_WINDOW_MS[window]

        return [window, value(runs.filter((run) => run.endedAt >= start))]
      }),
    ) as Record<UsageWindow, T>

  return {
    at: now.toISOString(),
    timeZone,
    windows: perWindow(usageTotalsOf),
    days: usageDaysOf(input),
    splits: perWindow(usageSplitsOf),
    limits: limitSignalOf(hits, runs, { since, now }),
  }
}

import type { UsageTotals } from '#core/checkUsage/overview.ts'
import { gotThrough, type UsageRun } from '#core/checkUsage/usageRun.ts'

/**
 * Sums runs. Every done or failed check counts once, a cancelled check and every stopped run of a
 * requeued check add only their usage and run time. The usage of a check without report stays out of the sums.
 * @param {readonly UsageRun[]} runs - Runs
 * @returns {UsageTotals} - Totals
 */
export const usageTotalsOf = (runs: readonly UsageRun[]): UsageTotals => {
  const totals: UsageTotals = {
    checks: 0,
    stoppedRuns: 0,
    withUsage: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheTokens: 0,
    costUsd: null,
    runtimeMs: 0,
    averageDurationMs: null,
  }
  let timed = 0
  let timedMs = 0

  for (const run of runs) {
    if (run.kind === 'stopped') {
      totals.stoppedRuns += 1
    } else if (run.kind !== 'cancelled') {
      totals.checks += 1
    }

    totals.runtimeMs += run.durationMs ?? 0

    if (gotThrough(run) && run.durationMs !== null) {
      timed += 1
      timedMs += run.durationMs
    }

    if (run.usage !== null) {
      totals.withUsage += 1
      totals.inputTokens += run.usage.inputTokens
      totals.outputTokens += run.usage.outputTokens
      totals.cacheTokens += run.usage.cacheTokens
      totals.costUsd =
        run.usage.costUsd === null ? totals.costUsd : (totals.costUsd ?? 0) + run.usage.costUsd
    }
  }

  totals.averageDurationMs = timed === 0 ? null : Math.round(timedMs / timed)
  return totals
}

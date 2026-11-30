import type { LimitHitView, LimitSignal, SessionReset } from '#core/checkUsage/limitSignal.ts'
import { capacityOf, measuredWindows } from '#core/checkUsage/sessionWindows.ts'
import { gotThrough, type UsageRun } from '#core/checkUsage/usageRun.ts'
import { USAGE_WINDOW_MS } from '#core/checkUsage/overview.ts'
import { USAGE_LIMITS } from '#core/usageLimit.ts'

/**
 * Returns the hit a reader needs first: the one whose pause is in force and ends last, else the
 * newest.
 * @param {readonly LimitHitView[]} hits - Hits, oldest first
 * @param {Date} now - Current time
 * @returns {LimitHitView | null} - Hit, null without one
 */
const lastHit = (hits: readonly LimitHitView[], now: Date): LimitHitView | null => {
  const [inForce] = hits
    .filter((hit) => hit.resumedAt === null && Date.parse(hit.pausedUntil) > now.getTime())
    .sort((a, b) => Date.parse(b.pausedUntil) - Date.parse(a.pausedUntil))

  return inForce ?? hits.at(-1) ?? null
}

/**
 * Derives the limit signal.
 * @param {readonly LimitHitView[]} hits - Hits since a time, oldest first
 * @param {readonly UsageRun[]} runs - Runs since the same time
 * @param {{ since: Date; now: Date }} range - That time and the current one
 * @returns {LimitSignal} - Signal, only session hits measure the capacity and the reset
 */
export const limitSignalOf = (
  hits: readonly LimitHitView[],
  runs: readonly UsageRun[],
  { since, now }: { since: Date; now: Date },
): LimitSignal => {
  const through = runs.filter(gotThrough).map((run) => run.endedAt)
  const sessions = hits
    .filter((hit) => hit.limit === 'session')
    .map((hit) => ({
      at: Date.parse(hit.hitAt),
      resetsAt: hit.resetsAt === null ? null : Date.parse(hit.resetsAt),
    }))
  const windows = measuredWindows(sessions).filter((window) => window.start >= since.getTime())
  const resetAt = sessions.at(-1)?.resetsAt ?? null
  const reset: SessionReset | null =
    resetAt === null
      ? null
      : {
          at: new Date(resetAt).toISOString(),
          checksSince: through.filter((at) => at > resetAt).length,
        }
  const week = now.getTime() - USAGE_WINDOW_MS.last7Days
  const recent = hits.filter((hit) => Date.parse(hit.hitAt) >= week)

  return {
    last: lastHit(hits, now),
    counts: USAGE_LIMITS.map((limit) => ({
      limit,
      hits: recent.filter((hit) => hit.limit === limit).length,
    })).filter((count) => count.hits > 0),
    capacity: capacityOf(windows, through),
    reset,
  }
}

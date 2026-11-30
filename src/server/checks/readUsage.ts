import { lastLocalDays } from '#core/checkUsage/localDays.ts'
import { USAGE_DAYS, USAGE_WINDOW_MS, type CheckUsageOverview } from '#core/checkUsage/overview.ts'
import { usageOverviewOf } from '#core/checkUsage/usageOverviewOf.ts'
import type { CheckContext } from '#server/checks/checkContext.ts'
import { expireAndLog } from '#server/checks/expireAndLog.ts'
import { listLimitHits } from '#server/db/limitHitViews.ts'
import { readUsageRuns } from '#server/db/usageRuns.ts'

/**
 * Reads the usage overview of the checks of all users after expiring timed out checks.
 * @param {CheckContext} context - Check context
 * @param {string} timeZone - Known time zone of the calendar days
 * @returns {CheckUsageOverview} - Overview
 */
export const readUsage = (context: CheckContext, timeZone: string): CheckUsageOverview => {
  expireAndLog(context)

  const now = context.clock()
  const days = lastLocalDays(now, timeZone, USAGE_DAYS)
  const since = new Date(
    Math.min(now.getTime() - USAGE_WINDOW_MS.last30Days, days[0]?.start ?? now.getTime()),
  )

  return usageOverviewOf({
    now,
    timeZone,
    days,
    since,
    runs: readUsageRuns(context.db, since),
    hits: listLimitHits(context.db, since),
  })
}

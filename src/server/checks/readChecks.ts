import type { CheckDetail, ChecksResponse } from '#core/check.ts'
import { DEFAULT_CHECK_CONCURRENCY } from '#core/checkLimits.ts'
import type { CheckContext } from '#server/checks/checkContext.ts'
import { expireAndLog } from '#server/checks/expireAndLog.ts'
import { readCheckDetail } from '#server/db/checkDetail.ts'
import { listEndedCheckViews, listOpenCheckViews } from '#server/db/checkViews.ts'
import { readPause } from '#server/db/limitHits.ts'

/** GET /api/checks while SIEB_CHECKS_ENABLED is off */
export const DISABLED_CHECKS: ChecksResponse = {
  enabled: false,
  workerOnline: false,
  pause: null,
  concurrency: DEFAULT_CHECK_CONCURRENCY,
  running: [],
  queued: [],
  recent: [],
  retentionDays: null,
}

/**
 * Reads the check overview after expiring timed out checks: the pause after a Claude limit, how
 * many checks may run at once, the running checks, the queue with positions, the newest ended
 * checks and the retention.
 * @param {CheckContext} context - Check context
 * @returns {ChecksResponse} - Overview
 */
export const readChecks = (context: CheckContext): ChecksResponse => {
  expireAndLog(context)

  const open = listOpenCheckViews(context.db)

  return {
    enabled: true,
    workerOnline: context.presence.online(context.clock()),
    pause: readPause(context.db, context.clock()),
    concurrency: context.concurrency,
    running: open.filter((check) => check.state === 'running'),
    queued: open.filter((check) => check.state === 'queued'),
    recent: listEndedCheckViews(context.db),
    retentionDays: context.retentionDays,
  }
}

/**
 * Reads the detail of a check after expiring timed out checks.
 * @param {CheckContext} context - Check context
 * @param {number} id - Check id
 * @returns {CheckDetail | null} - Detail, null for an unknown or deleted check
 */
export const readDetail = (context: CheckContext, id: number): CheckDetail | null => {
  expireAndLog(context)

  return readCheckDetail(context.db, id)
}

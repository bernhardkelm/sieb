import type { CheckDetail, ChecksResponse } from '#core/check.ts'
import type { CheckContext } from '#server/checks/checkContext.ts'
import { endLogLines } from '#server/checks/checkLogLines.ts'
import { readCheckDetail } from '#server/db/checkDetail.ts'
import { listEndedCheckViews, listOpenCheckViews } from '#server/db/checkViews.ts'
import { expireChecks } from '#server/db/expireChecks.ts'
import { readPause } from '#server/db/limitHits.ts'

/** GET /api/checks while SIEB_CHECKS_ENABLED is off */
export const DISABLED_CHECKS: ChecksResponse = {
  enabled: false,
  workerOnline: false,
  pause: null,
  running: null,
  queued: [],
  recent: [],
  retentionDays: null,
}

/**
 * Fails the running checks that timed out and logs each of them.
 * @param {CheckContext} context - Check context
 * @returns {void}
 */
export const expireAndLog = (context: CheckContext): void => {
  for (const ended of expireChecks(context.db, context.timeoutSeconds, context.clock())) {
    for (const line of endLogLines(ended, 'timeout')) {
      context.log(line)
    }
  }
}

/**
 * Reads the check overview after failing timed out checks: the pause after a Claude limit, the
 * running check, the queue with positions, the newest ended checks and the retention.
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
    running: open.find((check) => check.state === 'running') ?? null,
    queued: open.filter((check) => check.state === 'queued'),
    recent: listEndedCheckViews(context.db),
    retentionDays: context.retentionDays,
  }
}

/**
 * Reads the detail of a check after failing timed out checks.
 * @param {CheckContext} context - Check context
 * @param {number} id - Check id
 * @returns {CheckDetail | null} - Detail, null for an unknown or deleted check
 */
export const readDetail = (context: CheckContext, id: number): CheckDetail | null => {
  expireAndLog(context)

  return readCheckDetail(context.db, id)
}

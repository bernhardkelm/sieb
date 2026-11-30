import type { DatabaseSync } from 'node:sqlite'

import {
  limitReturnsError,
  type CheckPause,
  type ReportedLimit,
  type UsageLimit,
} from '#core/usageLimit.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { reportedColumns } from '#server/db/checkRunSettings.ts'
import type { CheckOutcome } from '#server/db/endCheck.ts'
import { inTransaction } from '#server/db/inTransaction.ts'
import { recordLimitHit } from '#server/db/limitHits.ts'
import { returnsUsedUp } from '#server/db/limitReturns.ts'
import { stopRun, type StoppedRun } from '#server/db/stopRun.ts'

/** A check a limit stopped, queued again, done with the proposal it had filed, or failed */
export interface LimitedCheck extends StoppedRun {
  limit: UsageLimit
  pause: CheckPause | null // null for a limit that repeats an earlier one
}

/**
 * Stores a limited result in one transaction: the hit, which pauses the claims unless it repeats an
 * earlier one, and the check back in the queue or ended, see stopRun.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Running check
 * @param {ReportedLimit} limit - Reported limit
 * @param {CheckOutcome} outcome - Done outcome with what the worker reported
 * @param {Date} now - When the limit was reported
 * @returns {LimitedCheck | null} - Stored check, null when it no longer ran
 */
export const limitCheck = (
  db: DatabaseSync,
  check: StoredCheck,
  limit: ReportedLimit,
  outcome: CheckOutcome,
  now: Date,
): LimitedCheck | null =>
  inTransaction(db, () => {
    const usedUp = returnsUsedUp(db, check)
      ? limitReturnsError(limit.kind, check.limitReturns)
      : null
    const stopped = stopRun(db, check, { cause: 'limit', outcome, usedUp }, now)

    if (stopped === null) {
      return null
    }

    const { durationMs, usage } = outcome
    const requeued = stopped.check.state === 'queued'
    const settings = outcome.settings
      ? reportedColumns(db, outcome.settings).settings
      : check.settings
    const pause = recordLimitHit(
      db,
      { check, limit, requeued, durationMs: durationMs ?? 0, usage, settings },
      now,
    )

    return { ...stopped, limit: limit.kind, pause }
  })

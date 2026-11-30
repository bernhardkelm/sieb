import type { DatabaseSync } from 'node:sqlite'

import { MAX_WORKER_RETURNS } from '#core/checkLimits.ts'
import { workerReturnsError } from '#core/usageLimit.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import type { CheckOutcome } from '#server/db/endCheck.ts'
import { stopRun, type StoppedRun } from '#server/db/stopRun.ts'

/**
 * Takes a running check back from a stopped or lost worker in one transaction: into the queue, see
 * queueOrderSql for its place, done when the run had already filed its proposal, or failed after MAX_WORKER_RETURNS
 * such returns. Claims go on, and the returns after a Claude limit do not change.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Running check
 * @param {CheckOutcome} outcome - Done outcome with what is known of the run
 * @param {Date} now - When the worker handed it back or was found lost
 * @returns {StoppedRun | null} - Stored check, null when it no longer ran
 */
export const returnCheck = (
  db: DatabaseSync,
  check: StoredCheck,
  outcome: CheckOutcome,
  now: Date,
): StoppedRun | null => {
  const usedUp =
    check.workerReturns >= MAX_WORKER_RETURNS ? workerReturnsError(check.workerReturns) : null

  return stopRun(db, check, { cause: 'worker', outcome, usedUp }, now)
}

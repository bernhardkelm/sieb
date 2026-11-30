import type { DatabaseSync } from 'node:sqlite'

import { checkTimeoutError, type CheckTimeoutError } from '#core/checkLimits.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { endCheck, failedOutcome, type CheckOutcome } from '#server/db/endCheck.ts'
import { followUpCheck, type CheckFollowUp } from '#server/db/followUpCheck.ts'
import { inTransaction } from '#server/db/inTransaction.ts'
import { returnCheck } from '#server/db/returnCheck.ts'
import type { StoppedRun } from '#server/db/stopRun.ts'

/** A check whose run timed out */
export interface ExpiredCheck extends StoppedRun {
  kind: CheckTimeoutError['kind']
  followUp: CheckFollowUp
}

/** Start and last heartbeat of a running check */
interface RunTimes {
  startedAt: string
  heartbeatAt: string
}

/**
 * Lists the running checks that timed out, see checkTimeoutError.
 * @param {DatabaseSync} db - Open database
 * @param {number} timeoutSeconds - Configured check timeout
 * @param {Date} now - Current time
 * @returns {number[]} - Check ids
 */
export const listTimedOutChecks = (db: DatabaseSync, timeoutSeconds: number, now: Date): number[] =>
  (
    db
      .prepare(
        `SELECT id, started_at AS startedAt, heartbeat_at AS heartbeatAt FROM checks
         WHERE state = 'running' ORDER BY id`,
      )
      .all() as unknown as (RunTimes & { id: number })[]
  )
    .filter((run) => checkTimeoutError(run, now, timeoutSeconds) !== null)
    .map((run) => run.id)

/**
 * Returns the outcome of a lost run that had filed its proposal. It counts as run until its last
 * heartbeat, not until sieb noticed.
 * @param {RunTimes} run - Start and last heartbeat
 * @returns {CheckOutcome} - Done outcome without usage and reply
 */
const lostOutcome = ({ startedAt, heartbeatAt }: RunTimes): CheckOutcome => ({
  state: 'done',
  error: null,
  durationMs: Math.max(0, Date.parse(heartbeatAt) - Date.parse(startedAt)),
  usage: null,
  reply: null,
})

/**
 * Takes a timed out check from its worker: a lost one goes back, see returnCheck, the one past its
 * total time fails.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck & RunTimes} check - Running check
 * @param {CheckTimeoutError} timeout - Why it may not go on
 * @param {Date} now - Current time
 * @returns {StoppedRun | null} - Stored check, null when it no longer ran
 */
const stopTimedOut = (
  db: DatabaseSync,
  check: StoredCheck & RunTimes,
  timeout: CheckTimeoutError,
  now: Date,
): StoppedRun | null =>
  timeout.kind === 'lost'
    ? returnCheck(db, check, lostOutcome(check), now)
    : endCheck(db, check, failedOutcome(timeout.error), now)

/**
 * Takes one check from its worker when it timed out and follows up on it, in one transaction.
 * @param {DatabaseSync} db - Open database, outside a transaction
 * @param {number} id - Check id
 * @param {number} timeoutSeconds - Configured check timeout
 * @param {Date} now - Current time
 * @returns {ExpiredCheck | null} - Stored check, null while it may keep running or no longer runs
 */
export const expireCheck = (
  db: DatabaseSync,
  id: number,
  timeoutSeconds: number,
  now: Date,
): ExpiredCheck | null =>
  inTransaction(db, () => {
    const check = getCheck(db, id)

    if (check?.state !== 'running' || check.startedAt === null || check.heartbeatAt === null) {
      return null
    }

    const run = { ...check, startedAt: check.startedAt, heartbeatAt: check.heartbeatAt }
    const timeout = checkTimeoutError(run, now, timeoutSeconds)
    const stopped = timeout === null ? null : stopTimedOut(db, run, timeout, now)

    return timeout === null || stopped === null
      ? null
      : { ...stopped, kind: timeout.kind, followUp: followUpCheck(db, stopped.check, now) }
  })

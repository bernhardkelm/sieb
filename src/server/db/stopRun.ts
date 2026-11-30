import type { DatabaseSync } from 'node:sqlite'

import type { ApiToken } from '#core/apiToken.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { dropCheckToken } from '#server/db/checkTokens.ts'
import { endCheck, newestProposalOf, type CheckOutcome } from '#server/db/endCheck.ts'
import { inTransaction } from '#server/db/inTransaction.ts'

/** A run that stopped early: its check, queued again or ended, and its deleted token */
export interface StoppedRun {
  check: StoredCheck
  token: ApiToken | null // null when it was already gone
}

/** Columns that count a return to the queue, per cause */
const COUNTED = {
  limit: 'limit_returns = limit_returns + 1',
  worker: `worker_returns = worker_returns + 1,
    returned_token_id = COALESCE(token_id, returned_token_id)`,
} as const

/** Why a run stopped early and how its check ends when it does not go back into the queue */
export interface RunStop {
  cause: keyof typeof COUNTED
  outcome: CheckOutcome // done, with what the worker reported, for a run that had filed its proposal
  usedUp: string | null // error of a check that may not return once more, null while it may
}

/**
 * Puts a running check back into the queue, its place follows from queueOrderSql.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Running check
 * @param {RunStop['cause']} cause - What the return counts as
 * @returns {StoppedRun | null} - Queued check and its deleted token, null when it no longer ran
 */
const requeueCheck = (
  db: DatabaseSync,
  check: StoredCheck,
  cause: RunStop['cause'],
): StoppedRun | null => {
  const { changes } = db
    .prepare(
      `UPDATE checks SET state = 'queued', phase = NULL, started_at = NULL, heartbeat_at = NULL,
         token_id = NULL, run_settings = NULL, host_list_hash = NULL, tier = NULL, ${COUNTED[cause]}
       WHERE id = ? AND state = 'running'`,
    )
    .run(check.id)

  if (changes === 0) {
    return null
  }

  const token =
    check.tokenId === null
      ? null
      : dropCheckToken(db, { owner: check.requestedBy, tokenId: check.tokenId })

  return { check: getCheck(db, check.id) ?? check, token }
}

/**
 * Returns how a check ends instead of going back into the queue: done when its run had already
 * filed a proposal, a second run would file another one, or failed once its returns are used up.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Running check
 * @param {RunStop} stop - Why the run stopped
 * @returns {CheckOutcome | null} - Outcome, null for a check that returns
 */
const endOf = (
  db: DatabaseSync,
  check: StoredCheck,
  { outcome, usedUp }: RunStop,
): CheckOutcome | null => {
  if (check.tokenId !== null && newestProposalOf(db, check.tokenId) !== null) {
    return outcome
  }

  return usedUp === null ? null : { ...outcome, state: 'failed', error: usedUp }
}

/**
 * Stops a run early in one transaction: the check goes back into the queue or ends, see endOf, and
 * its token is deleted.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Running check
 * @param {RunStop} stop - Why the run stopped
 * @param {Date} now - When it stopped
 * @returns {StoppedRun | null} - Stored check, null when it no longer ran
 */
export const stopRun = (
  db: DatabaseSync,
  check: StoredCheck,
  stop: RunStop,
  now: Date,
): StoppedRun | null =>
  inTransaction(db, () => {
    const end = endOf(db, check, stop)

    return end === null ? requeueCheck(db, check, stop.cause) : endCheck(db, check, end, now)
  })

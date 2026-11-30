import type { DatabaseSync } from 'node:sqlite'

import type { ApiToken } from '#core/apiToken.ts'
import { limitReturnsError, type CheckPause, type ReportedLimit } from '#core/usageLimit.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { reportedColumns } from '#server/db/checkRunSettings.ts'
import { dropCheckToken } from '#server/db/checkTokens.ts'
import { endCheck, newestProposalOf, type CheckOutcome } from '#server/db/endCheck.ts'
import { inTransaction } from '#server/db/inTransaction.ts'
import { recordLimitHit } from '#server/db/limitHits.ts'
import { returnsUsedUp } from '#server/db/limitReturns.ts'

/** A check a limit stopped, its deleted token and the pause */
export interface LimitedCheck {
  check: StoredCheck // queued again, done with the proposal it had filed, or failed
  token: ApiToken | null
  pause: CheckPause
}

/**
 * Puts a running check back into the queue, its place follows from queueOrderSql.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Running check
 * @returns {Pick<LimitedCheck, 'check' | 'token'> | null} - Queued check and its deleted token, null when it no longer ran
 */
const requeueCheck = (
  db: DatabaseSync,
  check: StoredCheck,
): Pick<LimitedCheck, 'check' | 'token'> | null => {
  const { changes } = db
    .prepare(
      `UPDATE checks SET state = 'queued', phase = NULL, started_at = NULL, heartbeat_at = NULL,
         token_id = NULL, run_settings = NULL, host_list_hash = NULL, tier = NULL,
         limit_returns = limit_returns + 1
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
 * Returns how a limited check ends instead of going back into the queue: done when the run had
 * already filed a proposal, a second run would file another one, or failed once its returns are
 * used up.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Running check
 * @param {ReportedLimit} limit - Reported limit
 * @param {CheckOutcome} outcome - Done outcome with what the worker reported
 * @returns {CheckOutcome | null} - Outcome, null for a check that returns
 */
const endOf = (
  db: DatabaseSync,
  check: StoredCheck,
  limit: ReportedLimit,
  outcome: CheckOutcome,
): CheckOutcome | null => {
  if (check.tokenId !== null && newestProposalOf(db, check.tokenId) !== null) {
    return outcome
  }

  return returnsUsedUp(db, check)
    ? { ...outcome, state: 'failed', error: limitReturnsError(limit.kind, check.limitReturns) }
    : null
}

/**
 * Stores a limited result in one transaction: the hit that pauses the claims, and the check back in
 * the queue or ended, see endOf.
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
    const end = endOf(db, check, limit, outcome)
    const stopped = end === null ? requeueCheck(db, check) : endCheck(db, check, end, now)

    if (stopped === null) {
      return null
    }

    const { durationMs, usage } = outcome
    const settings = outcome.settings
      ? reportedColumns(db, outcome.settings).settings
      : check.settings
    const pause = recordLimitHit(
      db,
      { check, limit, requeued: end === null, durationMs: durationMs ?? 0, usage, settings },
      now,
    )

    return { ...stopped, pause }
  })

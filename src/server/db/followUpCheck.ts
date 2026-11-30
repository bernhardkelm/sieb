import type { DatabaseSync } from 'node:sqlite'

import type { StoredCheck } from '#server/db/checkRows.ts'
import { escalateCheck } from '#server/db/escalateCheck.ts'
import { replaceEscalated, type ReplacedProposal } from '#server/db/replaceEscalated.ts'

/** What follows the end of a check */
export interface CheckFollowUp {
  replaced: ReplacedProposal | null
  escalated: StoredCheck | null
}

/**
 * Follows up on a check whose run is over: a done check replaces the proposal it re-checked, or is
 * escalated itself. Nothing follows a check that failed or went back into the queue.
 * @param {DatabaseSync} db - Open database, inside the transaction that ended the run
 * @param {StoredCheck} check - Check as it is stored now
 * @param {Date} now - End time
 * @returns {CheckFollowUp} - Replaced proposal and queued escalated check
 */
export const followUpCheck = (db: DatabaseSync, check: StoredCheck, now: Date): CheckFollowUp => ({
  replaced: replaceEscalated(db, check, now),
  escalated: escalateCheck(db, check, now),
})

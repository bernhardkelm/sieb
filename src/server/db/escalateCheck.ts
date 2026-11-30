import type { DatabaseSync } from 'node:sqlite'

import { needsEscalation } from '#core/checkEscalation.ts'
import { MAX_OPEN_CHECKS } from '#core/checkLimits.ts'
import type { Proposal } from '#core/proposalRecord.ts'
import { countOpenChecks, findingsWithOpenCheck, insertCheck } from '#server/db/checkRepository.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { readCheckSettings } from '#server/db/checkSettingsRepository.ts'
import { isDecidedSince } from '#server/db/escalationStop.ts'
import { getFinding } from '#server/db/findingRepository.ts'
import { getProposal } from '#server/db/proposalRepository.ts'

/**
 * Returns the proposal of a done check that asks for an escalation: filed by that very check, still
 * open, undecided, and unsure after a run on a model other than Opus, see needsEscalation.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Check that just ended
 * @returns {Proposal | null} - Proposal, null when the check is not escalated
 */
const unsureProposalOf = (db: DatabaseSync, check: StoredCheck): Proposal | null => {
  if (check.state !== 'done' || check.settings === null || check.proposalId === null) {
    return null
  }

  const proposal = getProposal(db, check.proposalId)

  if (proposal === null || proposal.state !== 'open' || proposal.check?.id !== check.id) {
    return null
  }

  const { verdict, confidence } = proposal
  const { escalation } = readCheckSettings(db).models

  return needsEscalation(escalation, { ...check.settings, verdict, confidence }) &&
    !isDecidedSince(db, proposal)
    ? proposal
    : null
}

/**
 * Queues a done check once more with the escalation pair when its result asks for it, for the same
 * requester. An escalated check is never escalated again. The new check takes the place of the one
 * that just ended, so it only finds no room when the queue already holds more than maxOpen.
 * @param {DatabaseSync} db - Open database, inside the transaction that ended the check
 * @param {StoredCheck} check - Check that just ended
 * @param {Date} now - End time
 * @param {number} maxOpen - MAX_OPEN_CHECKS unless a test lowers it
 * @returns {StoredCheck | null} - Queued escalated check, null when the check is not escalated
 */
export const escalateCheck = (
  db: DatabaseSync,
  check: StoredCheck,
  now: Date,
  maxOpen: number = MAX_OPEN_CHECKS,
): StoredCheck | null => {
  const proposal = check.escalates === null ? unsureProposalOf(db, check) : null
  const finding = getFinding(db, check.findingId)

  if (
    proposal === null ||
    finding === null ||
    finding.resolvedAt !== null ||
    countOpenChecks(db) >= maxOpen ||
    findingsWithOpenCheck(db, [check.findingId]).size > 0
  ) {
    return null
  }

  const { findingId, vulnId, imageRef, requestedBy } = check

  return insertCheck(
    db,
    {
      findingId,
      vulnId,
      imageRef,
      requestedBy,
      escalates: { checkId: check.id, proposalId: proposal.id },
    },
    now,
  )
}

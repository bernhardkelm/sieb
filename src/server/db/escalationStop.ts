import type { DatabaseSync } from 'node:sqlite'

import { isDecidableVerdict, type ProposalState } from '#core/proposal.ts'
import { currentDecisionRefs, isProposalOutdated } from '#core/proposalFreshness.ts'
import type { Proposal } from '#core/proposalRecord.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { readCheckSettings } from '#server/db/checkSettingsRepository.ts'
import { listDecisionsByVuln } from '#server/db/decisionRepository.ts'
import { getProposal } from '#server/db/proposalRepository.ts'

const CLOSED_TEXT: Record<Exclude<ProposalState, 'open'>, string> = {
  accepted: 'accepted',
  rejected: 'rejected',
  superseded: 'replaced',
}

const INCONCLUSIVE_TEXT: Record<Exclude<ProposalState, 'open'>, string> = {
  ...CLOSED_TEXT,
  accepted: 'decided',
  rejected: 'dismissed',
}

/**
 * Returns whether somebody decided the target of a proposal since it was filed, whatever became of
 * the proposal itself.
 * @param {DatabaseSync} db - Open database
 * @param {Proposal} proposal - Proposal
 * @returns {boolean} - True when its governing decisions are others than at that time
 */
export const isDecidedSince = (db: DatabaseSync, proposal: Proposal): boolean =>
  isProposalOutdated(
    proposal.basisDecisions,
    currentDecisionRefs(proposal, listDecisionsByVuln(db, proposal.vulnId)),
  )

/**
 * Returns why a queued escalated check must not start: the escalation was switched off, the
 * proposal it re-checks is closed, or the finding was decided in between.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Queued check
 * @returns {string | null} - Reason for humans, null for a check that may start or is no escalated one
 */
export const escalationStop = (db: DatabaseSync, { escalates }: StoredCheck): string | null => {
  if (escalates === null) {
    return null
  }

  const proposal = getProposal(db, escalates.proposalId)

  if (proposal === null) {
    return `Proposal #${escalates.proposalId} no longer exists.`
  }

  if (proposal.state !== 'open') {
    const text = isDecidableVerdict(proposal.verdict) ? CLOSED_TEXT : INCONCLUSIVE_TEXT

    return `Proposal #${proposal.id} was ${text[proposal.state]} before the re-check started.`
  }

  if (isDecidedSince(db, proposal)) {
    return 'The finding was decided before the re-check started.'
  }

  return readCheckSettings(db).models.escalation.enabled
    ? null
    : 'The escalation was switched off before the re-check started.'
}

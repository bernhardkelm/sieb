import type { DatabaseSync } from 'node:sqlite'

import { SYSTEM_ACTOR } from '#core/decisionEvent.ts'
import { proposalTargetKey, type Proposal } from '#core/proposalRecord.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { isDecidedSince } from '#server/db/escalationStop.ts'
import { getProposal, resolveProposal } from '#server/db/proposalRepository.ts'

/** A proposal an escalated check replaced */
export interface ReplacedProposal {
  proposalId: number
  replacedBy: number
}

/**
 * Returns whether two proposals have the same proposer and target.
 * @param {Proposal} a - First proposal
 * @param {Proposal} b - Second proposal
 * @returns {boolean} - True when one can replace the other
 */
const sameTarget = (a: Proposal, b: Proposal): boolean =>
  a.proposedBy === b.proposedBy &&
  a.vulnId === b.vulnId &&
  a.scope === b.scope &&
  proposalTargetKey(a) === proposalTargetKey(b)

/**
 * Replaces the proposal a done escalated check re-checked with the one it filed. Only that one
 * proposal is ever touched, the one stored with the check when it was queued, and only while it is
 * open and its finding undecided; in every other case both proposals stay as they are.
 * @param {DatabaseSync} db - Open database, inside the transaction that ended the check
 * @param {StoredCheck} check - Check that just ended
 * @param {Date} now - End time
 * @returns {ReplacedProposal | null} - Replaced proposal, null when nothing was replaced
 */
export const replaceEscalated = (
  db: DatabaseSync,
  check: StoredCheck,
  now: Date,
): ReplacedProposal | null => {
  if (check.state !== 'done' || check.escalates === null || check.proposalId === null) {
    return null
  }

  const first = getProposal(db, check.escalates.proposalId)
  const next = getProposal(db, check.proposalId)

  if (
    first === null ||
    next === null ||
    first.check?.id !== check.escalates.checkId ||
    next.check?.id !== check.id ||
    next.state !== 'open' ||
    !sameTarget(first, next) ||
    isDecidedSince(db, first)
  ) {
    return null
  }

  const replaced = resolveProposal(db, first.id, {
    state: 'superseded',
    resolution: 'replaced',
    note: null,
    decisionIds: [],
    at: now.toISOString(),
    by: SYSTEM_ACTOR,
  })

  return replaced ? { proposalId: first.id, replacedBy: next.id } : null
}

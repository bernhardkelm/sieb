import type { DatabaseSync } from 'node:sqlite'

import type { ProposalInput } from '#core/proposalRecord.ts'
import { createProposal, type CreateProposalContext } from '#server/db/createProposal.ts'
import type { CreateProposalResult } from '#server/db/proposalCommandResult.ts'
import { seedToken } from '#server/db/__tests__/tokenFixture.ts'

/**
 * Files a proposal of a person, with a live propose token of the proposer in place.
 * @param {DatabaseSync} db - Database
 * @param {ProposalInput} input - Proposal
 * @param {CreateProposalContext} context - Proposer with a token id, registries and time
 * @returns {CreateProposalResult} - Result
 */
export const fileProposal = (
  db: DatabaseSync,
  input: ProposalInput,
  context: CreateProposalContext,
): CreateProposalResult => {
  const { tokenId, proposedBy } = context.proposer

  db.prepare('DELETE FROM api_tokens WHERE id = ?').run(tokenId)
  seedToken(db, { id: tokenId!, owner: proposedBy })

  return createProposal(db, input, context)
}

import type { DatabaseSync } from 'node:sqlite'

import { isTokenLive } from '#core/apiToken.ts'
import type { ProposalProposer } from '#core/proposalRecord.ts'
import { toToken, type ApiTokenRow, type StoredApiToken } from '#server/db/apiTokenRows.ts'
import { getCheck } from '#server/db/checkRepository.ts'

/** Who files a proposal and what its access rests on */
export interface ProposerAccess {
  proposer: ProposalProposer
  checkId: number | null // Auto-check whose token files it
  authExpiresAt: number | null // end of an OAuth access token in epoch seconds, which has no row
}

/**
 * Reads a token.
 * @param {DatabaseSync} db - Open database
 * @param {number} id - Token id
 * @returns {StoredApiToken | null} - Token, null when it was deleted
 */
const readToken = (db: DatabaseSync, id: number): StoredApiToken | null => {
  const row = db.prepare('SELECT * FROM api_tokens WHERE id = ?').get(id) as ApiTokenRow | undefined

  return row ? toToken(row) : null
}

/**
 * Returns whether a check still runs with a token.
 * @param {DatabaseSync} db - Open database
 * @param {number} checkId - Check
 * @param {number} tokenId - Token
 * @returns {boolean} - False once the check ended, went back into the queue or runs with another token
 */
const runsWith = (db: DatabaseSync, checkId: number, tokenId: number): boolean => {
  const check = getCheck(db, checkId)

  return check?.state === 'running' && check.tokenId === tokenId
}

/**
 * Returns whether the access a proposal is filed with still holds. The headers of a request are
 * verified before its body arrives, so the token can end in between. A token needs a live row of the
 * proposer with the propose scope, the token of a check also that the check runs with it. An OAuth
 * access token has no row and needs to be unexpired.
 * @param {DatabaseSync} db - Open database, inside the transaction that files the proposal
 * @param {ProposerAccess} access - Proposer, check and end of an OAuth token
 * @param {Date} now - Current time
 * @returns {boolean} - False when nothing may be filed
 */
export const holdsProposeAccess = (
  db: DatabaseSync,
  { proposer, checkId, authExpiresAt }: ProposerAccess,
  now: Date,
): boolean => {
  const { tokenId } = proposer

  if (proposer.proposedVia === 'oauth') {
    return checkId === null && authExpiresAt !== null && authExpiresAt * 1000 > now.getTime()
  }

  const token = tokenId === null ? null : readToken(db, tokenId)

  return (
    token !== null &&
    token.owner === proposer.proposedBy &&
    token.scope === 'propose' &&
    token.checkId === checkId &&
    isTokenLive(token, now) &&
    (checkId === null || runsWith(db, checkId, token.id))
  )
}

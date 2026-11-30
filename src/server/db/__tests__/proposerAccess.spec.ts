// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { PROPOSER } from '#core/__tests__/proposalBuilders.ts'
import { seedToken, type SeededToken } from '#server/db/__tests__/tokenFixture.ts'
import { MEMORY_DB, openDatabase } from '#server/db/openDatabase.ts'
import { holdsProposeAccess, type ProposerAccess } from '#server/db/proposerAccess.ts'

const NOW = new Date('2026-06-01T12:00:00.000Z')
const SECONDS = NOW.getTime() / 1000

/**
 * Checks the access of a proposer next to a seeded token 1 of dev.
 * @param {Partial<SeededToken> | null} token - Columns of the token, null for none
 * @param {Partial<ProposerAccess>} access - Access fields to set
 * @returns {boolean} - Whether it holds
 */
const holds = (
  token: Partial<SeededToken> | null,
  access: Partial<ProposerAccess> = {},
): boolean => {
  const db = openDatabase(MEMORY_DB)

  if (token !== null) {
    seedToken(db, token)
  }

  return holdsProposeAccess(
    db,
    { proposer: PROPOSER, checkId: null, authExpiresAt: null, ...access },
    NOW,
  )
}

/**
 * Returns the access of an OAuth caller.
 * @param {number | null} authExpiresAt - End of its access token
 * @returns {Partial<ProposerAccess>} - Access
 */
const oauth = (authExpiresAt: number | null): Partial<ProposerAccess> => ({
  proposer: { ...PROPOSER, proposedVia: 'oauth', tokenId: null },
  authExpiresAt,
})

describe('holdsProposeAccess', () => {
  it('holds for a live propose token of the proposer', () => {
    expect(holds({})).toBe(true)
  })

  it.each<[string, Partial<SeededToken> | null]>([
    ['deleted', null],
    ['expired', { expiresAt: NOW.toISOString() }],
    ['read-only', { scope: 'read' }],
    ['of another user', { owner: 'alice' }],
    ['of a check', { checkId: 7 }],
    ['with another id', { id: 2 }],
  ])('ends for a token that is %s', (_, token) => {
    expect(holds(token)).toBe(false)
  })

  it('ends for a revoked token', () => {
    const db = openDatabase(MEMORY_DB)

    seedToken(db)
    db.exec(`UPDATE api_tokens SET revoked_at = '2026-05-01T00:00:00.000Z', revoked_by = 'dev'`)
    expect(
      holdsProposeAccess(db, { proposer: PROPOSER, checkId: null, authExpiresAt: null }, NOW),
    ).toBe(false)
  })

  it('needs an unexpired access token and no row of an OAuth caller', () => {
    expect(holds(null, oauth(SECONDS + 1))).toBe(true)
    expect(holds(null, oauth(SECONDS))).toBe(false)
    expect(holds(null, oauth(null))).toBe(false)
    expect(holds(null, { ...oauth(SECONDS + 1), checkId: 7 })).toBe(false)
  })
})

import type { DatabaseSync } from 'node:sqlite'

import type { ApiTokenScope } from '#core/apiToken.ts'

/** A token row a test seeds */
export interface SeededToken {
  id: number
  owner: string
  scope: ApiTokenScope
  expiresAt: string
  checkId: number | null
}

/**
 * Inserts a token row, by default the propose token 1 of dev that PROPOSER files with.
 * @param {DatabaseSync} db - Database
 * @param {Partial<SeededToken>} token - Columns to set
 * @returns {void}
 */
export const seedToken = (db: DatabaseSync, token: Partial<SeededToken> = {}): void => {
  const { id = 1, owner = 'dev', scope = 'propose', checkId = null } = token

  db.prepare(
    `INSERT INTO api_tokens (id, owner, name, scope, token_prefix, token_hash, created_at,
       expires_at, check_id) VALUES (?, ?, 'laptop', ?, 'sieb_test', ?, ?, ?, ?)`,
  ).run(
    id,
    owner,
    scope,
    String(id).padStart(64, '0'),
    '2026-01-01T00:00:00.000Z',
    token.expiresAt ?? '2099-01-01T00:00:00.000Z',
    checkId,
  )
}

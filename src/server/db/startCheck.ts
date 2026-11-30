import type { DatabaseSync } from 'node:sqlite'

import type { ApiToken } from '#core/apiToken.ts'
import { checkTokenExpiry } from '#core/checkLimits.ts'
import type { ClaimSettings } from '#core/checkRunSettings.ts'
import type { TierFacts } from '#core/checkTier.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { sentColumns } from '#server/db/checkRunSettings.ts'
import { readClaimSettings } from '#server/db/claimSettings.ts'
import { mintCheckToken } from '#server/db/checkTokens.ts'

/** A check that was just started */
export interface StartedCheck {
  check: StoredCheck
  token: ApiToken
  secret: string
  settings: ClaimSettings
}

/** What a check starts with */
export interface CheckStart {
  finding: TierFacts
  timeoutSeconds: number
  privateAccess: boolean
  now: Date
}

/**
 * Marks a queued check running in phase preparing, as its next attempt, with the propose token of its requester, the tier
 * of its finding and the settings in force now, a later change of them no longer reaches it.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Queued check
 * @param {CheckStart} start - Finding as it is now, check timeout, private access and claim time
 * @returns {StartedCheck} - Running check, token, secret and settings
 */
export const startCheck = (
  db: DatabaseSync,
  check: StoredCheck,
  { finding, timeoutSeconds, privateAccess, now }: CheckStart,
): StartedCheck => {
  const at = now.toISOString()
  const { tier, settings } = readClaimSettings(db, finding, {
    escalated: check.escalates !== null,
    privateAccess,
  })
  const columns = sentColumns(db, settings)
  const expiresAt = checkTokenExpiry(now, timeoutSeconds)
  const { token, secret } = mintCheckToken(
    db,
    { owner: check.requestedBy, checkId: check.id, expiresAt },
    now,
  )

  db.prepare(
    `UPDATE checks SET state = 'running', phase = 'preparing', started_at = ?,
       heartbeat_at = ?, token_id = ?, run_settings = ?, host_list_hash = ?, tier = ?,
       attempt = attempt + 1
     WHERE id = ?`,
  ).run(at, at, token.id, JSON.stringify(columns.settings), columns.hostListHash, tier, check.id)

  return { check: getCheck(db, check.id) ?? check, token, secret, settings }
}

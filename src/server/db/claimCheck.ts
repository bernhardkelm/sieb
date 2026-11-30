import type { DatabaseSync } from 'node:sqlite'

import type { CredentialVault } from '#server/credentials/credentialVault.ts'
import { countRunningChecks } from '#server/db/checkRepository.ts'
import type { CheckRow, StoredCheck } from '#server/db/checkRows.ts'
import { toStoredCheck } from '#server/db/checkRows.ts'
import { readClaimTarget, type ClaimTarget } from '#server/db/claimTarget.ts'
import { endCheck } from '#server/db/endCheck.ts'
import { inTransaction } from '#server/db/inTransaction.ts'
import { queueOrderSql } from '#server/db/queueOrder.ts'
import { startCheck, type StartedCheck } from '#server/db/startCheck.ts'
import { readImageAccessSources } from '#server/visibility/imageAccessSources.ts'

export type ClaimedCheck = StartedCheck & ClaimTarget

export interface ClaimContext {
  publicRegistries: readonly string[]
  timeoutSeconds: number
  concurrency: number // checks that may run at once
  credentialVault?: CredentialVault | null // vault of usable credentials, null while private access is off
}

/** Result of one claim: the started check and the queued ones that could not start */
export interface ClaimResult {
  claimed: ClaimedCheck | null
  skipped: StoredCheck[] // failed or cancelled at claim, see readClaimTarget
}

/**
 * Reads the queued check whose turn it is.
 * @param {DatabaseSync} db - Open database
 * @returns {StoredCheck | null} - Check, null for an empty queue
 */
const nextQueued = (db: DatabaseSync): StoredCheck | null => {
  const row = db
    .prepare(`SELECT * FROM checks WHERE state = 'queued' ORDER BY ${queueOrderSql()} LIMIT 1`)
    .get() as CheckRow | undefined

  return row ? toStoredCheck(row) : null
}

/**
 * Starts the next queued check in one transaction unless as many checks run as may run at once:
 * mints the propose token of its requester and marks it running in phase preparing. Queued checks
 * that cannot or must not start any more end on the way, see readClaimTarget.
 * @param {DatabaseSync} db - Open database
 * @param {ClaimContext} context - Public registries, check timeout, concurrency and credential vault
 * @param {Date} now - Claim time
 * @returns {ClaimResult} - Started check with its token secret, and the checks that ended at claim
 */
export const claimCheck = (db: DatabaseSync, context: ClaimContext, now: Date): ClaimResult =>
  inTransaction(db, () => {
    const skipped: StoredCheck[] = []
    const { publicRegistries, credentialVault = null, timeoutSeconds, concurrency } = context

    if (countRunningChecks(db) >= concurrency) {
      return { claimed: null, skipped }
    }

    const sources = readImageAccessSources(db, { publicRegistries, credentialVault })

    for (let next = nextQueued(db); next !== null; next = nextQueued(db)) {
      const target = readClaimTarget(db, next, sources)

      if ('state' in target) {
        skipped.push(endCheck(db, next, target, now)?.check ?? next)
        continue
      }

      const started = startCheck(db, next, {
        finding: target.finding,
        timeoutSeconds,
        privateAccess: credentialVault !== null,
        now,
      })

      return { claimed: { ...started, ...target }, skipped }
    }

    return { claimed: null, skipped }
  })

import type { DatabaseSync } from 'node:sqlite'

import { MAX_LIMIT_RETURNS, MAX_SHARED_LIMIT_RETURNS } from '#core/usageLimit.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'

/**
 * Returns whether a limit stopped another check since the last one that got through started. Then
 * the limit is not the doing of the check alone. Echoes count, they stopped their checks as well.
 * @param {DatabaseSync} db - Open database
 * @param {number} checkId - Check
 * @returns {boolean} - True when other checks are stopped as well
 */
const isSharedLimit = (db: DatabaseSync, checkId: number): boolean =>
  db
    .prepare(
      `SELECT 1 FROM check_limit_hits WHERE check_id <> ? AND hit_at >
         COALESCE((SELECT MAX(started_at) FROM checks WHERE state = 'done'), '') LIMIT 1`,
    )
    .get(checkId) !== undefined

/**
 * Returns whether a check that a limit stopped again has used up its returns to the queue.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Running check, before the limit is recorded
 * @returns {boolean} - True when it fails instead of returning once more
 */
export const returnsUsedUp = (db: DatabaseSync, check: StoredCheck): boolean =>
  check.limitReturns >= (isSharedLimit(db, check.id) ? MAX_SHARED_LIMIT_RETURNS : MAX_LIMIT_RETURNS)

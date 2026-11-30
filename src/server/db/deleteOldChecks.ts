import type { DatabaseSync } from 'node:sqlite'

import { CHECK_DURATION_MS_SQL, TIMED_CHECK_STATES_SQL } from '#server/db/checkDurationSql.ts'
import { inTransaction } from '#server/db/inTransaction.ts'

/** Most checks one run deletes, keeps the write transaction short */
export const CHECK_DELETE_BATCH = 1000

/**
 * Lists the oldest checks that ended before a time. Open checks have no end and never match.
 * @param {DatabaseSync} db - Open database
 * @param {string} cutoff - ISO time
 * @param {number} limit - Most checks returned
 * @returns {number[]} - Check ids
 */
const oldCheckIds = (db: DatabaseSync, cutoff: string, limit: number): number[] =>
  (
    db
      .prepare(
        `SELECT id FROM checks WHERE finished_at IS NOT NULL AND finished_at < ?
         ORDER BY finished_at, id LIMIT ?`,
      )
      .all(cutoff, limit) as { id: number }[]
  ).map((row) => row.id)

/**
 * Deletes checks that ended before a time, oldest first, and adds them to deleted_check_totals in
 * the same transaction. Their proposals stay and keep naming the check.
 * @param {DatabaseSync} db - Open database
 * @param {Date} cutoff - Checks that ended before it are deleted
 * @param {number} limit - Most checks deleted
 * @returns {number} - Deleted checks
 */
export const deleteOldChecks = (
  db: DatabaseSync,
  cutoff: Date,
  limit: number = CHECK_DELETE_BATCH,
): number =>
  inTransaction(db, () => {
    const ids = oldCheckIds(db, cutoff.toISOString(), limit)

    if (ids.length === 0) {
      return 0
    }

    const list = JSON.stringify(ids)

    db.prepare(
      `INSERT INTO deleted_check_totals (state, checks, duration_ms, timed_checks, worker_returns)
       SELECT state, COUNT(*), CAST(COALESCE(SUM(d), 0) AS INTEGER), COUNT(d), SUM(worker_returns)
       FROM (
         SELECT state, worker_returns,
           CASE WHEN state IN ${TIMED_CHECK_STATES_SQL} THEN ${CHECK_DURATION_MS_SQL} END AS d
         FROM checks WHERE id IN (SELECT value FROM json_each(?)))
       GROUP BY state
       ON CONFLICT (state) DO UPDATE SET checks = checks + excluded.checks,
         duration_ms = MIN(duration_ms + excluded.duration_ms, ${Number.MAX_SAFE_INTEGER}),
         timed_checks = timed_checks + excluded.timed_checks,
         worker_returns = worker_returns + excluded.worker_returns`,
    ).run(list)
    db.prepare('DELETE FROM checks WHERE id IN (SELECT value FROM json_each(?))').run(list)

    return ids.length
  })

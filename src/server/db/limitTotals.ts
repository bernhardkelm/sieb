import type { DatabaseSync } from 'node:sqlite'

import { USAGE_LIMITS, type UsageLimit } from '#core/usageLimit.ts'
import { inTransaction } from '#server/db/inTransaction.ts'

/**
 * Deletes limit hits recorded before a time and adds them to deleted_limit_totals in the same
 * transaction, echoes are deleted uncounted.
 * @param {DatabaseSync} db - Open database
 * @param {Date} cutoff - Hits before it are deleted
 * @returns {void}
 */
export const deleteOldLimitHits = (db: DatabaseSync, cutoff: Date): void => {
  inTransaction(db, () => {
    db.prepare(
      `INSERT INTO deleted_limit_totals (limit_kind, hits)
       SELECT limit_kind, COUNT(*) FROM check_limit_hits WHERE hit_at < ? AND echo = 0
       GROUP BY limit_kind
       ON CONFLICT (limit_kind) DO UPDATE SET hits = hits + excluded.hits`,
    ).run(cutoff.toISOString())
    db.prepare('DELETE FROM check_limit_hits WHERE hit_at < ?').run(cutoff.toISOString())
  })
}

/**
 * Counts every limit hit ever recorded, by limit, so the counters only grow. A limit that stopped
 * several runs counts once.
 * @param {DatabaseSync} db - Open database
 * @returns {Record<UsageLimit, number>} - Count of every known limit
 */
export const readLimitTotals = (db: DatabaseSync): Record<UsageLimit, number> => {
  const rows = db
    .prepare(
      `SELECT limit_kind, SUM(n) AS n FROM (
         SELECT limit_kind, COUNT(*) AS n FROM check_limit_hits WHERE echo = 0 GROUP BY limit_kind
         UNION ALL SELECT limit_kind, hits FROM deleted_limit_totals)
       GROUP BY limit_kind`,
    )
    .all() as unknown as { limit_kind: string; n: number }[]
  const counts = new Map(rows.map((row) => [row.limit_kind, Number(row.n)]))

  return Object.fromEntries(USAGE_LIMITS.map((limit) => [limit, counts.get(limit) ?? 0])) as Record<
    UsageLimit,
    number
  >
}

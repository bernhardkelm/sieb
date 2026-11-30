import type { DatabaseSync } from 'node:sqlite'

import type { LimitHitView } from '#core/checkUsage/limitSignal.ts'
import { MAX_READ_LIMIT_HITS, type UsageLimit } from '#core/usageLimit.ts'

interface LimitHitRow {
  limit_kind: string
  hit_at: string
  resets_at: string | null
  paused_until: string
  resumed_at: string | null
  resumed_by: string | null
}

/**
 * Lists the newest limits recorded since a time, a limit that stopped several runs once.
 * @param {DatabaseSync} db - Open database
 * @param {Date} since - Earliest hit
 * @param {number} limit - Most hits returned
 * @returns {LimitHitView[]} - Hits, oldest first
 */
export const listLimitHits = (
  db: DatabaseSync,
  since: Date,
  limit: number = MAX_READ_LIMIT_HITS,
): LimitHitView[] =>
  (
    db
      .prepare(
        `SELECT limit_kind, hit_at, resets_at, paused_until, resumed_at, resumed_by
         FROM check_limit_hits WHERE hit_at >= ? AND echo = 0
         ORDER BY hit_at DESC, id DESC LIMIT ?`,
      )
      .all(since.toISOString(), limit) as unknown as LimitHitRow[]
  )
    .reverse()
    .map((row) => ({
      limit: row.limit_kind as UsageLimit,
      hitAt: row.hit_at,
      resetsAt: row.resets_at,
      pausedUntil: row.paused_until,
      resumedAt: row.resumed_at,
      resumedBy: row.resumed_by,
    }))

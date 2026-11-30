import type { DatabaseSync } from 'node:sqlite'

import { ECHO_SLACK_MS, RESET_MARGIN_MS } from '#core/usageLimit.ts'
import { doneSinceSql } from '#server/db/doneSinceSql.ts'

/** What a hit stores of its pause */
export interface StoredPause {
  until: string
  streak: number // limits without reset time in a row, 0 for one with a reset time
}

/** A run a limit stopped */
export interface LimitedRun {
  startedAt: string | null
  resetsAt: string | null // plausible reset time, null without one
}

const ECHOED = `SELECT paused_until AS until, streak FROM check_limit_hits h
  WHERE echo = 0 AND hit_at >= :startedAt AND paused_until > :now AND paused_until >= :earliestEnd
    AND NOT EXISTS (${doneSinceSql('h.hit_at')})
  ORDER BY paused_until DESC, id DESC LIMIT 1`

/**
 * Finds the earlier hit that the limit of a stopped run repeats. The run was under way when that
 * limit came, the pause it started would still go on, whether or not somebody resumed, no check
 * that started since got through, and the run names no reset time past that pause.
 * @param {DatabaseSync} db - Open database
 * @param {LimitedRun} run - Start and reset time
 * @param {Date} now - When the limit was reported
 * @returns {StoredPause | null} - Pause of that hit, the one that ends last, null for a limit of its own
 */
export const echoedPause = (
  db: DatabaseSync,
  { startedAt, resetsAt }: LimitedRun,
  now: Date,
): StoredPause | null => {
  if (startedAt === null) {
    return null
  }

  const earliestEnd =
    resetsAt === null ? now : new Date(Date.parse(resetsAt) + RESET_MARGIN_MS - ECHO_SLACK_MS)
  const row = db.prepare(ECHOED).get({
    startedAt,
    now: now.toISOString(),
    earliestEnd: earliestEnd.toISOString(),
  })

  return row === undefined ? null : (row as unknown as StoredPause)
}

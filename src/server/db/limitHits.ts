import type { DatabaseSync } from 'node:sqlite'

import type { CheckUsage } from '#core/checkUsage.ts'
import {
  isPlausibleReset,
  pauseEnd,
  type CheckPause,
  type ReportedLimit,
  type UsageLimit,
} from '#core/usageLimit.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import type { StoredRunSettings } from '#server/db/checkRunSettings.ts'

interface PauseRow {
  hit_at: string
  limit_kind: string
  resets_at: string | null
  paused_until: string
}

/** A limited run before it is recorded */
export interface LimitHit {
  check: StoredCheck
  limit: ReportedLimit
  requeued: boolean // false when the limit left its check ended
  durationMs: number
  usage: CheckUsage | null
  settings: StoredRunSettings | null // what the run ran with
}

/**
 * Returns how many limits without a reset time came in a row, the one to record included. A check
 * that ended done after the last hit starts over.
 * @param {DatabaseSync} db - Open database
 * @returns {number} - At least 1
 */
const nextStreak = (db: DatabaseSync): number => {
  const last = db
    .prepare('SELECT hit_at, streak FROM check_limit_hits ORDER BY id DESC LIMIT 1')
    .get() as { hit_at: string; streak: number } | undefined

  if (last === undefined) {
    return 1
  }

  const through = db
    .prepare(`SELECT 1 FROM checks WHERE state = 'done' AND finished_at > ? LIMIT 1`)
    .get(last.hit_at)

  return through === undefined ? last.streak + 1 : 1
}

/**
 * Records a limit and thereby pauses the claims. An implausible reset time counts as none.
 * @param {DatabaseSync} db - Open database
 * @param {LimitHit} hit - Stopped check, limit and what the run used
 * @param {Date} now - When the limit was reported
 * @returns {CheckPause} - Pause the hit starts
 */
export const recordLimitHit = (db: DatabaseSync, hit: LimitHit, now: Date): CheckPause => {
  const { kind, resetsAt: reported } = hit.limit
  const resetsAt =
    reported !== null && isPlausibleReset(Date.parse(reported), now) ? reported : null
  const streak = resetsAt === null ? nextStreak(db) : 0
  const until = pauseEnd(resetsAt, streak, now).toISOString()

  db.prepare(
    `INSERT INTO check_limit_hits (hit_at, check_id, limit_kind, resets_at, paused_until, streak,
       requeued, started_at, token_id, duration_ms, usage, run_settings, tier, escalated_from)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    now.toISOString(),
    hit.check.id,
    kind,
    resetsAt,
    until,
    streak,
    hit.requeued ? 1 : 0,
    hit.check.startedAt,
    hit.check.tokenId,
    hit.durationMs,
    hit.usage === null ? null : JSON.stringify(hit.usage),
    hit.settings === null ? null : JSON.stringify(hit.settings),
    hit.check.tier,
    hit.check.escalates?.checkId ?? null,
  )

  return { since: now.toISOString(), until, estimated: resetsAt === null, limit: kind }
}

/**
 * Reads the pause in force, the one that ends last.
 * @param {DatabaseSync} db - Open database
 * @param {Date} now - Current time
 * @returns {CheckPause | null} - Pause, null when claims are not paused
 */
export const readPause = (db: DatabaseSync, now: Date): CheckPause | null => {
  const row = db
    .prepare(
      `SELECT hit_at, limit_kind, resets_at, paused_until FROM check_limit_hits
       WHERE resumed_at IS NULL AND paused_until > ? ORDER BY paused_until DESC, id DESC LIMIT 1`,
    )
    .get(now.toISOString()) as PauseRow | undefined

  return row === undefined
    ? null
    : {
        since: row.hit_at,
        until: row.paused_until,
        estimated: row.resets_at === null,
        limit: row.limit_kind as UsageLimit,
      }
}

/**
 * Ends every pause in force.
 * @param {DatabaseSync} db - Open database
 * @param {string} actor - Who resumed
 * @param {Date} now - When
 * @returns {boolean} - Whether claims were paused
 */
export const clearPause = (db: DatabaseSync, actor: string, now: Date): boolean =>
  db
    .prepare(
      `UPDATE check_limit_hits SET resumed_at = ?, resumed_by = ?
       WHERE resumed_at IS NULL AND paused_until > ?`,
    )
    .run(now.toISOString(), actor, now.toISOString()).changes > 0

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
import { echoedPause, type StoredPause } from '#server/db/limitEchoes.ts'
import { nextStreak } from '#server/db/limitStreak.ts'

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
 * Returns the pause a limit starts.
 * @param {DatabaseSync} db - Open database
 * @param {number} checkId - Check it stopped
 * @param {string | null} resetsAt - Plausible reset time, null without one
 * @param {Date} now - When the limit was reported
 * @returns {StoredPause} - End and streak
 */
const newPause = (
  db: DatabaseSync,
  checkId: number,
  resetsAt: string | null,
  now: Date,
): StoredPause => {
  const streak = resetsAt === null ? nextStreak(db, checkId) : 0

  return { until: pauseEnd(resetsAt, streak, now).toISOString(), streak }
}

/**
 * Records a limit and thereby pauses the claims, unless it repeats an earlier one, see echoedPause.
 * An implausible reset time counts as none.
 * @param {DatabaseSync} db - Open database
 * @param {LimitHit} hit - Stopped check, limit and what the run used
 * @param {Date} now - When the limit was reported
 * @returns {CheckPause | null} - Pause the hit starts, null for an echo
 */
export const recordLimitHit = (db: DatabaseSync, hit: LimitHit, now: Date): CheckPause | null => {
  const { kind, resetsAt: reported } = hit.limit
  const resetsAt =
    reported !== null && isPlausibleReset(Date.parse(reported), now) ? reported : null
  const echoed = echoedPause(db, { startedAt: hit.check.startedAt, resetsAt }, now)
  const { until, streak } = echoed ?? newPause(db, hit.check.id, resetsAt, now)

  db.prepare(
    `INSERT INTO check_limit_hits (hit_at, check_id, limit_kind, resets_at, paused_until, streak,
       echo, requeued, started_at, token_id, duration_ms, usage, run_settings, tier, escalated_from)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    now.toISOString(),
    hit.check.id,
    kind,
    resetsAt,
    until,
    streak,
    echoed === null ? 0 : 1,
    hit.requeued ? 1 : 0,
    hit.check.startedAt,
    hit.check.tokenId,
    hit.durationMs,
    hit.usage === null ? null : JSON.stringify(hit.usage),
    hit.settings === null ? null : JSON.stringify(hit.settings),
    hit.check.tier,
    hit.check.escalates?.checkId ?? null,
  )

  return echoed === null
    ? { since: now.toISOString(), until, estimated: resetsAt === null, limit: kind }
    : null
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
       WHERE resumed_at IS NULL AND echo = 0 AND paused_until > ?
       ORDER BY paused_until DESC, id DESC LIMIT 1`,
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
       WHERE resumed_at IS NULL AND echo = 0 AND paused_until > ?`,
    )
    .run(now.toISOString(), actor, now.toISOString()).changes > 0

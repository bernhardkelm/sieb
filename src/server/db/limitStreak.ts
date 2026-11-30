import type { DatabaseSync } from 'node:sqlite'

import { THROUGH_AFTER_HIT_MS } from '#core/usageLimit.ts'

// the end from start and run time, a lost or late reported run is stored as finished later than it ended
const ENDED_AT = `strftime('%Y-%m-%dT%H:%M:%fZ', c.started_at, (c.duration_ms / 1000.0) || ' seconds')`

// the bound on finished_at adds nothing but the index checks_finished
const GOT_THROUGH = `SELECT 1 FROM checks c
  WHERE c.state = 'done' AND c.finished_at > :hitAt AND (c.started_at > :hitAt OR (
    ${ENDED_AT} > :throughAt AND c.id <> :checkId AND NOT EXISTS (
      SELECT 1 FROM check_limit_hits h WHERE h.check_id = c.id AND h.requeued = 0)))
  LIMIT 1`

/**
 * Returns how many limits without a reset time came in a row, the one to record included, echoes
 * left out. It starts over once a check got through since the last of them: it started after that
 * limit and is done, or it was under way then, went on for more than THROUGH_AFTER_HIT_MS and is
 * done. One of the latter that a limit stopped after it had filed its proposal did not get through.
 * @param {DatabaseSync} db - Open database
 * @param {number} checkId - Check the limit to record stopped
 * @returns {number} - At least 1
 */
export const nextStreak = (db: DatabaseSync, checkId: number): number => {
  const last = db
    .prepare('SELECT hit_at, streak FROM check_limit_hits WHERE echo = 0 ORDER BY id DESC LIMIT 1')
    .get() as { hit_at: string; streak: number } | undefined

  if (last === undefined) {
    return 1
  }

  const through = db.prepare(GOT_THROUGH).get({
    hitAt: last.hit_at,
    throughAt: new Date(Date.parse(last.hit_at) + THROUGH_AFTER_HIT_MS).toISOString(),
    checkId,
  })

  return through === undefined ? last.streak + 1 : 1
}

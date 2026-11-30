import type { DatabaseSync } from 'node:sqlite'

import type { Clock } from '#core/clock.ts'
import { DAY_MS, MINUTE_MS } from '#core/timeUnits.ts'
import { deleteOldChecks } from '#server/db/deleteOldChecks.ts'
import { deleteOldLimitHits } from '#server/db/limitTotals.ts'
import { deleteUnusedHostLists } from '#server/db/hostListRepository.ts'
import { repeatTask, runLogged, type RepeatedTask } from '#server/repeatTask.ts'

export const CHECK_RETENTION_INTERVAL_MS = 15 * MINUTE_MS

/**
 * Deletes ended checks and recorded Claude limits past the retention right away and then every
 * interval, at most one batch of checks per run, with the host lists no check refers to any more,
 * and logs how many checks. A step that fails is logged and stops no other one. Runs whether
 * Auto-check is on or off, so switching the feature off never keeps stored replies beyond the
 * configured time.
 * @param {{ db: DatabaseSync; clock: Clock; retentionDays: number; log?: (message: string) => void; intervalMs?: number; batch?: number }} deps - Database, clock, days an ended check is kept, logger, interval and batch size
 * @returns {RepeatedTask} - Handle to stop the timer
 */
export const startCheckRetention = ({
  db,
  clock,
  retentionDays,
  log = console.error,
  intervalMs = CHECK_RETENTION_INTERVAL_MS,
  batch,
}: {
  db: DatabaseSync
  clock: Clock
  retentionDays: number
  log?: (message: string) => void
  intervalMs?: number
  batch?: number
}): RepeatedTask => {
  const steps: [string, (cutoff: Date) => void][] = [
    [
      'check cleanup',
      (cutoff) => {
        const deleted = deleteOldChecks(db, cutoff, batch)

        if (deleted > 0) {
          log(
            `[sieb] check cleanup deleted ${deleted} checks that ended more than ${retentionDays} days ago`,
          )
        }
      },
    ],
    ['host list cleanup', () => deleteUnusedHostLists(db)],
    ['limit hit cleanup', (cutoff) => deleteOldLimitHits(db, cutoff)],
  ]

  return repeatTask(
    'check cleanup',
    () => {
      const cutoff = new Date(clock().getTime() - retentionDays * DAY_MS)

      for (const [name, step] of steps) {
        runLogged(name, () => step(cutoff), log)
      }
    },
    intervalMs,
    log,
  )
}

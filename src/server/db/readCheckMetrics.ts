import type { DatabaseSync } from 'node:sqlite'

import { ENDED_CHECK_STATES, OPEN_CHECK_STATES } from '#core/check.ts'
import type { CheckMetrics } from '#core/checkMetricsText.ts'
import { CHECK_DURATION_MS_SQL, TIMED_CHECK_STATES_SQL } from '#server/db/checkDurationSql.ts'
import { readPause } from '#server/db/limitHits.ts'
import { readLimitTotals } from '#server/db/limitTotals.ts'

interface DeletedTotalsRow {
  state: string
  checks: number
  duration_ms: number
  timed_checks: number
  worker_returns: number
}

/**
 * Counts the checks per state, sums the run time of the done and failed ones and counts the Claude
 * limits and the worker returns, what the retention deleted included, so the counters only grow. The run time is summed
 * as REAL, no stored value makes the read fail.
 * @param {DatabaseSync} db - Open database
 * @param {boolean | null} workerOnline - Worker presence, null while checks are off
 * @param {Date} now - Current time
 * @returns {CheckMetrics} - Check values of /metrics
 */
export const readCheckMetrics = (
  db: DatabaseSync,
  workerOnline: boolean | null,
  now: Date,
): CheckMetrics => {
  const counts = new Map(
    (
      db.prepare('SELECT state, COUNT(*) AS n FROM checks GROUP BY state').all() as {
        state: string
        n: number
      }[]
    ).map((row) => [row.state, Number(row.n)]),
  )
  const duration = db
    .prepare(
      `SELECT TOTAL(d) AS total, COUNT(d) AS n FROM (
         SELECT ${CHECK_DURATION_MS_SQL} AS d FROM checks
         WHERE state IN ${TIMED_CHECK_STATES_SQL})`,
    )
    .get() as { total: number; n: number }
  const returns = db.prepare('SELECT TOTAL(worker_returns) AS n FROM checks').get() as { n: number }
  const deleted = db
    .prepare(
      `SELECT state, CAST(checks AS REAL) AS checks, CAST(duration_ms AS REAL) AS duration_ms,
         CAST(timed_checks AS REAL) AS timed_checks,
         CAST(worker_returns AS REAL) AS worker_returns FROM deleted_check_totals`,
    )
    .all() as unknown as DeletedTotalsRow[]
  const deletedOf = new Map(deleted.map((row) => [row.state, row.checks]))

  return {
    open: Object.fromEntries(
      OPEN_CHECK_STATES.map((state) => [state, counts.get(state) ?? 0]),
    ) as CheckMetrics['open'],
    finished: Object.fromEntries(
      ENDED_CHECK_STATES.map((state) => [
        state,
        (counts.get(state) ?? 0) + (deletedOf.get(state) ?? 0),
      ]),
    ) as CheckMetrics['finished'],
    durationSecondsSum:
      deleted.reduce((sum, row) => sum + row.duration_ms, Number(duration.total)) / 1000,
    durationCount: deleted.reduce((sum, row) => sum + row.timed_checks, Number(duration.n)),
    limitHits: readLimitTotals(db),
    workerReturns: deleted.reduce((sum, row) => sum + row.worker_returns, Number(returns.n)),
    paused: readPause(db, now) !== null,
    workerOnline,
  }
}

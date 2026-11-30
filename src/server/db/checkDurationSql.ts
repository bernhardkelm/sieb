import { MAX_CHECK_DURATION_MS } from '#core/checkLimits.ts'

/** SQL expression of a reported run time in ms, capped for rows stored without the cap */
export const REPORTED_DURATION_MS_SQL = `MIN(duration_ms, ${MAX_CHECK_DURATION_MS})`

/**
 * SQL expression of how long an ended check ran, in ms: the duration the worker reported, else
 * the time between start and end, NULL for a check that never started or has not ended. Capped, so
 * a sum over any number of checks stays a safe integer.
 */
export const CHECK_DURATION_MS_SQL = `COALESCE(${REPORTED_DURATION_MS_SQL},
  CASE WHEN started_at IS NOT NULL
  THEN MIN(MAX(0, ROUND((julianday(finished_at) - julianday(started_at)) * 86400000)),
    ${MAX_CHECK_DURATION_MS}) END)`

/** Ended states whose duration counts, a cancelled check stopped before its end */
export const TIMED_CHECK_STATES_SQL = `('done', 'failed')`

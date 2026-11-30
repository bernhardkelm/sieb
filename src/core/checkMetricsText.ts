import {
  ENDED_CHECK_STATES,
  OPEN_CHECK_STATES,
  type EndedCheckState,
  type OpenCheckState,
} from '#core/check.ts'
import { metricHeader, sample } from '#core/metricsFormat.ts'
import { USAGE_LIMITS, type UsageLimit } from '#core/usageLimit.ts'

/** Auto-check values of /metrics, from the database but the worker presence */
export interface CheckMetrics {
  open: Record<OpenCheckState, number>
  finished: Record<EndedCheckState, number> // every check that ever ended, deleted ones included
  durationSecondsSum: number // done and failed checks with a duration
  durationCount: number
  limitHits: Record<UsageLimit, number> // every limit a worker ever reported, deleted ones included
  workerReturns: number // times a stopped or lost worker put a check back, deleted ones included
  paused: boolean // claims wait for a Claude limit
  workerOnline: boolean | null // null while SIEB_CHECKS_ENABLED is off
}

/**
 * Renders the Auto-check series: the open checks per state, the ended checks per status as a
 * counter, the run time of done and failed checks as a summary without quantiles, the reported
 * Claude limits and the returns of stopped or lost workers as counters and, only while checks are
 * enabled, whether claims are paused and whether a worker is online.
 * @param {CheckMetrics} metrics - Check values
 * @returns {string[]} - HELP, TYPE and sample lines
 */
export const renderCheckMetrics = (metrics: CheckMetrics): string[] => [
  ...metricHeader('sieb_checks_open', 'gauge', 'Auto-checks waiting or running, by state.'),
  ...OPEN_CHECK_STATES.map((state) => sample('sieb_checks_open', { state }, metrics.open[state])),
  ...metricHeader(
    'sieb_checks_finished_total',
    'counter',
    'Auto-checks that ended, by final status.',
  ),
  ...ENDED_CHECK_STATES.map((status) =>
    sample('sieb_checks_finished_total', { status }, metrics.finished[status]),
  ),
  ...metricHeader(
    'sieb_check_duration_seconds',
    'summary',
    'Run time of the Auto-checks that ended done or failed.',
  ),
  sample('sieb_check_duration_seconds_sum', {}, metrics.durationSecondsSum),
  sample('sieb_check_duration_seconds_count', {}, metrics.durationCount),
  ...metricHeader(
    'sieb_check_limit_hits_total',
    'counter',
    'Claude limits that stopped an Auto-check, by limit.',
  ),
  ...USAGE_LIMITS.map((limit) =>
    sample('sieb_check_limit_hits_total', { limit }, metrics.limitHits[limit]),
  ),
  ...metricHeader(
    'sieb_check_worker_returns_total',
    'counter',
    'Times a stopped or lost worker put an Auto-check back into the queue.',
  ),
  sample('sieb_check_worker_returns_total', {}, metrics.workerReturns),
  ...(metrics.workerOnline === null
    ? []
    : [
        ...metricHeader(
          'sieb_checks_paused',
          'gauge',
          'Whether Auto-checks wait for a Claude limit to reset.',
        ),
        sample('sieb_checks_paused', {}, metrics.paused ? 1 : 0),
        ...metricHeader(
          'sieb_check_worker_online',
          'gauge',
          'Whether an Auto-check worker reached sieb within the last 90 seconds.',
        ),
        sample('sieb_check_worker_online', {}, metrics.workerOnline ? 1 : 0),
      ]),
]

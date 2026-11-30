import { MAX_CHECK_CONCURRENCY } from '#core/checkLimits.ts'
import { DAY_MS, MINUTE_MS } from '#core/timeUnits.ts'

/** Claude limit that stopped a check: plan limits, an unnamed usage limit, an API rate limit or an overloaded API */
export const USAGE_LIMITS = [
  'session', // 5-hour window of the plan
  'weekly',
  'opus', // weekly limits of one model family
  'sonnet',
  'fable',
  'usage',
  'rate_limit',
  'overloaded',
] as const

export type UsageLimit = (typeof USAGE_LIMITS)[number]

/** What a limit is called in texts for humans */
export const LIMIT_NAMES: Record<UsageLimit, string> = {
  session: '5-hour limit',
  weekly: 'weekly limit',
  opus: 'Opus limit',
  sonnet: 'Sonnet limit',
  fable: 'Fable limit',
  usage: 'unnamed usage limit',
  rate_limit: 'API rate limit',
  overloaded: 'API overload',
}

/** Limit a worker reports with a limited result */
export interface ReportedLimit {
  kind: UsageLimit
  resetsAt: string | null // ISO time, null when Claude gave none the worker could read
}

/** Pause of all claims after a limited check */
export interface CheckPause {
  since: string // when the limit was reported
  until: string // claims go on from here
  estimated: boolean // Claude gave no reset time, until is a fixed wait
  limit: UsageLimit
}

/** Reset times further ahead are implausible, weekly limits reset within 7 days */
export const MAX_RESET_AHEAD_MS = 8 * DAY_MS

/** Slack past a reported reset time */
export const RESET_MARGIN_MS = 2 * MINUTE_MS

/** Shortest pause after a limit with a reset time, bounds how often a worker can report one */
export const MIN_PAUSE_MS = 10 * MINUTE_MS

/** How far past the end of a pause the reset time of another hit may lead for both to be the same limit */
export const ECHO_SLACK_MS = 2 * MINUTE_MS

/** Pause after a limit without reset time, the next step for every such limit in a row, the last one repeats */
export const ESTIMATED_PAUSES_MS = [30 * MINUTE_MS, 60 * MINUTE_MS, 120 * MINUTE_MS] as const

/** How long after a limit a run that was under way has to go on and end done to show that the limit let it through, a hard one stops a run sooner */
export const THROUGH_AFTER_HIT_MS = MINUTE_MS

/** Newest limit hits the usage overview reads, 30 days hold fewer unless somebody keeps resuming: at most one per run that may go on at once and pause */
export const MAX_READ_LIMIT_HITS = 5000 * MAX_CHECK_CONCURRENCY

/** Returns after a limit that leave a check its place in the queue, later ones put it behind */
export const KEPT_PLACE_RETURNS = 2

/** Returns after which the next limit fails a check, while no other check is stopped by one */
export const MAX_LIMIT_RETURNS = 10

/** The same while other checks are stopped too, so a limit of the plan never fails a whole queue */
export const MAX_SHARED_LIMIT_RETURNS = 50

/**
 * Returns whether a reset time can be true: after now and not further ahead than a limit lasts.
 * @param {number} at - Reset time in epoch milliseconds
 * @param {Date} now - Current time
 * @param {number} maxAheadMs - Longest plausible wait
 * @returns {boolean} - False for a past, too distant or invalid time
 */
export const isPlausibleReset = (
  at: number,
  now: Date,
  maxAheadMs: number = MAX_RESET_AHEAD_MS,
): boolean => at > now.getTime() && at - now.getTime() <= maxAheadMs

/**
 * Returns the end of the pause after a limit.
 * @param {string | null} resetsAt - Plausible reset time, null without one
 * @param {number} streak - Limits without reset time in a row, this one included
 * @param {Date} now - When the limit was reported
 * @returns {Date} - Reset time plus RESET_MARGIN_MS and at least MIN_PAUSE_MS from now, else now plus the estimated pause
 */
export const pauseEnd = (resetsAt: string | null, streak: number, now: Date): Date => {
  if (resetsAt !== null) {
    return new Date(Math.max(Date.parse(resetsAt) + RESET_MARGIN_MS, now.getTime() + MIN_PAUSE_MS))
  }

  const step = Math.min(Math.max(streak, 1), ESTIMATED_PAUSES_MS.length) - 1

  return new Date(now.getTime() + ESTIMATED_PAUSES_MS[step]!)
}

/**
 * Returns the error of a check that limits stopped too often.
 * @param {UsageLimit} kind - Last limit
 * @param {number} returns - Returns to the queue before it
 * @returns {string} - Error for humans
 */
export const limitReturnsError = (kind: UsageLimit, returns: number): string =>
  `Stopped by a Claude limit (${LIMIT_NAMES[kind]}) again after ${returns} returns to the queue.`

/**
 * Returns the error of a check whose worker stopped or was lost too often.
 * @param {number} returns - Returns to the queue before it
 * @returns {string} - Error for humans
 */
export const workerReturnsError = (returns: number): string =>
  `The worker stopped or was lost again after ${returns} returns to the queue.`

import { MINUTE_MS } from '#core/timeUnits.ts'

/** Checks that run at once */
export const DEFAULT_CHECK_CONCURRENCY = 1
export const MAX_CHECK_CONCURRENCY = 8

/** Returns after which the next stopped or lost worker fails a check */
export const MAX_WORKER_RETURNS = 3

/** Returns by stopped or lost workers that leave a check its place in the queue, later ones put it behind */
export const KEPT_PLACE_WORKER_RETURNS = 1

/** Findings one POST /api/checks may queue */
export const MAX_CHECK_FINDINGS = 100

/** Queued and running checks at once, guards against accidental floods, not a daily limit */
export const MAX_OPEN_CHECKS = 500

/** Finished and cancelled checks GET /api/checks lists */
export const MAX_RECENT_CHECKS = 50

/** Ended checks one page of GET /api/checks/history lists */
export const CHECK_HISTORY_PAGE = 250

/** Days an ended check is kept, the usage overview reads the last 30 */
export const DEFAULT_CHECK_RETENTION_DAYS = 180
export const MIN_CHECK_RETENTION_DAYS = 30
export const MAX_CHECK_RETENTION_DAYS = 3650

/** Images of a finding one check pulls, distinct digests of its open instances */
export const MAX_CHECK_IMAGES = 3

/** Longest error text of a check, in code points like textLength */
export const MAX_CHECK_ERROR_LENGTH = 500

/** Models one check reports and the longest model id kept, in characters */
export const MAX_CHECK_MODELS = 8
export const MAX_CHECK_MODEL_LENGTH = 100

/** Longest reply of a check, in code points like textLength */
export const MAX_CHECK_REPLY_LENGTH = 4000

export const DEFAULT_CHECK_TIMEOUT_SECONDS = 1200
export const MAX_CHECK_TIMEOUT_SECONDS = 4 * 60 * 60

export const DEFAULT_CHECK_MAX_TURNS = 60
export const MAX_CHECK_MAX_TURNS = 500

/** How often the worker sends a heartbeat during a check */
export const HEARTBEAT_INTERVAL_MS = 30 * 1000

/** A running check without a heartbeat for this long has lost its worker */
export const HEARTBEAT_STALE_MS = 4 * HEARTBEAT_INTERVAL_MS

/** Slack past the configured timeout before sieb fails a running check itself */
export const TIMEOUT_MARGIN_MS = MINUTE_MS

/** A worker counts as online while its last request is at most this old, three heartbeats */
export const WORKER_ONLINE_MS = 3 * HEARTBEAT_INTERVAL_MS

/** Longest idle poll interval of the worker, well inside WORKER_ONLINE_MS */
export const MAX_WORKER_POLL_SECONDS = 60

/** Longest run time a worker report or a stored check counts with, in milliseconds */
export const MAX_CHECK_DURATION_MS = MAX_CHECK_TIMEOUT_SECONDS * 1000 + 10 * MINUTE_MS

/** Largest token count, turn number and cost one run counts with */
export const MAX_RUN_TOKENS = 1_000_000_000
export const MAX_RUN_TURNS = 10_000
export const MAX_RUN_COST_USD = 100_000

/** Lifetime of the check token beyond the configured timeout */
export const CHECK_TOKEN_GRACE_MS = 10 * MINUTE_MS

/**
 * Returns the name of the personal token a check runs with.
 * @param {number} checkId - Check id
 * @returns {string} - Token name such as "Auto-check #12"
 */
export const checkTokenName = (checkId: number): string => `Auto-check #${checkId}`

/**
 * Returns the expiry of the token minted when a check starts.
 * @param {Date} startedAt - Claim time
 * @param {number} timeoutSeconds - Configured check timeout
 * @returns {Date} - Timeout plus CHECK_TOKEN_GRACE_MS after the start
 */
export const checkTokenExpiry = (startedAt: Date, timeoutSeconds: number): Date =>
  new Date(startedAt.getTime() + timeoutSeconds * 1000 + CHECK_TOKEN_GRACE_MS)

/** Why a running check may not go on */
export type CheckTimeoutError =
  | { kind: 'lost' } // its worker sends no heartbeats any more, the check goes back to the queue
  | { kind: 'timed_out'; error: string } // error for humans

/**
 * Returns why a running check has timed out, if it has: no heartbeat for HEARTBEAT_STALE_MS, or
 * running longer than the timeout plus TIMEOUT_MARGIN_MS. A check both apply to counts as lost.
 * @param {{ startedAt: string; heartbeatAt: string }} check - Start and last heartbeat of a running check
 * @param {Date} now - Current time
 * @param {number} timeoutSeconds - Configured check timeout
 * @returns {CheckTimeoutError | null} - Kind, with an error text for one that fails, null while the check may keep running
 */
export const checkTimeoutError = (
  check: { startedAt: string; heartbeatAt: string },
  now: Date,
  timeoutSeconds: number,
): CheckTimeoutError | null => {
  const at = now.getTime()

  if (at - Date.parse(check.heartbeatAt) > HEARTBEAT_STALE_MS) {
    return { kind: 'lost' }
  }

  if (at - Date.parse(check.startedAt) > timeoutSeconds * 1000 + TIMEOUT_MARGIN_MS) {
    return {
      kind: 'timed_out',
      error: `Timed out: the check ran longer than ${timeoutSeconds} seconds.`,
    }
  }

  return null
}

/**
 * Cuts a text to a number of code points, the unit SQLite length() counts, so a cut text passes
 * the length checks of the checks table.
 * @param {string} text - Text
 * @param {number} max - Longest result
 * @returns {string} - Text of at most max characters
 */
export const capText = (text: string, max: number): string => {
  const chars = Array.from(text)

  return chars.length <= max ? text : chars.slice(0, max).join('')
}

/**
 * Counts the code points of a text, the unit SQLite length() and capText count.
 * @param {string} text - Text
 * @returns {number} - Code points
 */
export const textLength = (text: string): number => Array.from(text).length

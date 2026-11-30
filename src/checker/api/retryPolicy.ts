const RETRY_MS = 2000
const RETRY_MAX_MS = 5000

/**
 * Returns whether a refused request is worth repeating: timeouts, rate limits and server errors
 * are, other client errors such as 400, 404 or 413 are final.
 * @param {number} status - HTTP status
 * @returns {boolean} - Whether to retry
 */
export const isRetryableStatus = (status: number): boolean =>
  status >= 500 || status === 408 || status === 429

/**
 * Returns the wait after a failed attempt, growing up to five seconds.
 * @param {number} attempt - Number of the failed attempt, from 1
 * @param {number} stepMs - Growth per attempt, shortened in tests
 * @returns {number} - Delay in milliseconds
 */
export const retryDelayMs = (attempt: number, stepMs: number = RETRY_MS): number =>
  Math.min(stepMs * attempt, RETRY_MAX_MS)

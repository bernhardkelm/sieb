import { MINUTE_MS } from '#core/timeUnits.ts'
import { retryDelayMs } from '#checker/api/retryPolicy.ts'
import { CheckFailure } from '#checker/CheckFailure.ts'
import { wait } from '#checker/wait.ts'

/** Longest time a request to sieb is repeated, a restart of sieb fits into it */
export const REQUEST_BUDGET_MS = MINUTE_MS

/** The preparation a request belongs to */
export interface RequestContext {
  signal: AbortSignal // ends the request and its retries
  remainingMs: () => number // time left until the check deadline
  log: (line: string) => void
}

/** A failed attempt worth repeating */
export class RetryableFailure extends Error {}

/**
 * Repeats a request until it ends otherwise than with a RetryableFailure, for REQUEST_BUDGET_MS and
 * never past the check deadline. An attempt the end cuts keeps the reason of the one before.
 * @param {string} label - Names the check in the log line and the error of an abort
 * @param {RequestContext} context - Abort signal, deadline and log of the preparation
 * @param {(signal: AbortSignal) => Promise<T>} request - One attempt, ended by the signal
 * @returns {Promise<T>} - Result of the request
 * @throws {CheckFailure} - When the time is up or the preparation was aborted
 */
export const retryRequest = async <T>(
  label: string,
  context: RequestContext,
  request: (signal: AbortSignal) => Promise<T>,
): Promise<T> => {
  const budget = new AbortController()
  const timer = setTimeout(
    () =>
      budget.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')),
    Math.max(0, Math.min(REQUEST_BUDGET_MS, context.remainingMs())),
  )
  const end = AbortSignal.any([context.signal, budget.signal])
  let reason: string | null = null

  try {
    for (let attempt = 1; ; attempt++) {
      try {
        return await request(end)
      } catch (error) {
        if (!(error instanceof RetryableFailure)) {
          throw error
        }

        if (attempt === 1 && !end.aborted) {
          context.log(`[sieb-fetcher] ${label}: ${error.message}, retrying`)
        }

        reason = end.aborted && reason !== null ? reason : error.message
      }

      await wait(retryDelayMs(attempt), end)

      if (end.aborted) {
        throw new CheckFailure(context.signal.aborted ? `${label} aborted` : reason)
      }
    }
  } finally {
    clearTimeout(timer)
  }
}

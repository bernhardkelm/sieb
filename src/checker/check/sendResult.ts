import type { WorkerResult } from '#core/workerProtocol.ts'
import { MINUTE_MS } from '#core/timeUnits.ts'
import { errorMessage } from '#core/errorMessage.ts'
import { isRetryableStatus, retryDelayMs } from '#checker/api/retryPolicy.ts'
import { WorkerApiError, type WorkerApi } from '#checker/api/workerApi.ts'
import { wait } from '#checker/wait.ts'

/** Time a running worker keeps sending a result, a restart of sieb fits into it */
export const RESULT_BUDGET_MS = 2 * MINUTE_MS

/**
 * Time after the stop signal in which a worker still sends a result. The claim that may be in
 * flight counts into it, the clean-up follows, both fit a grace period of 60 seconds.
 */
export const RESULT_AFTER_STOP_MS = 45_000

/** What sending a result needs */
export interface SendDeps {
  api: WorkerApi
  log: (line: string) => void
  reportEnd: AbortSignal // fires RESULT_AFTER_STOP_MS after the stop signal
  closed: AbortSignal // fires when sieb answers a heartbeat with 409 or 404
  resultRetryMs?: number
}

/**
 * Returns whether a failed result request is worth repeating, as every request without an answer is.
 * @param {unknown} error - Error of the request
 * @returns {boolean} - Whether to retry
 */
const isRetryable = (error: unknown): boolean =>
  !(error instanceof WorkerApiError) || isRetryableStatus(error.status)

/**
 * Sends the result until sieb answers or the time is up. A refused heartbeat ends the retries like
 * a 409 answer to the result: sieb checks both the same way, and a run it closed never reopens.
 * @param {SendDeps} deps - API, log, end signals and retry delay
 * @param {number} checkId - Check id
 * @param {WorkerResult} result - Result body
 * @returns {Promise<boolean>} - Whether sieb answered, false after giving up
 */
export const sendResult = async (
  deps: SendDeps,
  checkId: number,
  result: WorkerResult,
): Promise<boolean> => {
  const budget = new AbortController()
  const timer = setTimeout(() => budget.abort(), RESULT_BUDGET_MS)
  const end = AbortSignal.any([budget.signal, deps.reportEnd])
  const wake = AbortSignal.any([end, deps.closed])

  /**
   * Logs an attempt that failed.
   * @param {number} attempt - Number of the attempt
   * @param {string} text - What happened
   * @returns {void}
   */
  const logFailure = (attempt: number, text: string): void =>
    deps.log(`[sieb-checker] result of check ${checkId} failed (${attempt}): ${text}`)

  try {
    for (let attempt = 1; !end.aborted; attempt++) {
      try {
        await deps.api.result(checkId, result, end)

        return true
      } catch (error) {
        if (!isRetryable(error)) {
          logFailure(attempt, `${errorMessage(error)}, giving up`)

          return false
        }

        logFailure(attempt, errorMessage(error))
      }

      await wait(retryDelayMs(attempt, deps.resultRetryMs), wake)

      if (deps.closed.aborted) {
        deps.log(`[sieb-checker] check ${checkId} is closed in sieb, its result is not sent again`)

        return true
      }
    }

    deps.log(`[sieb-checker] result of check ${checkId} not sent in time, giving up`)

    return false
  } finally {
    clearTimeout(timer)
  }
}

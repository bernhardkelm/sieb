import type { WorkerClaim, WorkerResult } from '#core/workerProtocol.ts'
import { MAX_WORKER_POLL_SECONDS } from '#core/checkLimits.ts'
import { errorMessage } from '#core/errorMessage.ts'
import { InvalidClaimError } from '#checker/api/parseClaim.ts'
import type { ClaimPause, WorkerApi } from '#checker/api/workerApi.ts'
import type { FinishedRun } from '#checker/check/runCheck.ts'
import { runLogLine } from '#checker/check/runLogLine.ts'

/** Longest wait between claim attempts after repeated failures */
export const BACKOFF_MAX_MS = 5 * 60_000

/**
 * Longest wait between claims during a pause, so the worker stays online and sees an early resume
 */
export const PAUSE_POLL_MS = MAX_WORKER_POLL_SECONDS * 1000

/** First wait after a limited check sieb could not be told about */
const UNREPORTED_LIMIT_MS = 60_000

/** What the poll loop needs */
export interface LoopDeps {
  api: WorkerApi
  pollMs: number
  stopSignal: AbortSignal
  sleep: (ms: number, signal: AbortSignal) => Promise<void>
  check: (claim: WorkerClaim) => Promise<FinishedRun>
  waitForFetcher: () => Promise<void> // until the fetcher is ready or the worker stops
  log: (line: string) => void
}

/**
 * Returns the next backoff delay, doubling from the poll interval up to five minutes.
 * @param {number} current - Current delay, 0 after a success
 * @param {number} pollMs - Poll interval
 * @returns {number} - Next delay in milliseconds
 */
export const nextBackoff = (current: number, pollMs: number): number =>
  Math.min(current > 0 ? current * 2 : pollMs, BACKOFF_MAX_MS)

/**
 * Reports a claim that failed validation as failed, so it does not wait for its timeout.
 * @param {LoopDeps} deps - API and log
 * @param {InvalidClaimError} error - Validation error with the check id and attempt
 * @returns {Promise<void>}
 */
const rejectClaim = async (deps: LoopDeps, error: InvalidClaimError): Promise<void> => {
  if (error.checkId === null || error.attempt === null) {
    return
  }

  const result: WorkerResult = {
    status: 'failed',
    error: error.message,
    durationMs: 0,
    usage: null,
    reply: null,
    attempt: error.attempt,
  }

  await deps.api.result(error.checkId, result).catch(() => undefined)
}

/**
 * Polls sieb for checks and runs them one at a time until the stop signal fires. An empty
 * queue waits one poll interval, a failed claim backs off exponentially. During a pause it keeps
 * polling slowly. A limited check sieb could not be told about backs off as well, sieb then knows
 * no pause and would hand out the next check. After a check its fetcher was lost for, it waits for
 * the fetcher.
 * @param {LoopDeps} deps - API, poll interval, stop signal, sleep, check runner, fetcher wait and log
 * @returns {Promise<void>} - Resolves once stopped
 */
export const runWorkerLoop = async (deps: LoopDeps): Promise<void> => {
  let backoff = 0
  let limitBackoff = 0
  let paused = false

  while (!deps.stopSignal.aborted) {
    let claim: WorkerClaim | ClaimPause | null

    try {
      claim = await deps.api.claim()
      backoff = 0
    } catch (error) {
      if (error instanceof InvalidClaimError && error.checkId !== null && error.attempt !== null) {
        deps.log(`[sieb-checker] ${error.message}, check ${error.checkId} failed`)
        await rejectClaim(deps, error)
        continue
      }

      backoff = nextBackoff(backoff, deps.pollMs)
      deps.log(
        `[sieb-checker] claim failed (${errorMessage(error)}), retrying in ${backoff / 1000} s`,
      )
      await deps.sleep(backoff, deps.stopSignal)
      continue
    }

    if (claim !== null && 'pausedMs' in claim) {
      if (!paused) {
        deps.log(`[sieb-checker] claims paused for a Claude limit, ${claim.pausedMs / 1000} s left`)
      }

      paused = true
      await deps.sleep(Math.min(claim.pausedMs, PAUSE_POLL_MS), deps.stopSignal)
      continue
    }

    paused = false

    if (!claim) {
      await deps.sleep(deps.pollMs, deps.stopSignal)
      continue
    }

    deps.log(
      `[sieb-checker] check ${claim.checkId}: ${JSON.stringify(claim.vulnId)} in ${claim.imageRef}`,
    )
    const run = await deps.check(claim)
    const { result, delivered } = run

    deps.log(runLogLine(claim.checkId, run))

    if (run.handBack?.fetcherLost) {
      await deps.waitForFetcher()
    }

    if (result.status !== 'limited' || delivered) {
      limitBackoff = 0
      continue
    }

    limitBackoff = nextBackoff(limitBackoff, UNREPORTED_LIMIT_MS)
    deps.log(
      `[sieb-checker] the Claude limit was not reported, next claim in ${limitBackoff / 1000} s`,
    )
    await deps.sleep(limitBackoff, deps.stopSignal)
  }
}

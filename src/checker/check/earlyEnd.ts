import type { WorkerResultParts } from '#core/workerProtocol.ts'
import { failureReason, STOPPED_REASON } from '#checker/failureReason.ts'
import { FetcherLost } from '#checker/prepare/FetcherLost.ts'

/** Why a check goes back to sieb */
export interface HandBack {
  reason: string // for the log
  fetcherLost: boolean // the fetcher could not prepare it
}

/** A run that ended before Claude had a result */
export interface EarlyEnd {
  parts: WorkerResultParts
  handBack: HandBack | null // null for a failed check
}

/**
 * Maps a run that ended before Claude had a result: released when the worker stopped or the fetcher
 * was lost and sieb had not cancelled the check, else failed.
 * @param {unknown} error - Error the run ended with
 * @param {AbortSignal} cancelled - Fires when sieb cancels the check
 * @param {AbortSignal} stopped - Stop signal of the worker
 * @returns {EarlyEnd} - Result parts and why the check goes back
 */
export const earlyEnd = (
  error: unknown,
  cancelled: AbortSignal,
  stopped: AbortSignal,
): EarlyEnd => {
  const fetcherLost = error instanceof FetcherLost

  if (cancelled.aborted || !(stopped.aborted || fetcherLost)) {
    return {
      parts: {
        status: 'failed',
        error: failureReason(error, cancelled),
        usage: null,
        reply: null,
      },
      handBack: null,
    }
  }

  return {
    parts: { status: 'released', error: null, usage: null, reply: null },
    handBack: { reason: fetcherLost ? error.message : STOPPED_REASON, fetcherLost },
  }
}

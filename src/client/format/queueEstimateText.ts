import type { LimitCapacity } from '#core/checkUsage/limitSignal.ts'
import type { QueueEta } from '#core/checkUsage/queueEta.ts'
import { approxDuration } from '@/format/approxDuration'
import { formatElapsed } from '@/format/checkText'
import { countOf } from '@/format/count'
import { capacityBasisText, perWindowText } from '@/format/limitSignalText'

export interface QueueEstimateText {
  total: string // the estimate
  basis: string // what it rests on
}

/** What an estimate was made from */
export interface QueueEstimateBasis {
  openChecks: number
  concurrency: number // checks that may run at once
  averageDurationMs: number
  capacity: LimitCapacity | null
}

/**
 * Formats a number of windows to halves.
 * @param {number} windows - Windows
 * @returns {string} - Text such as "less than 1 window" or "about 2.5 windows"
 */
const windowsText = (windows: number): string => {
  const halves = Math.round(windows * 2) / 2

  return windows < 1 ? 'less than 1 window' : `about ${countOf(halves, 'window')}`
}

/**
 * Returns the sentence about the Claude limit.
 * @param {QueueEta} eta - Estimate
 * @param {LimitCapacity | null} capacity - Measured capacity
 * @returns {string} - Sentence, empty while no window was measured
 */
const limitText = (eta: QueueEta, capacity: LimitCapacity | null): string => {
  if (capacity === null) {
    return ''
  }

  const measured = `${perWindowText(capacity.checksPerWindow)} per 5-hour window (${capacityBasisText(capacity)})`

  return eta.windowsLeft === null
    ? ` Claude limit: ${measured}.`
    : ` Claude limit: ${measured}, so ${windowsText(eta.windowsLeft)}.`
}

/**
 * Describes the estimate of the queue and what it rests on.
 * @param {QueueEta} eta - Estimate
 * @param {QueueEstimateBasis} basis - What it was made from
 * @returns {QueueEstimateText} - Estimate and basis
 */
export const queueEstimateText = (eta: QueueEta, basis: QueueEstimateBasis): QueueEstimateText => {
  const parallel = basis.concurrency > 1 ? `, ${basis.concurrency} at once` : ''
  const runtime =
    `Run time of ${countOf(basis.openChecks, 'open check')} at ` +
    `${formatElapsed(basis.averageDurationMs)} on average${parallel}: ${approxDuration(eta.runtimeMs)}.`
  const pause = eta.pauseMs > 0 ? ` Pause: ${approxDuration(eta.pauseMs)}.` : ''

  return {
    total: `Estimated time left: ${approxDuration(eta.totalMs)}`,
    basis: `${runtime}${limitText(eta, basis.capacity)}${pause}`,
  }
}

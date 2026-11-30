import {
  SESSION_WINDOW_MS,
  type LimitCapacity,
  type SessionReset,
} from '#core/checkUsage/limitSignal.ts'
import type { CheckPause } from '#core/usageLimit.ts'

export interface QueueEtaInput {
  now: Date
  openChecks: number // queued and running, a running one counts in full
  averageDurationMs: number | null
  pause: CheckPause | null
  capacity: LimitCapacity | null
  reset: SessionReset | null
}

/** How long the queue takes, in ms from now, a running pause included */
export interface QueueEta {
  totalMs: number // the larger of both estimates
  binding: 'runtime' | 'limit'
  runtimeMs: number // run time of the open checks alone
  pauseMs: number // time until the pause ends, 0 without one
  windowsLeft: number | null // session windows the open checks need, null without a measurement
}

/** What is left of the session window checks start in */
interface FirstWindow {
  checks: number
  remainingMs: number
}

/**
 * Returns what is left of the session window the next check runs in. It is derivable while the
 * newest known reset lies within the window length before that moment, else a full window is
 * assumed.
 * @param {number} from - When the next check can start, epoch ms
 * @param {number} checksPerWindow - Measured capacity
 * @param {SessionReset | null} reset - Newest known reset
 * @returns {FirstWindow} - Checks and time left
 */
const firstWindow = (
  from: number,
  checksPerWindow: number,
  reset: SessionReset | null,
): FirstWindow => {
  const start = reset === null ? null : Date.parse(reset.at)

  return reset === null || start === null || start > from || from - start >= SESSION_WINDOW_MS
    ? { checks: checksPerWindow, remainingMs: SESSION_WINDOW_MS }
    : {
        checks: Math.max(0, checksPerWindow - reset.checksSince),
        remainingMs: start + SESSION_WINDOW_MS - from,
      }
}

/**
 * Returns how long open checks take under the measured capacity: the windows that fill up are
 * waited out, the checks of the last one take their run time.
 * @param {number} openChecks - Open checks
 * @param {number} checksPerWindow - Measured capacity, above 0
 * @param {number} averageDurationMs - Run time of one check
 * @param {FirstWindow} first - What is left of the first window
 * @returns {number} - Milliseconds from the moment checks can start
 */
const limitedMs = (
  openChecks: number,
  checksPerWindow: number,
  averageDurationMs: number,
  first: FirstWindow,
): number => {
  if (openChecks <= first.checks) {
    return openChecks * averageDurationMs
  }

  const rest = openChecks - first.checks
  const waitedOut = Math.ceil(rest / checksPerWindow) - 1

  return (
    first.remainingMs +
    waitedOut * SESSION_WINDOW_MS +
    (rest - waitedOut * checksPerWindow) * averageDurationMs
  )
}

/**
 * Estimates when the queue is done. Both estimates start when the pause ends; the larger one is
 * the estimate.
 * @param {QueueEtaInput} input - Queue, average duration, pause and the limit signal
 * @returns {QueueEta | null} - Estimate, null without open checks or without a known duration
 */
export const estimateQueue = (input: QueueEtaInput): QueueEta | null => {
  const { now, openChecks, averageDurationMs, pause, capacity, reset } = input

  if (openChecks === 0 || averageDurationMs === null) {
    return null
  }

  const from = Math.max(now.getTime(), pause === null ? 0 : Date.parse(pause.until))
  const pauseMs = from - now.getTime()
  const runtimeMs = openChecks * averageDurationMs
  const perWindow = capacity?.checksPerWindow ?? 0

  if (perWindow === 0) {
    return {
      totalMs: pauseMs + runtimeMs,
      binding: 'runtime',
      runtimeMs,
      pauseMs,
      windowsLeft: null,
    }
  }

  const limited = limitedMs(
    openChecks,
    perWindow,
    averageDurationMs,
    firstWindow(from, perWindow, reset),
  )

  return {
    totalMs: pauseMs + Math.max(runtimeMs, limited),
    binding: limited > runtimeMs ? 'limit' : 'runtime',
    runtimeMs,
    pauseMs,
    windowsLeft: openChecks / perWindow,
  }
}

import {
  SESSION_WINDOW_MS,
  type LimitCapacity,
  type SessionReset,
} from '#core/checkUsage/limitSignal.ts'
import { remainingRuns, scheduleEnd, type RunningStart } from '#core/checkUsage/queueSchedule.ts'
import type { CheckPause } from '#core/usageLimit.ts'

export interface QueueEtaInput {
  now: Date
  running: readonly RunningStart[] // each counts with what is left of the average duration
  queued: number
  concurrency: number // checks that may run at once
  averageDurationMs: number | null
  pause: CheckPause | null
  capacity: LimitCapacity | null
  reset: SessionReset | null
}

/** How long the queue takes, in ms from now, a running pause included */
export interface QueueEta {
  totalMs: number // the larger of both estimates
  binding: 'runtime' | 'limit'
  runtimeMs: number // run time of the open checks spread over the slots, after the pause
  pauseMs: number // time until the pause ends, 0 without one or with nothing queued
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
 * waited out, the checks of the last one take their run time spread over the slots, at least one
 * check in full.
 * @param {number} openChecks - Open checks
 * @param {number} checksPerWindow - Measured capacity, above 0
 * @param {number} averageDurationMs - Run time of one check
 * @param {number} slots - Checks that run at once
 * @param {FirstWindow} first - What is left of the first window
 * @returns {number} - Milliseconds from the moment checks can start, 0 when the first window fits them all
 */
const limitedMs = (
  openChecks: number,
  checksPerWindow: number,
  averageDurationMs: number,
  slots: number,
  first: FirstWindow,
): number => {
  if (openChecks <= first.checks) {
    return 0
  }

  const rest = openChecks - first.checks
  const waitedOut = Math.ceil(rest / checksPerWindow) - 1
  const last = rest - waitedOut * checksPerWindow

  return (
    first.remainingMs +
    waitedOut * SESSION_WINDOW_MS +
    Math.max(last / slots, Math.min(last, 1)) * averageDurationMs
  )
}

/**
 * Estimates when the queue is done. The run time schedules the open checks over the slots, a
 * running one with the rest of the average duration, also during a pause. The limit estimate starts
 * when the pause ends; the larger one is the estimate.
 * @param {QueueEtaInput} input - Open checks, slots, average duration, pause and the limit signal
 * @returns {QueueEta | null} - Estimate, null without open checks or without a known duration
 */
export const estimateQueue = (input: QueueEtaInput): QueueEta | null => {
  const { now, running, queued, averageDurationMs, pause, capacity, reset } = input
  const openChecks = running.length + queued

  if (openChecks === 0 || averageDurationMs === null) {
    return null
  }

  const concurrency = Math.max(1, input.concurrency)
  const pauseMs =
    pause === null || queued === 0 ? 0 : Math.max(0, Date.parse(pause.until) - now.getTime())
  const remainingMs = remainingRuns(running, averageDurationMs, now)
  const runtimeMs =
    scheduleEnd({ remainingMs, queued, averageDurationMs, concurrency, pauseMs }) - pauseMs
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
    concurrency,
    firstWindow(now.getTime() + pauseMs, perWindow, reset),
  )

  return {
    totalMs: pauseMs + Math.max(runtimeMs, limited),
    binding: limited > runtimeMs ? 'limit' : 'runtime',
    runtimeMs,
    pauseMs,
    windowsLeft: openChecks / perWindow,
  }
}

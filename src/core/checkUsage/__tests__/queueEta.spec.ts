import { describe, expect, it } from 'vitest'

import { estimateQueue, type QueueEtaInput } from '#core/checkUsage/queueEta.ts'
import { HOUR_MS, MINUTE_MS } from '#core/timeUnits.ts'
import type { CheckPause } from '#core/usageLimit.ts'

const NOW = new Date('2026-06-01T12:00:00.000Z')

/**
 * Returns the ISO time some time from now.
 * @param {number} ms - Milliseconds from now, negative before it
 * @returns {string} - ISO time
 */
const inMs = (ms: number): string => new Date(NOW.getTime() + ms).toISOString()

/**
 * Builds a pause that ends in some time.
 * @param {number} ms - Milliseconds from now
 * @returns {CheckPause} - Pause
 */
const pauseFor = (ms: number): CheckPause => ({
  since: inMs(-HOUR_MS),
  until: inMs(ms),
  estimated: false,
  limit: 'session',
})

/**
 * Builds the input of 10 queued checks of 10 minutes each, one at a time, without measurement and pause.
 * @param {Partial<QueueEtaInput>} overrides - Fields to set
 * @returns {QueueEtaInput} - Input
 */
const input = (overrides: Partial<QueueEtaInput> = {}): QueueEtaInput => ({
  now: NOW,
  running: [],
  queued: 10,
  concurrency: 1,
  averageDurationMs: 10 * MINUTE_MS,
  pause: null,
  capacity: null,
  reset: null,
  ...overrides,
})

const SIX = { checksPerWindow: 6, windows: 3 }

describe('estimateQueue', () => {
  it('is the run time while no window was measured', () => {
    expect(estimateQueue(input())).toEqual({
      totalMs: 100 * MINUTE_MS,
      binding: 'runtime',
      runtimeMs: 100 * MINUTE_MS,
      pauseMs: 0,
      windowsLeft: null,
    })
  })

  it('is nothing without open checks or a known duration', () => {
    expect(estimateQueue(input({ queued: 0 }))).toBeNull()
    expect(estimateQueue(input({ averageDurationMs: null, capacity: SIX }))).toBeNull()
  })

  it('adds the time until a running pause ends, not one that is over', () => {
    expect(estimateQueue(input({ pause: pauseFor(HOUR_MS) }))).toMatchObject({
      totalMs: 160 * MINUTE_MS,
      pauseMs: HOUR_MS,
      runtimeMs: 100 * MINUTE_MS,
    })
    expect(estimateQueue(input({ pause: pauseFor(-1) }))?.pauseMs).toBe(0)
  })

  it('stays at the run time while the checks fit one window', () => {
    expect(estimateQueue(input({ queued: 6, capacity: SIX }))).toMatchObject({
      totalMs: HOUR_MS,
      binding: 'runtime',
      windowsLeft: 1,
    })
  })

  it('waits out the windows that fill up', () => {
    expect(estimateQueue(input({ capacity: SIX }))).toMatchObject({
      totalMs: 5 * HOUR_MS + 40 * MINUTE_MS,
      binding: 'limit',
    })
    expect(estimateQueue(input({ queued: 18, capacity: SIX }))).toMatchObject({
      totalMs: 10 * HOUR_MS + 60 * MINUTE_MS,
      windowsLeft: 3,
    })
  })

  it('accounts for the checks already done in the window', () => {
    const reset = { at: inMs(-2 * HOUR_MS), checksSince: 4 }

    // two checks fit, the window ends in three hours, two full rest windows of six and two
    expect(estimateQueue(input({ capacity: SIX, reset }))).toMatchObject({
      totalMs: 3 * HOUR_MS + 5 * HOUR_MS + 20 * MINUTE_MS,
    })
    expect(
      estimateQueue(input({ capacity: SIX, reset: { ...reset, checksSince: 9 } }))?.totalMs,
    ).toBe(3 * HOUR_MS + 5 * HOUR_MS + 40 * MINUTE_MS)
  })

  it('assumes a full window for a reset that is too old or still ahead without a pause', () => {
    for (const at of [inMs(-5 * HOUR_MS), inMs(HOUR_MS)]) {
      expect(estimateQueue(input({ capacity: SIX, reset: { at, checksSince: 4 } }))?.totalMs).toBe(
        5 * HOUR_MS + 40 * MINUTE_MS,
      )
    }
  })

  it('starts the first window at the reset a pause waits for', () => {
    const eta = estimateQueue(
      input({
        capacity: SIX,
        pause: pauseFor(HOUR_MS + 2 * MINUTE_MS),
        reset: { at: inMs(HOUR_MS), checksSince: 0 },
      }),
    )

    expect(eta?.totalMs).toBe(HOUR_MS + 5 * HOUR_MS + 40 * MINUTE_MS)
  })

  it('is the run time when the checks alone take longer than the windows', () => {
    expect(
      estimateQueue(
        input({ averageDurationMs: 2 * HOUR_MS, capacity: { checksPerWindow: 4, windows: 2 } }),
      ),
    ).toMatchObject({ totalMs: 20 * HOUR_MS, binding: 'runtime' })
  })

  it('knows only the run time when the measured windows let no check through', () => {
    expect(estimateQueue(input({ capacity: { checksPerWindow: 0, windows: 5 } }))).toMatchObject({
      binding: 'runtime',
      windowsLeft: null,
    })
  })
})

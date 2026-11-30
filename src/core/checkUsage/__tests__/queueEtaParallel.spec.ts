import { describe, expect, it } from 'vitest'

import { estimateQueue, type QueueEtaInput } from '#core/checkUsage/queueEta.ts'
import { HOUR_MS, MINUTE_MS } from '#core/timeUnits.ts'

const NOW = new Date('2026-06-01T12:00:00.000Z')

/**
 * Builds a running check that started some minutes ago.
 * @param {number} minutes - Minutes since the start, negative for a start ahead of the clock
 * @returns {{ startedAt: string }} - Running check
 */
const since = (minutes: number): { startedAt: string } => ({
  startedAt: new Date(NOW.getTime() - minutes * MINUTE_MS).toISOString(),
})

/**
 * Estimates an empty queue with two slots and 10 minutes per check, changed by overrides.
 * @param {Partial<QueueEtaInput>} overrides - Fields to set
 * @returns {ReturnType<typeof estimateQueue>} - Estimate
 */
const estimate = (overrides: Partial<QueueEtaInput>) =>
  estimateQueue({
    now: NOW,
    running: [],
    queued: 0,
    concurrency: 2,
    averageDurationMs: 10 * MINUTE_MS,
    pause: null,
    capacity: null,
    reset: null,
    ...overrides,
  })

/**
 * Builds a pause that ends in some minutes.
 * @param {number} minutes - Minutes from now
 * @returns {QueueEtaInput['pause']} - Pause
 */
const pauseFor = (minutes: number): QueueEtaInput['pause'] => ({
  since: NOW.toISOString(),
  until: new Date(NOW.getTime() + minutes * MINUTE_MS).toISOString(),
  estimated: false,
  limit: 'session',
})

describe('estimateQueue with running checks', () => {
  it.each([
    ['its rest', since(4), 6],
    ['nothing once it is overdue', since(25), 0],
    ['in full without a start', { startedAt: null }, 10],
    ['in full with a start ahead of the clock', since(-3), 10],
  ])('counts one with %s', (_name, check, minutes) => {
    expect(estimate({ running: [check] })?.totalMs).toBe(minutes * MINUTE_MS)
  })

  it('puts the queue behind the only slot', () => {
    expect(estimate({ running: [since(4)], queued: 3, concurrency: 1 })).toMatchObject({
      totalMs: 36 * MINUTE_MS,
      runtimeMs: 36 * MINUTE_MS,
    })
  })

  it('spreads the queue over the slots, the one that is free first takes the next', () => {
    expect(estimate({ queued: 5 })?.totalMs).toBe(30 * MINUTE_MS)
    expect(estimate({ running: [since(4)], queued: 1 })?.totalMs).toBe(10 * MINUTE_MS)
    expect(estimate({ running: [since(4), since(8)], queued: 2 })?.totalMs).toBe(16 * MINUTE_MS)
    expect(estimate({ running: [since(4), since(8)], queued: 3 })?.totalMs).toBe(22 * MINUTE_MS)
  })

  it('starts queued checks only once fewer run than a lowered value allows', () => {
    const running = [since(1), since(4), since(8)]

    expect(estimate({ running, concurrency: 1 })?.totalMs).toBe(9 * MINUTE_MS)
    expect(estimate({ running, queued: 1, concurrency: 1 })?.totalMs).toBe(19 * MINUTE_MS)
    expect(estimate({ running, queued: 1, concurrency: 2 })?.totalMs).toBe(16 * MINUTE_MS)
  })
})

describe('estimateQueue with a pause', () => {
  it('lets running checks go on, queued ones start on the free slots after it', () => {
    expect(
      estimate({ running: [since(4), since(8)], queued: 2, pause: pauseFor(30) }),
    ).toMatchObject({ totalMs: 40 * MINUTE_MS, pauseMs: 30 * MINUTE_MS, runtimeMs: 10 * MINUTE_MS })
    // one slot is still taken when the pause ends
    expect(estimate({ running: [since(4)], queued: 3, pause: pauseFor(2) })?.totalMs).toBe(
      22 * MINUTE_MS,
    )
  })

  it('does not matter with nothing queued', () => {
    expect(estimate({ running: [since(4)], pause: pauseFor(60) })).toMatchObject({
      totalMs: 6 * MINUTE_MS,
      pauseMs: 0,
    })
  })
})

describe('estimateQueue with a measured capacity', () => {
  const SIX = { checksPerWindow: 6, windows: 3 }

  it('is bound by the run time while the checks fit one window', () => {
    expect(estimate({ running: [since(9)], queued: 5, capacity: SIX })).toMatchObject({
      totalMs: 30 * MINUTE_MS,
      binding: 'runtime',
      windowsLeft: 1,
    })
    expect(estimate({ running: [since(9)], concurrency: 1, capacity: SIX })?.binding).toBe(
      'runtime',
    )
  })

  it('waits out the same windows, the checks of the last one share the slots', () => {
    expect(estimate({ queued: 10, capacity: SIX })).toMatchObject({
      totalMs: 5 * HOUR_MS + 20 * MINUTE_MS,
      binding: 'limit',
    })
    expect(estimate({ queued: 18, capacity: SIX, concurrency: 3 })?.totalMs).toBe(
      10 * HOUR_MS + 20 * MINUTE_MS,
    )
  })

  it('takes the whole run time of the last check however many slots are free', () => {
    expect(estimate({ queued: 7, capacity: SIX, concurrency: 8 })?.totalMs).toBe(
      5 * HOUR_MS + 10 * MINUTE_MS,
    )
  })

  it('counts running checks against the window', () => {
    expect(estimate({ running: [since(4)], queued: 6, capacity: SIX })).toMatchObject({
      binding: 'limit',
      windowsLeft: 7 / 6,
    })
  })
})

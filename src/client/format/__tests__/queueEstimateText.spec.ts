import { describe, expect, it } from 'vitest'

import type { QueueEta } from '#core/checkUsage/queueEta.ts'
import { DAY_MS, HOUR_MS, MINUTE_MS } from '#core/timeUnits.ts'
import { approxDuration } from '@/format/approxDuration'
import { queueEstimateText } from '@/format/queueEstimateText'

const ETA: QueueEta = {
  totalMs: 100 * MINUTE_MS,
  binding: 'runtime',
  runtimeMs: 100 * MINUTE_MS,
  pauseMs: 0,
  windowsLeft: null,
}
const BASIS = {
  openChecks: 10,
  concurrency: 1,
  averageDurationMs: 10 * MINUTE_MS,
  capacity: null,
}

describe('approxDuration', () => {
  it.each([
    [MINUTE_MS, 'a few minutes'],
    [13 * MINUTE_MS, 'about 15 min'],
    [58 * MINUTE_MS, 'about 1 h'],
    [100 * MINUTE_MS, 'about 1.5 h'],
    [9.9 * HOUR_MS, 'about 10 h'],
    [14.4 * HOUR_MS, 'about 14 h'],
    [2.6 * DAY_MS, 'about 3 days'],
  ])('rounds %d ms to %s', (ms, text) => {
    expect(approxDuration(ms)).toBe(text)
  })
})

describe('queueEstimateText', () => {
  it('names only the run time without a measured window', () => {
    expect(queueEstimateText(ETA, BASIS)).toEqual({
      total: 'Estimated time left: about 1.5 h',
      basis: 'Run time of 10 open checks at 10m 00s on average: about 1.5 h.',
    })
  })

  it('names the parallelism above one', () => {
    expect(queueEstimateText(ETA, { ...BASIS, concurrency: 3 }).basis).toBe(
      'Run time of 10 open checks at 10m 00s on average, 3 at once: about 1.5 h.',
    )
  })

  it('names the limit, the windows and the pause', () => {
    const text = queueEstimateText(
      { ...ETA, totalMs: 12 * HOUR_MS, binding: 'limit', pauseMs: HOUR_MS, windowsLeft: 1.7 },
      { ...BASIS, capacity: { checksPerWindow: 5.5, windows: 4 } },
    )

    expect(text.total).toBe('Estimated time left: about 12 h')
    expect(text.basis).toContain(
      'Claude limit: about 6 checks per 5-hour window (median of the last 4 measured windows), so about 1.5 windows.',
    )
    expect(text.basis).toContain('Pause: about 1 h.')
  })

  it('says when the checks fit one window and when no window let one through', () => {
    expect(
      queueEstimateText(
        { ...ETA, windowsLeft: 0.4 },
        { ...BASIS, capacity: { checksPerWindow: 25, windows: 1 } },
      ).basis,
    ).toContain('(1 measured window), so less than 1 window.')
    expect(
      queueEstimateText(ETA, { ...BASIS, capacity: { checksPerWindow: 0, windows: 2 } }).basis,
    ).toContain('about 0 checks per 5-hour window (median of the last 2 measured windows).')
  })
})

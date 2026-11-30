import { describe, expect, it } from 'vitest'

import {
  SESSION_WINDOW_MS,
  type LimitHitView,
  type LimitSignal,
} from '#core/checkUsage/limitSignal.ts'
import { limitSignalOf } from '#core/checkUsage/limitSignalOf.ts'
import { measuredWindows, median, type SessionHit } from '#core/checkUsage/sessionWindows.ts'
import type { UsageRun } from '#core/checkUsage/usageRun.ts'
import { DAY_MS, HOUR_MS } from '#core/timeUnits.ts'
import { buildHit, buildRun, buildStoppedRun } from '#core/checkUsage/__tests__/usageRunBuilders.ts'

const NOW = new Date('2026-06-01T18:00:00.000Z')

/**
 * Returns the epoch time of a time of the test day.
 * @param {string} time - HH:MM in UTC
 * @returns {number} - Epoch milliseconds
 */
const at = (time: string): number => Date.parse(`2026-06-01T${time}:00.000Z`)

/**
 * Returns the ISO time of a time of the test day.
 * @param {string} time - HH:MM in UTC
 * @returns {string} - ISO time
 */
const iso = (time: string): string => new Date(at(time)).toISOString()

/**
 * Builds a session hit.
 * @param {string} time - HH:MM of the hit
 * @param {string | null} reset - HH:MM of the reset, null without one
 * @returns {SessionHit} - Hit
 */
const hit = (time: string, reset: string | null): SessionHit => ({
  at: at(time),
  resetsAt: reset === null ? null : at(reset),
})

/**
 * Derives the signal of hits and runs.
 * @param {LimitHitView[]} hits - Hits
 * @param {UsageRun[]} runs - Runs
 * @returns {LimitSignal} - Signal
 */
const signal = (hits: LimitHitView[], runs: UsageRun[] = []): LimitSignal =>
  limitSignalOf(hits, runs, { since: new Date(NOW.getTime() - 30 * DAY_MS), now: NOW })

/**
 * Measures windows the plain way, with every earlier reset looked at for every hit.
 * @param {readonly SessionHit[]} hits - Hits
 * @returns {ReturnType<typeof measuredWindows>} - Windows
 */
const slowWindows = (hits: readonly SessionHit[]): ReturnType<typeof measuredWindows> => {
  const windows: ReturnType<typeof measuredWindows> = []

  hits.forEach((current, index) => {
    const starts = hits
      .slice(0, index)
      .flatMap(({ resetsAt }) => (resetsAt === null ? [] : [resetsAt]))
      .filter((reset) => reset <= current.at && reset >= current.at - SESSION_WINDOW_MS)
      .concat(current.resetsAt === null ? [] : [current.resetsAt - SESSION_WINDOW_MS])
      .filter((start) => start <= current.at)
    const start = Math.max(...starts)
    const last = windows.at(-1)

    if (starts.length > 0 && last !== undefined && start < last.end) {
      last.end = current.at
    } else if (starts.length > 0) {
      windows.push({ start, end: current.at })
    }
  })

  return windows
}

/**
 * Builds hits with resets scattered over the next hours.
 * @param {number} count - Hits
 * @param {number} seed - Seed of the scatter
 * @returns {SessionHit[]} - Hits, oldest first
 */
const scatteredHits = (count: number, seed: number): SessionHit[] => {
  let state = seed
  const next = (max: number): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 2 ** 32) * max)
  }
  let time = at('00:00')

  return Array.from({ length: count }, () => {
    time += next(9 * HOUR_MS)
    return { at: time, resetsAt: next(4) === 0 ? null : time + 1 + next(9 * HOUR_MS) }
  })
}

describe('measuredWindows', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('finds what looking at every reset finds (%i)', (seed) => {
    const hits = scatteredHits(200, seed)

    expect(measuredWindows(hits)).toEqual(slowWindows(hits))
    expect(measuredWindows(hits).length).toBeGreaterThan(10)
  })

  it('takes one pass over more hits than a worker can report', () => {
    const hits = scatteredHits(300_000, 9)

    expect(measuredWindows(hits).length).toBeGreaterThan(1000)
  })

  it('starts at the previous reset when it lies within the window', () => {
    expect(measuredWindows([hit('02:00', '04:00'), hit('06:00', null)])).toEqual([
      { start: at('04:00') - 5 * 3600_000, end: at('02:00') },
      { start: at('04:00'), end: at('06:00') },
    ])
  })

  it('starts five hours before the own reset without a previous one', () => {
    expect(measuredWindows([hit('09:00', '11:30')])).toEqual([
      { start: at('06:30'), end: at('09:00') },
    ])
  })

  it('does not reach back over an idle time to an old reset', () => {
    expect(measuredWindows([hit('01:00', '02:00'), hit('12:00', '14:00')]).at(-1)).toEqual({
      start: at('09:00'),
      end: at('12:00'),
    })
  })

  it('measures nothing without any reset time', () => {
    expect(measuredWindows([hit('09:00', null), hit('10:00', null)])).toEqual([])
    expect(measuredWindows([hit('01:00', '02:00'), hit('12:00', null)])).toHaveLength(1)
  })

  it('takes the previous reset at the hit itself and exactly one window before it', () => {
    expect(measuredWindows([hit('01:00', '04:00'), hit('09:00', null)]).at(-1)?.start).toBe(
      at('04:00'),
    )
    expect(measuredWindows([hit('01:00', '03:59'), hit('09:00', null)])).toHaveLength(1)
  })

  it('counts a limit hit again after an early resume as the same window', () => {
    expect(
      measuredWindows([hit('12:00', '15:00'), hit('12:40', '15:00'), hit('13:00', null)]),
    ).toEqual([{ start: at('10:00'), end: at('12:40') }])
  })
})

describe('median', () => {
  it('is the middle value or the mean of the two middle ones', () => {
    expect(median([9, 1, 5])).toBe(5)
    expect(median([1, 2, 10, 4])).toBe(3)
  })
})

describe('limitSignalOf', () => {
  it('counts the done and failed checks of a window, the end of the hit included', () => {
    const runs = [
      buildRun({ endedAt: at('10:00') }),
      buildRun({ endedAt: at('10:01') }),
      buildRun({ endedAt: at('11:00'), kind: 'failed', outcome: 'failed' }),
      buildRun({ endedAt: at('11:10'), kind: 'failed', outcome: 'failed', started: false }),
      buildRun({ endedAt: at('11:20'), kind: 'cancelled', outcome: 'cancelled' }),
      buildStoppedRun({ endedAt: at('12:00') }),
      buildRun({ endedAt: at('12:00') }),
      buildRun({ endedAt: at('12:01') }),
    ]

    expect(
      signal([buildHit({ hitAt: iso('12:00'), resetsAt: iso('15:00') })], runs).capacity,
    ).toEqual({ checksPerWindow: 3, windows: 1 })
  })

  it.each(['weekly', 'opus', 'usage', 'rate_limit', 'overloaded'] as const)(
    'measures nothing from a %s hit',
    (limit) => {
      const { capacity, reset } = signal([
        buildHit({ limit, hitAt: iso('12:00'), resetsAt: iso('15:00') }),
      ])

      expect([capacity, reset]).toEqual([null, null])
    },
  )

  it('takes the median of the last five windows, a window without a check included', () => {
    const counts = [50, 0, 4, 6, 8, 100]
    const hits: LimitHitView[] = []
    const runs: UsageRun[] = []

    counts.forEach((count, day) => {
      const end = NOW.getTime() - (counts.length - day) * DAY_MS

      hits.push(
        buildHit({
          hitAt: new Date(end).toISOString(),
          resetsAt: new Date(end + 3600_000).toISOString(),
        }),
      )
      runs.push(...Array.from({ length: count }, () => buildRun({ endedAt: end - 60_000 })))
    })

    expect(signal(hits, runs).capacity).toEqual({ checksPerWindow: 6, windows: 5 })
  })

  it('names the newest session reset with the checks since', () => {
    const hits = [
      buildHit({ hitAt: iso('12:00'), resetsAt: iso('15:00') }),
      buildHit({ limit: 'weekly', hitAt: iso('16:00'), resetsAt: null }),
    ]
    const runs = [
      buildRun({ endedAt: at('15:00') }),
      buildRun({ endedAt: at('15:30') }),
      buildStoppedRun({ endedAt: at('16:00') }),
    ]

    expect(signal(hits, runs).reset).toEqual({ at: iso('15:00'), checksSince: 1 })
    expect(signal([...hits, buildHit({ hitAt: iso('17:00') })], runs).reset).toBeNull()
  })

  it('counts the kinds of the last seven days', () => {
    const old = new Date(NOW.getTime() - 7 * DAY_MS - 1).toISOString()

    expect(
      signal([
        buildHit({ hitAt: old }),
        buildHit({ hitAt: iso('01:00') }),
        buildHit({ limit: 'weekly', hitAt: iso('02:00') }),
        buildHit({ hitAt: iso('03:00') }),
      ]).counts,
    ).toEqual([
      { limit: 'session', hits: 2 },
      { limit: 'weekly', hits: 1 },
    ])
  })

  it('shows the pause in force before a newer hit, else the newest one', () => {
    const weekly = buildHit({
      limit: 'weekly',
      hitAt: iso('10:00'),
      pausedUntil: '2026-06-03T10:00:00.000Z',
    })
    const session = buildHit({ hitAt: iso('11:00'), pausedUntil: iso('19:00') })

    expect(signal([weekly, session]).last).toEqual(weekly)
    expect(signal([{ ...weekly, resumedAt: iso('10:30'), resumedBy: 'bob' }]).last).toMatchObject({
      resumedBy: 'bob',
    })
    expect(
      signal([
        { ...weekly, resumedAt: iso('10:30'), resumedBy: 'bob' },
        buildHit({ hitAt: iso('11:00'), pausedUntil: iso('12:00') }),
      ]).last,
    ).toMatchObject({ hitAt: iso('11:00') })
    expect(signal([]).last).toBeNull()
  })
})

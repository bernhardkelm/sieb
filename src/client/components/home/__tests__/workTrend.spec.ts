import { describe, expect, it } from 'vitest'

import { emptyOverviewStats, type RecordedStats } from '#core/overviewStats.ts'
import { workArea } from '@/components/home/workArea'
import { trendDelta, trendPoints } from '@/components/home/workTrend'

const NOW = new Date('2026-12-01T12:00:00.000Z')
const CURRENT = { patch: 5, upstream: 2, undecided: 1 }
const OLD: Partial<RecordedStats> = { toPatch: null, waitingUpstream: null, undecided: null }

/**
 * Builds a snapshot.
 * @param {string} at - Time
 * @param {Partial<RecordedStats>} stats - Counts
 * @returns {{ at: string; stats: RecordedStats }} - Snapshot
 */
const point = (
  at: string,
  stats: Partial<RecordedStats>,
): { at: string; stats: RecordedStats } => ({ at, stats: { ...emptyOverviewStats(), ...stats } })

describe('trendPoints', () => {
  it('keeps the total of older snapshots without inventing a split', () => {
    const points = trendPoints(
      [
        point('2026-11-01T12:00:00.000Z', { ...OLD, open: 9, notAffected: null, accepted: null }),
        point('2026-11-10T12:00:00.000Z', { ...OLD, open: 30, notAffected: 8, accepted: 2 }),
        point('2026-11-30T12:00:00.000Z', {
          open: 12,
          toPatch: 6,
          waitingUpstream: 3,
          undecided: 2,
        }),
      ],
      CURRENT,
      NOW,
    )

    expect(points).toEqual([
      { at: '2026-11-10T12:00:00.000Z', total: 20, split: null },
      {
        at: '2026-11-30T12:00:00.000Z',
        total: 11,
        split: { patch: 6, upstream: 3, undecided: 2 },
      },
      { at: NOW.toISOString(), total: 8, split: CURRENT },
    ])

    const area = workArea(points)

    expect(area.totalLine.startsWith('M0.00')).toBe(true)
    expect(area.bands.every(({ fill }) => !fill.startsWith('M0.00'))).toBe(true)
  })
})

describe('trendDelta', () => {
  const recent = { patch: 3, upstream: 0, undecided: 0 }

  it('compares with 30 days ago, or since the first day of a shorter history', () => {
    const month = trendPoints(
      [point('2026-11-01T13:00:00.000Z', { open: 20, toPatch: 10, undecided: 10 })],
      recent,
      NOW,
    )
    const short = trendPoints(
      [point('2026-11-20T12:00:00.000Z', { open: 1, toPatch: 1 })],
      recent,
      NOW,
    )

    expect(trendDelta(month)).toEqual({ value: -17, text: '17 fewer than 30 days ago' })
    expect(trendDelta(short)?.text).toMatch(/^2 more since /)
  })

  it('is left out with less than a day of history', () => {
    const fresh = trendPoints([point('2026-12-01T10:00:00.000Z', { toPatch: 1 })], recent, NOW)

    expect(trendDelta(fresh)).toBeNull()
    expect(trendDelta([])).toBeNull()
  })
})

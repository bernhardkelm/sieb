import type { RecordedStats, StatsPoint } from '#core/overviewStats.ts'
import type { WorkKind } from '#core/openWork.ts'
import { DAY_MS } from '#core/timeUnits.ts'
import { kindTotal } from '@/components/home/workFinding'
import { formatDate } from '@/format/relativeTime'
import { formatCount } from '@/format/count'

/** Open work at a time, the split is null in snapshots taken before sieb counted it */
export interface TrendPoint {
  at: string
  total: number
  split: Record<WorkKind, number> | null
}

const TREND_DAYS = 30

/**
 * Reads the open work of a snapshot.
 * @param {RecordedStats} stats - Recorded counts
 * @returns {Omit<TrendPoint, 'at'> | null} - Work, null when the snapshot lacks the verdict counts
 */
const workOf = (stats: RecordedStats): Omit<TrendPoint, 'at'> | null => {
  const { open, notAffected, accepted, toPatch, waitingUpstream, undecided } = stats

  if (toPatch !== null && waitingUpstream !== null && undecided !== null) {
    const split = { patch: toPatch, upstream: waitingUpstream, undecided }

    return { total: kindTotal(split), split }
  }

  return notAffected === null || accepted === null
    ? null
    : { total: open - notAffected - accepted, split: null }
}

/**
 * Builds the trend, ending on the live counts of the cards.
 * @param {readonly StatsPoint[]} series - Snapshots, oldest first
 * @param {Record<WorkKind, number>} current - Live counts
 * @param {Date} now - Current time
 * @returns {TrendPoint[]} - Points, oldest first
 */
export const trendPoints = (
  series: readonly StatsPoint[],
  current: Record<WorkKind, number>,
  now: Date,
): TrendPoint[] => [
  ...series.flatMap(({ at, stats }) => {
    const work = workOf(stats)

    return work === null ? [] : [{ at, ...work }]
  }),
  { at: now.toISOString(), total: kindTotal(current), split: current },
]

export interface TrendDelta {
  value: number // change of the total
  text: string
}

/**
 * Describes how the total changed over the trend.
 * @param {readonly TrendPoint[]} points - Points, oldest first
 * @returns {TrendDelta | null} - Change, null with less than a day of history
 */
export const trendDelta = (points: readonly TrendPoint[]): TrendDelta | null => {
  const first = points[0]
  const last = points.at(-1)

  if (!first || !last) {
    return null
  }

  const days = (Date.parse(last.at) - Date.parse(first.at)) / DAY_MS

  if (days < 1) {
    return null
  }

  const value = last.total - first.total
  const period = days >= TREND_DAYS - 1 ? '30 days ago' : formatDate(first.at)

  if (value === 0) {
    return { value, text: `same as ${days >= TREND_DAYS - 1 ? '' : 'on '}${period}` }
  }

  const amount = `${formatCount(Math.abs(value))} ${value < 0 ? 'fewer' : 'more'}`

  return {
    value,
    text: days >= TREND_DAYS - 1 ? `${amount} than ${period}` : `${amount} since ${period}`,
  }
}

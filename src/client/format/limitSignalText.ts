import type { LimitCapacity, LimitHitView, LimitSignal } from '#core/checkUsage/limitSignal.ts'
import { LIMIT_NAMES } from '#core/usageLimit.ts'
import { resumeText } from '@/format/checkPauseText'
import { clockText } from '@/format/clockText'
import { countOf } from '@/format/count'

/**
 * Formats how often something happened.
 * @param {number} count - Count
 * @returns {string} - "once" or a text such as "3 times"
 */
const timesText = (count: number): string => (count === 1 ? 'once' : countOf(count, 'time'))

/**
 * Formats a number of checks to whole ones.
 * @param {number} checks - Checks, a median can end in a half
 * @returns {string} - Text such as "1 check" or "about 12 checks"
 */
export const perWindowText = (checks: number): string =>
  `about ${countOf(Math.round(checks), 'check')}`

/**
 * Describes when a limit was reached and when the checks went or go on.
 * @param {LimitHitView} hit - Hit
 * @param {Date} now - Current time
 * @returns {string} - Text such as "5-hour limit reached 14:05, resumes 17:02"
 */
export const limitHitText = (hit: LimitHitView, now: Date): string => {
  const name = LIMIT_NAMES[hit.limit]
  const reached = `${name[0]?.toUpperCase()}${name.slice(1)} reached ${clockText(hit.hitAt, now)}`

  if (hit.resumedAt !== null) {
    return `${reached}, resumed early ${clockText(hit.resumedAt, now)} by ${hit.resumedBy ?? 'a user'}`
  }

  return Date.parse(hit.pausedUntil) > now.getTime()
    ? `${reached}, ${resumeText({ until: hit.pausedUntil, estimated: hit.resetsAt === null }, now)}`
    : `${reached}, resumed ${clockText(hit.pausedUntil, now)}`
}

/**
 * Describes how often each limit was reached.
 * @param {LimitSignal['counts']} counts - Hits per limit
 * @returns {string} - Text such as "5-hour limit 3 times, weekly limit once", "none" without a hit
 */
export const limitCountsText = (counts: LimitSignal['counts']): string =>
  counts.map(({ limit, hits }) => `${LIMIT_NAMES[limit]} ${timesText(hits)}`).join(', ') || 'none'

/**
 * Describes what the measured capacity rests on.
 * @param {LimitCapacity} capacity - Capacity
 * @returns {string} - Text such as "median of the last 4 measured windows"
 */
export const capacityBasisText = ({ windows }: LimitCapacity): string =>
  windows === 1 ? '1 measured window' : `median of the last ${windows} measured windows`

/**
 * Describes the measured capacity.
 * @param {LimitCapacity | null} capacity - Capacity, null while nothing was measured
 * @returns {string} - Text such as "about 12 checks, median of the last 4 measured windows"
 */
export const capacityText = (capacity: LimitCapacity | null): string =>
  capacity === null
    ? 'not measured yet'
    : `${perWindowText(capacity.checksPerWindow)}, ${capacityBasisText(capacity)}`

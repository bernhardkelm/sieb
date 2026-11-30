import { describe, expect, it } from 'vitest'

import type { LimitHitView } from '#core/checkUsage/limitSignal.ts'
import { capacityText, limitCountsText, limitHitText } from '@/format/limitSignalText'

const NOW = new Date(2026, 5, 1, 16, 0)

/**
 * Returns the ISO time of a local time of the test day.
 * @param {number} hour - Hour
 * @returns {string} - ISO time
 */
const at = (hour: number): string => new Date(2026, 5, 1, hour, 5).toISOString()

const HIT: LimitHitView = {
  limit: 'session',
  hitAt: at(14),
  resetsAt: at(17),
  pausedUntil: at(17),
  resumedAt: null,
  resumedBy: null,
}

describe('limitHitText', () => {
  it('says when the checks go on', () => {
    expect(limitHitText(HIT, NOW)).toMatch(/^5-hour limit reached .*05.*, resumes .*05/u)
    expect(limitHitText({ ...HIT, limit: 'weekly', resetsAt: null }, NOW)).toMatch(
      /^Weekly limit reached .*, resumes about .* \(estimated\)$/u,
    )
  })

  it('says that they went on, and who ended the pause early', () => {
    expect(limitHitText({ ...HIT, pausedUntil: at(15) }, NOW)).toMatch(/, resumed [^e]/u)
    expect(limitHitText({ ...HIT, resumedAt: at(15), resumedBy: 'bob' }, NOW)).toMatch(
      /, resumed early .* by bob$/u,
    )
  })
})

describe('limit counts and capacity', () => {
  it('name each limit and what the measurement rests on', () => {
    expect(
      limitCountsText([
        { limit: 'session', hits: 3 },
        { limit: 'rate_limit', hits: 1 },
      ]),
    ).toBe('5-hour limit 3 times, API rate limit once')
    expect(limitCountsText([])).toBe('none')
    expect(capacityText(null)).toBe('not measured yet')
    expect(capacityText({ checksPerWindow: 1, windows: 1 })).toBe(
      'about 1 check, 1 measured window',
    )
  })
})

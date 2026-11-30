import { describe, expect, it } from 'vitest'

import type { CheckPause } from '#core/usageLimit.ts'
import { limitReturnsText, pauseDetail, pauseText, resumeText } from '@/format/checkPauseText'

const NOW = new Date(2026, 5, 1, 12, 0)

/**
 * Builds a pause that ends at a local time.
 * @param {Date} until - End
 * @param {Partial<CheckPause>} overrides - Fields to set
 * @returns {CheckPause} - Pause
 */
const pause = (until: Date, overrides: Partial<CheckPause> = {}): CheckPause => ({
  since: NOW.toISOString(),
  until: until.toISOString(),
  estimated: false,
  limit: 'session',
  ...overrides,
})

const TIME = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' })
const LATER = new Date(2026, 5, 1, 15, 4)
const THURSDAY = new Date(2026, 5, 4, 9, 30)

describe('pause texts', () => {
  it('names the time, and the day when it is not today', () => {
    expect(pauseText(pause(LATER), NOW)).toBe(
      `Paused: Claude usage limit, resumes ${TIME.format(LATER)}`,
    )
    expect(resumeText(pause(THURSDAY), NOW)).toContain('Thu')
    expect(resumeText(pause(THURSDAY), NOW)).toContain('4')
  })

  it('says when the time is an estimate and which limit it is', () => {
    const estimated = pause(LATER, { estimated: true, limit: 'overloaded' })

    expect(pauseText(estimated, NOW)).toBe(
      `Paused: Claude API overloaded, resumes about ${TIME.format(LATER)} (estimated)`,
    )
    expect(pauseDetail(estimated)).toContain('no reset time')
    expect(pauseDetail(pause(LATER, { limit: 'weekly' }))).toContain('weekly limit')
  })

  it('counts the returns', () => {
    expect(limitReturnsText(0)).toBeNull()
    expect(limitReturnsText(1)).toBe('returned to the queue, usage limit, once')
    expect(limitReturnsText(3)).toBe('returned to the queue, usage limit, 3 times')
  })
})

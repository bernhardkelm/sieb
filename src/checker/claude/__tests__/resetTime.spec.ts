// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { UsageLimit } from '#core/usageLimit.ts'
import { parseResetTime } from '#checker/claude/resetTime.ts'

const NOW = new Date('2026-06-03T12:20:00.000Z') // a Wednesday
const EPOCH = Date.parse('2026-06-03T15:00:00.000Z') / 1000

const CASES: [text: string, limit: UsageLimit, expected: string | null][] = [
  ["You've hit your 5-hour limit · resets 3pm (UTC)", 'session', '2026-06-03T15:00:00.000Z'],
  ["You've hit your session limit · resets 3:45pm", 'session', '2026-06-03T15:45:00.000Z'],
  ['· resets 5pm (Europe/Berlin) · progress saved', 'session', '2026-06-03T15:00:00.000Z'],
  ['· resets 11:30pm (Asia/Tokyo)', 'session', '2026-06-03T14:30:00.000Z'],
  ['resets 12:30am (UTC)', 'weekly', '2026-06-04T00:30:00.000Z'],
  ['resets 15:45 (UTC)', 'session', '2026-06-03T15:45:00.000Z'],
  ['resets at 3 p.m. (UTC)', 'session', '2026-06-03T15:00:00.000Z'],
  ["You've hit your weekly limit · resets Jun 8, 9am (UTC)", 'weekly', '2026-06-08T09:00:00.000Z'],
  ['resets Jun 8 at 9:15 AM (Europe/Berlin)', 'weekly', '2026-06-08T07:15:00.000Z'],
  ['resets June 8', 'weekly', '2026-06-08T00:00:00.000Z'],
  ['resets Jun 9, 2026, 1am (UTC)', 'weekly', '2026-06-09T01:00:00.000Z'],
  ['resets Mon 12:00am', 'weekly', '2026-06-08T00:00:00.000Z'],
  ['resets Wednesday 11am (UTC)', 'weekly', '2026-06-10T11:00:00.000Z'],
  ['resets 2026-06-08 00:00 UTC', 'weekly', '2026-06-08T00:00:00.000Z'],
  ['resets 2026-06-03T17:00:00+02:00', 'session', '2026-06-03T15:00:00.000Z'],
  [`Claude AI usage limit reached|${EPOCH}`, 'usage', '2026-06-03T15:00:00.000Z'],
  [`resets at ${EPOCH}000`, 'session', '2026-06-03T15:00:00.000Z'],
  [
    "You've hit your monthly spend limit · resets Jul 1 · your session limit resets 3pm (UTC)",
    'usage',
    '2026-06-03T15:00:00.000Z',
  ],
  [
    "You've hit your weekly limit · resets Jun 8, 9am (UTC). /model to switch models.",
    'fable',
    '2026-06-08T09:00:00.000Z',
  ],
  ["You've hit your session limit", 'session', null],
  ['resets soon', 'session', null],
  ['resets 3', 'session', null],
  ['resets 25:99', 'session', null],
  ['resets 13pm (UTC)', 'session', null],
  ['resets 3pm (Mars/Olympus)', 'session', null],
  ['resets 2026-06-03T12:00:00Z', 'session', null],
  ['resets 2026-06-20T12:00:00Z', 'weekly', null],
  ['resets Jul 20, 3pm (UTC)', 'weekly', null],
  ['resets 12:15pm (UTC)', 'session', null],
  ['resets 11am (UTC)', 'session', null],
  ['resets 11am (UTC)', 'weekly', '2026-06-04T11:00:00.000Z'],
]

describe('parseResetTime', () => {
  it.each(CASES)('reads %j as a %s limit', (text, limit, expected) => {
    expect(parseResetTime(text, limit, NOW)).toBe(expected)
  })

  it('follows the clock change of the named zone and the turn of the year', () => {
    const beforeChange = new Date('2026-10-24T20:00:00.000Z')
    const newYear = new Date('2026-12-30T20:00:00.000Z')

    expect(parseResetTime('resets Oct 25, 9am (Europe/Berlin)', 'weekly', beforeChange)).toBe(
      '2026-10-25T08:00:00.000Z',
    )
    expect(parseResetTime('resets Jan 2, 9am (UTC)', 'weekly', newYear)).toBe(
      '2027-01-02T09:00:00.000Z',
    )
  })
})

import { describe, expect, it } from 'vitest'

import { isTimeZone, lastLocalDays } from '#core/checkUsage/localDays.ts'
import { HOUR_MS } from '#core/timeUnits.ts'

/**
 * Lists the days with their first moment and length in hours, the last one without.
 * @param {string} now - Current time
 * @param {string} zone - Time zone
 * @param {number} count - Days
 * @returns {[string, string, number | null][]} - Day, start and hours
 */
const daysOf = (now: string, zone: string, count: number): [string, string, number | null][] => {
  const days = lastLocalDays(new Date(now), zone, count)

  return days.map(({ day, start }, index) => {
    const next = days[index + 1]

    return [
      day,
      new Date(start).toISOString(),
      next === undefined ? null : (next.start - start) / HOUR_MS,
    ]
  })
}

describe('lastLocalDays', () => {
  it('ends with today of the time zone, not of UTC', () => {
    expect(daysOf('2026-06-30T22:30:00.000Z', 'Europe/Berlin', 2)).toEqual([
      ['2026-06-30', '2026-06-29T22:00:00.000Z', 24],
      ['2026-07-01', '2026-06-30T22:00:00.000Z', null],
    ])
    expect(daysOf('2026-06-30T22:30:00.000Z', 'UTC', 1)[0]?.[0]).toBe('2026-06-30')
  })

  it.each([
    ['the clock goes forward', '2026-03-30T10:00:00.000Z', 'Europe/Berlin', 23],
    ['the clock goes back', '2026-10-26T10:00:00.000Z', 'Europe/Berlin', 25],
    ['midnight is skipped', '2026-09-07T12:00:00.000Z', 'America/Santiago', 23],
    ['midnight comes twice', '2026-11-02T12:00:00.000Z', 'America/Havana', 25],
  ])('has the length of the day when %s', (_, now, zone, hours) => {
    const days = daysOf(now, zone, 3)

    expect(days.map((day) => day[2])).toEqual([24, hours, null])
  })

  it('starts a day without midnight at its first moment', () => {
    expect(daysOf('2026-09-06T12:00:00.000Z', 'America/Santiago', 1)).toEqual([
      ['2026-09-06', '2026-09-06T04:00:00.000Z', null],
    ])
  })

  it('crosses months and years', () => {
    expect(daysOf('2026-01-01T12:00:00.000Z', 'Asia/Kathmandu', 2).map((day) => day[0])).toEqual([
      '2025-12-31',
      '2026-01-01',
    ])
  })
})

describe('isTimeZone', () => {
  it('knows IANA names only', () => {
    expect(['UTC', 'Europe/Berlin', 'America/Argentina/Buenos_Aires'].map(isTimeZone)).toEqual([
      true,
      true,
      true,
    ])
    expect(['', 'Mars/Base', '../etc', 'x'.repeat(65)].map(isTimeZone)).toEqual([
      false,
      false,
      false,
      false,
    ])
  })
})

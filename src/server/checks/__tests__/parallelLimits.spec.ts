// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { DAY_MS, HOUR_MS, MINUTE_MS } from '#core/timeUnits.ts'
import { ECHO_SLACK_MS, RESET_MARGIN_MS } from '#core/usageLimit.ts'
import {
  ahead,
  claims,
  limited,
  recordedHits,
  threeQueued,
  wait,
} from '#server/checks/__tests__/parallelChecksFixture.ts'
import { readChecks } from '#server/checks/readChecks.ts'
import { pausedSeconds } from '#server/checks/workerCommands.ts'
import { getCheck } from '#server/db/checkRepository.ts'

describe('a limit that stops runs at once', () => {
  it.each([2, 3])('pauses %i runs without a reset time once', (runs) => {
    const fixture = threeQueued(runs)
    const { context } = fixture
    const started = claims(fixture, runs)

    wait(fixture, MINUTE_MS)
    const until = ahead(fixture, 30 * MINUTE_MS)

    for (const claim of started) {
      expect(limited(fixture, claim!)).toBe('ok')
      wait(fixture, 1000)
    }

    expect(recordedHits(fixture)).toEqual(
      started.map((claim, n) => ({
        check_id: claim!.checkId,
        echo: n === 0 ? 0 : 1,
        streak: 1,
        paused_until: until,
        resumed_by: null,
      })),
    )
    expect(readChecks(context).pause?.until).toBe(until)

    wait(fixture, pausedSeconds(context)! * 1000)
    const again = claims(fixture, runs)

    wait(fixture, MINUTE_MS)

    for (const claim of again) {
      limited(fixture, claim!)
    }

    expect(pausedSeconds(context)).toBe(3600)
    expect(recordedHits(fixture).map(({ echo, streak }) => [echo, streak])).toEqual(
      [1, 2].flatMap((streak) => started.map((_, n) => [n === 0 ? 0 : 1, streak])),
    )
  })

  it('returns every check it stopped', () => {
    const fixture = threeQueued(2)

    for (const claim of claims(fixture, 2)) {
      limited(fixture, claim!)
      expect(getCheck(fixture.db, claim!.checkId)).toMatchObject({
        state: 'queued',
        tokenId: null,
        limitReturns: 1,
      })
    }

    expect(readChecks(fixture.context).queued.map(({ id }) => id)).toEqual(fixture.ids)
  })

  it('pauses until the reset time one of them named, the other named none', () => {
    const fixture = threeQueued(2)
    const [first, second] = claims(fixture, 2)

    limited(fixture, first!, { resetsAt: ahead(fixture, 4 * HOUR_MS) })
    wait(fixture, 1000)
    limited(fixture, second!)
    expect(recordedHits(fixture).map(({ echo, streak }) => [echo, streak])).toEqual([
      [0, 0],
      [1, 0],
    ])
    expect(pausedSeconds(fixture.context)).toBe((4 * HOUR_MS + RESET_MARGIN_MS) / 1000 - 1)
  })

  it('pauses once when the reset named second lies within the estimate', () => {
    const fixture = threeQueued(2)
    const [first, second] = claims(fixture, 2)

    limited(fixture, first!)
    limited(fixture, second!, { resetsAt: ahead(fixture, 20 * MINUTE_MS) })
    expect(recordedHits(fixture).map(({ echo }) => echo)).toEqual([0, 1])
    expect(readChecks(fixture.context).pause).toMatchObject({
      estimated: true,
      until: ahead(fixture, 30 * MINUTE_MS),
    })
  })

  it('is taken for another one when the reset named second lies past the estimate', () => {
    const fixture = threeQueued(2)
    const [first, second] = claims(fixture, 2)

    limited(fixture, first!)
    limited(fixture, second!, { resetsAt: ahead(fixture, 4 * HOUR_MS) })
    expect(recordedHits(fixture).map(({ echo, streak }) => [echo, streak])).toEqual([
      [0, 1],
      [0, 0],
    ])
    expect(readChecks(fixture.context).pause).toMatchObject({
      estimated: false,
      until: ahead(fixture, 4 * HOUR_MS + RESET_MARGIN_MS),
    })
  })

  it.each([
    ['at the slack past the pause is the same one', 0, 1],
    ['further past the pause is another one', 1, 0],
  ])('and a reset time %s', (_, ms, echo) => {
    const fixture = threeQueued(2)
    const [first, second] = claims(fixture, 2)

    limited(fixture, first!, { resetsAt: ahead(fixture, HOUR_MS) })
    limited(fixture, second!, { resetsAt: ahead(fixture, HOUR_MS + ECHO_SLACK_MS + ms) })
    expect(recordedHits(fixture)[1]?.echo).toBe(echo)
  })

  it('takes an implausible reset time of a later run for none', () => {
    const fixture = threeQueued(2)
    const [first, second] = claims(fixture, 2)

    limited(fixture, first!)
    limited(fixture, second!, { resetsAt: ahead(fixture, 9 * DAY_MS) })
    expect(recordedHits(fixture).map(({ echo }) => echo)).toEqual([0, 1])
  })
})

describe('limits of two kinds at once', () => {
  it('are two when the second lasts longer, such as a session limit after an overload', () => {
    const fixture = threeQueued(2)
    const [first, second] = claims(fixture, 2)
    const resetsAt = ahead(fixture, 4 * HOUR_MS)

    limited(fixture, first!, { kind: 'overloaded' })
    wait(fixture, 5 * MINUTE_MS)
    limited(fixture, second!, { resetsAt })
    expect(recordedHits(fixture).map(({ echo }) => echo)).toEqual([0, 0])
    expect(readChecks(fixture.context).pause).toMatchObject({ limit: 'session', estimated: false })
  })

  it('are one pause when the first covers the second', () => {
    const fixture = threeQueued(2)
    const [first, second] = claims(fixture, 2)

    limited(fixture, first!, { kind: 'weekly', resetsAt: ahead(fixture, 3 * DAY_MS) })
    limited(fixture, second!, { kind: 'session', resetsAt: ahead(fixture, HOUR_MS) })
    expect(recordedHits(fixture).map(({ echo }) => echo)).toEqual([0, 1])
    expect(readChecks(fixture.context).pause?.limit).toBe('weekly')
  })
})

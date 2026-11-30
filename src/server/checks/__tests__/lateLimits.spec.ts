// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { DAY_MS, HOUR_MS, MINUTE_MS } from '#core/timeUnits.ts'
import { finish } from '#server/checks/__tests__/escalationFixture.ts'
import {
  ahead,
  claims,
  limited,
  recordedHits,
  threeQueued,
  wait,
} from '#server/checks/__tests__/parallelChecksFixture.ts'
import { readChecks } from '#server/checks/readChecks.ts'
import { resumeForUser } from '#server/checks/userCommands.ts'
import { claimForWorker, pausedSeconds } from '#server/checks/workerCommands.ts'

describe('a run that was under way when a limit came', () => {
  it('is no pause to resume when it repeated the limit', () => {
    const fixture = threeQueued(2)
    const { context } = fixture

    for (const claim of claims(fixture, 2)) {
      limited(fixture, claim!)
      wait(fixture, 1000)
    }

    resumeForUser(context, 'bob')
    expect(pausedSeconds(context)).toBeNull()
    expect(recordedHits(fixture).map(({ resumed_by }) => resumed_by)).toEqual(['bob', null])
  })

  it('pauses nothing after somebody resumed', () => {
    const fixture = threeQueued(2)
    const { context } = fixture
    const [first, second] = claims(fixture, 2)

    limited(fixture, first!, { resetsAt: ahead(fixture, 4 * HOUR_MS) })
    wait(fixture, MINUTE_MS)
    resumeForUser(context, 'bob')
    wait(fixture, MINUTE_MS)
    limited(fixture, second!)

    expect(pausedSeconds(context)).toBeNull()
    expect(recordedHits(fixture).map(({ echo, resumed_by }) => [echo, resumed_by])).toEqual([
      [0, 'bob'],
      [1, null],
    ])
    expect(claims(fixture, 2).map((claim) => claim?.checkId)).toEqual([
      first?.checkId,
      second?.checkId,
    ])
  })

  it('pauses nothing after a resume for a late echo of the old limit, a newer one pauses', () => {
    const fixture = threeQueued(2)
    const { context } = fixture
    const [first, second] = claims(fixture, 2)
    const weekly = ahead(fixture, 3 * DAY_MS)

    limited(fixture, first!, { kind: 'weekly', resetsAt: weekly })
    wait(fixture, MINUTE_MS)
    resumeForUser(context, 'bob')
    const third = claimForWorker(context)!

    wait(fixture, MINUTE_MS)
    limited(fixture, third, { resetsAt: ahead(fixture, HOUR_MS) })
    const { pause } = readChecks(context)

    wait(fixture, MINUTE_MS)
    limited(fixture, second!, { kind: 'weekly', resetsAt: weekly })
    expect(recordedHits(fixture).map(({ echo }) => echo)).toEqual([0, 0, 1])
    expect(readChecks(context).pause).toEqual(pause)
  })

  it('pauses once the pause is over, as the next step', () => {
    const fixture = threeQueued(2)
    const { context } = fixture
    const [first, second] = claims(fixture, 2)

    limited(fixture, first!)
    wait(fixture, 30 * MINUTE_MS - 1)
    expect(claimForWorker(context)).toBeNull()
    wait(fixture, 1)
    limited(fixture, second!)
    expect(recordedHits(fixture).map(({ echo, streak }) => [echo, streak])).toEqual([
      [0, 1],
      [0, 2],
    ])
    expect(pausedSeconds(context)).toBe(3600)
  })

  it('pauses after a check that started since got through', () => {
    const fixture = threeQueued(2)
    const { context } = fixture
    const [first, second] = claims(fixture, 2)

    limited(fixture, first!)
    wait(fixture, 1000)
    resumeForUser(context, 'bob')
    wait(fixture, 1000)
    const through = claimForWorker(context)!

    wait(fixture, MINUTE_MS)
    finish(fixture, through)
    wait(fixture, 1000)
    limited(fixture, second!)
    expect(recordedHits(fixture).map(({ echo, streak }) => [echo, streak])).toEqual([
      [0, 1],
      [0, 1],
    ])
    expect(pausedSeconds(context)).toBe(1800)
  })

  it('repeats the limit while only a check that had started before got through', () => {
    const fixture = threeQueued(3)
    const [first, second, third] = claims(fixture, 3)

    wait(fixture, 1000)
    limited(fixture, first!)
    wait(fixture, 1000)
    finish(fixture, third!)
    limited(fixture, second!)
    expect(recordedHits(fixture).map(({ echo }) => echo)).toEqual([0, 1])
  })
})

describe('a run that started after a limit was resumed', () => {
  it('pauses, also while a run from before goes on', () => {
    const fixture = threeQueued(2)
    const { context } = fixture
    const [first, second] = claims(fixture, 2)

    limited(fixture, first!, { resetsAt: ahead(fixture, 4 * HOUR_MS) })
    wait(fixture, 1000)
    resumeForUser(context, 'bob')
    wait(fixture, 1000)
    const again = claimForWorker(context)!

    wait(fixture, 1000)
    limited(fixture, again)
    expect(recordedHits(fixture).map(({ echo }) => echo)).toEqual([0, 0])
    expect(pausedSeconds(context)).toBe(1800)

    resumeForUser(context, 'bob')
    limited(fixture, second!)
    expect(pausedSeconds(context)).toBeNull()
    expect(recordedHits(fixture).at(-1)?.echo).toBe(1)
  })

  it('pauses after a late echo of that limit, which is none to repeat', () => {
    const fixture = threeQueued(2)
    const { context } = fixture
    const [first, second] = claims(fixture, 2)

    limited(fixture, first!, { resetsAt: ahead(fixture, 4 * HOUR_MS) })
    wait(fixture, 1000)
    resumeForUser(context, 'bob')
    wait(fixture, 1000)
    const again = claimForWorker(context)!

    wait(fixture, 1000)
    limited(fixture, second!)
    expect(pausedSeconds(context)).toBeNull()
    wait(fixture, 1000)
    limited(fixture, again)
    expect(pausedSeconds(context)).toBe(1800)
    expect(recordedHits(fixture).map(({ echo }) => echo)).toEqual([0, 1, 0])
  })
})

// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { HEARTBEAT_STALE_MS } from '#core/checkLimits.ts'
import { MINUTE_MS } from '#core/timeUnits.ts'
import { THROUGH_AFTER_HIT_MS } from '#core/usageLimit.ts'
import { insertTokenProposal } from '#server/checks/__tests__/checkFixtures.ts'
import { finish } from '#server/checks/__tests__/escalationFixture.ts'
import {
  claims,
  limited,
  recordedHits,
  threeQueued,
  wait,
  type QueuedFixture,
} from '#server/checks/__tests__/parallelChecksFixture.ts'
import { expireAndLog } from '#server/checks/expireAndLog.ts'
import { queueForUser, resumeForUser } from '#server/checks/userCommands.ts'
import { claimForWorker, pausedSeconds } from '#server/checks/workerCommands.ts'
import { getCheck } from '#server/db/checkRepository.ts'

/**
 * Waits for the end of the pause and lets a limit stop the next check after a minute.
 * @param {QueuedFixture} fixture - Fixture
 * @returns {number | null} - Seconds of the new pause
 */
const nextPause = (fixture: QueuedFixture): number | null => {
  wait(fixture, (pausedSeconds(fixture.context) ?? 0) * 1000)
  const claim = claimForWorker(fixture.context)!

  wait(fixture, MINUTE_MS)
  limited(fixture, claim)

  return pausedSeconds(fixture.context)
}

describe('limits without a reset time in a row', () => {
  it.each([
    ['go on after a check that had started before the limit and ended soon after it', 0, 3600],
    ['start over after one that went on for longer', 1, 1800],
  ])('%s', (_, ms, seconds) => {
    const fixture = threeQueued(2)
    const [first, second] = claims(fixture, 2)

    wait(fixture, MINUTE_MS)
    limited(fixture, first!)
    wait(fixture, THROUGH_AFTER_HIT_MS + ms)
    finish(fixture, second!, { durationMs: MINUTE_MS + THROUGH_AFTER_HIT_MS + ms })
    expect(getCheck(fixture.db, second!.checkId)?.state).toBe('done')
    expect(nextPause(fixture)).toBe(seconds)
  })

  it('stay at the first pause while the limit stops one of the runs started together', () => {
    const fixture = threeQueued(2)
    const { context, findings } = fixture
    const pauses: (number | null)[] = []

    for (let round = 0; round < 4; round += 1) {
      const [stopped, through] = claims(fixture, 2)

      wait(fixture, 1000)
      limited(fixture, stopped!, { kind: 'rate_limit' })
      pauses.push(pausedSeconds(context))
      wait(fixture, 3 * MINUTE_MS)
      finish(fixture, through!, { durationMs: 3 * MINUTE_MS + 1000 })
      wait(fixture, pausedSeconds(context)! * 1000)
      queueForUser(context, 'alice', [findings.nginx, findings.redis, findings.other])
    }

    expect(pauses).toEqual([1800, 1800, 1800, 1800])
  })

  it('go on after a check that ended soon after the limit and was reported late', () => {
    const fixture = threeQueued(2)
    const [first, second] = claims(fixture, 2)

    wait(fixture, MINUTE_MS)
    limited(fixture, first!)
    wait(fixture, 2 * MINUTE_MS)
    finish(fixture, second!, { durationMs: MINUTE_MS })
    expect(nextPause(fixture)).toBe(3600)
  })

  it('go on after a check the limit stopped later, which had filed its proposal', () => {
    const fixture = threeQueued(2)
    const [first, second] = claims(fixture, 2)
    const tokenId = getCheck(fixture.db, second!.checkId)!.tokenId!

    limited(fixture, first!)
    insertTokenProposal(fixture.db, { tokenId, proposedBy: 'alice' })
    wait(fixture, 3 * MINUTE_MS)
    limited(fixture, second!, {}, { durationMs: 3 * MINUTE_MS })
    expect(getCheck(fixture.db, second!.checkId)?.state).toBe('done')
    expect(recordedHits(fixture).map(({ echo }) => echo)).toEqual([0, 1])
    expect(nextPause(fixture)).toBe(3600)
  })

  it('go on with a check that the next limit stops, which had filed its proposal', () => {
    const fixture = threeQueued(2)
    const [first, second] = claims(fixture, 2)
    const tokenId = getCheck(fixture.db, second!.checkId)!.tokenId!

    limited(fixture, first!)
    insertTokenProposal(fixture.db, { tokenId, proposedBy: 'alice' })
    wait(fixture, pausedSeconds(fixture.context)! * 1000)
    limited(fixture, second!, {}, { durationMs: 30 * MINUTE_MS })
    expect(getCheck(fixture.db, second!.checkId)?.state).toBe('done')
    expect(pausedSeconds(fixture.context)).toBe(3600)
  })

  it('go on after a lost run that had filed its proposal before the limit', () => {
    const fixture = threeQueued(2)
    const { db, context } = fixture
    const [first, second] = claims(fixture, 2)
    const tokenId = getCheck(db, second!.checkId)!.tokenId!

    insertTokenProposal(db, { tokenId, proposedBy: 'alice' })
    wait(fixture, MINUTE_MS)
    limited(fixture, first!)
    fixture.advance(HEARTBEAT_STALE_MS + 1)
    expireAndLog(context)
    expect(getCheck(db, second!.checkId)).toMatchObject({
      state: 'done',
      finishedAt: context.clock().toISOString(),
    })
    expect(nextPause(fixture)).toBe(3600)
  })

  it('start over after a check that started since got through', () => {
    const fixture = threeQueued(2)
    const { context } = fixture
    const [first, second] = claims(fixture, 2)

    limited(fixture, first!)
    wait(fixture, 1000)
    limited(fixture, second!)
    wait(fixture, pausedSeconds(context)! * 1000)
    const through = claimForWorker(context)!

    wait(fixture, MINUTE_MS)
    finish(fixture, through)
    expect(nextPause(fixture)).toBe(1800)
  })

  it('start over after a check that started between a limit and its late echo', () => {
    const fixture = threeQueued(2)
    const { context } = fixture
    const [first, second] = claims(fixture, 2)

    limited(fixture, first!)
    wait(fixture, 1000)
    resumeForUser(context, 'bob')
    const through = claimForWorker(context)!

    wait(fixture, 1000)
    limited(fixture, second!)
    expect(pausedSeconds(context)).toBeNull()
    wait(fixture, 1000)
    finish(fixture, through)
    expect(nextPause(fixture)).toBe(1800)
  })

  it('are not stepped by a repeated limit', () => {
    const fixture = threeQueued(3)

    for (const claim of claims(fixture, 3)) {
      limited(fixture, claim!)
      wait(fixture, 1000)
    }

    expect([nextPause(fixture), nextPause(fixture), nextPause(fixture)]).toEqual([3600, 7200, 7200])
  })
})

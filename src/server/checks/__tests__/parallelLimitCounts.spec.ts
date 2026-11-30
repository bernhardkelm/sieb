// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { DAY_MS, MINUTE_MS } from '#core/timeUnits.ts'
import { insertTokenProposal, START } from '#server/checks/__tests__/checkFixtures.ts'
import { finish } from '#server/checks/__tests__/escalationFixture.ts'
import {
  ahead,
  claims,
  limited,
  recordedHits,
  threeQueued,
  wait,
} from '#server/checks/__tests__/parallelChecksFixture.ts'
import { loseWorkers, release } from '#server/checks/__tests__/workerReturnFixture.ts'
import { readUsage } from '#server/checks/readUsage.ts'
import { cancelForUser, resumeForUser } from '#server/checks/userCommands.ts'
import { claimForWorker, pausedSeconds } from '#server/checks/workerCommands.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import { deleteOldLimitHits } from '#server/db/limitTotals.ts'
import { readCheckMetrics } from '#server/db/readCheckMetrics.ts'

const USAGE = {
  inputTokens: 1,
  outputTokens: 2,
  cacheReadTokens: 3,
  cacheCreationTokens: 4,
  costUsd: 0.5,
  turns: 6,
}
const LIMITED = {
  status: 'limited',
  durationMs: 5000,
  usage: USAGE,
  limit: { kind: 'session', resetsAt: null },
} as const

describe('a limit that stopped two runs', () => {
  it('counts once as a limit, both runs count with their usage', () => {
    const fixture = threeQueued(2)
    const { context, db } = fixture

    for (const claim of claims(fixture, 2)) {
      finish(fixture, claim!, LIMITED)
      wait(fixture, 1000)
    }

    const { windows, days, limits } = readUsage(context, 'UTC')

    expect(readCheckMetrics(db, true, context.clock())).toMatchObject({
      limitHits: { session: 1 },
      paused: true,
    })
    expect(limits.counts).toEqual([{ limit: 'session', hits: 1 }])
    expect(limits.last?.hitAt).toBe(START.toISOString())
    expect(days.at(-1)).toMatchObject({ limitHits: 1, stoppedRuns: 2, costUsd: 1 })
    expect(windows.last5Hours).toMatchObject({ stoppedRuns: 2, costUsd: 1, runtimeMs: 10_000 })
  })

  it('counts once across its deletion, also while only the echo is left', () => {
    const fixture = threeQueued(2)
    const { context, db } = fixture

    for (const claim of claims(fixture, 2)) {
      limited(fixture, claim!)
      wait(fixture, 1000)
    }

    const total = (): number => readCheckMetrics(db, true, context.clock()).limitHits.session
    const left = [START.getTime(), START.getTime() + 1, START.getTime() + DAY_MS].map((cutoff) => {
      deleteOldLimitHits(db, new Date(cutoff))

      return [recordedHits(fixture).map(({ echo }) => echo), total()]
    })

    expect(left).toEqual([
      [[0, 1], 1],
      [[1], 1],
      [[], 1],
    ])
  })

  it('is logged as a pause once', () => {
    const fixture = threeQueued(2)
    const [first, second] = claims(fixture, 2)

    limited(fixture, first!, { resetsAt: ahead(fixture, DAY_MS) })
    limited(fixture, second!)
    expect(fixture.logs.filter((line) => line.includes('checks paused until'))).toHaveLength(1)
    expect(fixture.logs.at(-1)).toBe(
      `[sieb] check ${second?.checkId} repeated an earlier Claude limit (session), no new pause`,
    )
    expect(fixture.logs.at(-3)).toContain(`check ${second?.checkId} returned to the queue`)
  })

  it('keeps the token id of the run that repeated it', () => {
    const fixture = threeQueued(2)

    for (const claim of claims(fixture, 2)) {
      limited(fixture, claim!)
    }

    resumeForUser(fixture.context, 'bob')
    expect(getCheck(fixture.db, claimForWorker(fixture.context)!.checkId)?.tokenId).toBe(3)
  })

  it('ends the check of a repeating run done that had filed its proposal', () => {
    const fixture = threeQueued(2)
    const { context, db } = fixture
    const [first, second] = claims(fixture, 2)
    const tokenId = getCheck(db, second!.checkId)!.tokenId!
    const proposalId = insertTokenProposal(db, { tokenId, proposedBy: 'alice' })

    finish(fixture, first!, LIMITED)
    wait(fixture, 1000)
    finish(fixture, second!, LIMITED)
    expect(getCheck(db, second!.checkId)).toMatchObject({ state: 'done', proposalId })
    expect(recordedHits(fixture).map(({ echo, streak }) => [echo, streak])).toEqual([
      [0, 1],
      [1, 1],
    ])
    expect(readUsage(context, 'UTC').windows.last5Hours).toMatchObject({
      checks: 1,
      stoppedRuns: 1,
      costUsd: 1,
    })
  })
})

describe('a run that ends another way during a pause', () => {
  it.each([
    ['is released', release],
    ['is lost', loseWorkers],
    ['was cancelled', ({ context }, { checkId }) => cancelForUser(context, 'bob', checkId)],
  ] as const satisfies readonly [string, (...args: Parameters<typeof release>) => unknown][])(
    'records no limit when it %s',
    (_, end) => {
      const fixture = threeQueued(2)
      const [first, second] = claims(fixture, 2)

      limited(fixture, first!)
      wait(fixture, MINUTE_MS)
      const before = pausedSeconds(fixture.context)!
      const from = fixture.context.clock().getTime()

      end(fixture, second!)
      expect(recordedHits(fixture)).toHaveLength(1)
      expect(pausedSeconds(fixture.context)).toBe(
        Math.ceil(before - (fixture.context.clock().getTime() - from) / 1000),
      )
      expect(finish(fixture, second!, LIMITED)).toBe('not_running')
      expect(recordedHits(fixture)).toHaveLength(1)
    },
  )
})

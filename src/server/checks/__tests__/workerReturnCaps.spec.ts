// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { KEPT_PLACE_WORKER_RETURNS, MAX_WORKER_RETURNS } from '#core/checkLimits.ts'
import { MAX_LIMIT_RETURNS } from '#core/usageLimit.ts'
import { checkFixture } from '#server/checks/__tests__/checkFixtures.ts'
import { finish } from '#server/checks/__tests__/escalationFixture.ts'
import {
  claimCheckOf,
  release,
  RETURNS,
  startFirst,
} from '#server/checks/__tests__/workerReturnFixture.ts'
import { readChecks, readDetail } from '#server/checks/readChecks.ts'
import { queueForUser, resumeForUser } from '#server/checks/userCommands.ts'
import { claimForWorker, pausedSeconds } from '#server/checks/workerCommands.ts'
import { getCheck, listOpenChecks } from '#server/db/checkRepository.ts'

const LIMITED = { status: 'limited', limit: { kind: 'rate_limit', resetsAt: null } } as const

describe.each(RETURNS)('a check that is %s again and again', (_, stop) => {
  it('keeps its place once, then waits behind the others and fails with the fourth', () => {
    const fixture = checkFixture()
    const { context, db, findings } = fixture
    let claim = startFirst(fixture)
    const { checkId } = claim
    const other = readChecks(context).queued[0]!.id

    for (let run = 1; run <= MAX_WORKER_RETURNS; run += 1) {
      stop(fixture, claim)
      expect(getCheck(db, checkId)).toMatchObject({ state: 'queued', workerReturns: run })
      const order = run <= KEPT_PLACE_WORKER_RETURNS ? [checkId, other] : [other, checkId]

      expect(readChecks(context).queued.map(({ id, position }) => [id, position])).toEqual([
        [order[0], 1],
        [order[1], 2],
      ])
      expect(listOpenChecks(db).map(({ id }) => id)).toEqual(order)
      expect(readDetail(context, checkId)?.position).toBe(order.indexOf(checkId) + 1)
      claim = claimCheckOf(fixture, checkId)
      expect(claim).toMatchObject({ checkId, attempt: run + 1 })
    }

    stop(fixture, claim)
    expect(getCheck(db, checkId)).toMatchObject({
      state: 'failed',
      error: 'The worker stopped or was lost again after 3 returns to the queue.',
      workerReturns: MAX_WORKER_RETURNS,
      limitReturns: 0,
      proposalId: null,
    })
    expect(db.prepare('SELECT COUNT(*) AS n FROM api_tokens').get()).toEqual({ n: 0 })
    expect(db.prepare('SELECT COUNT(*) AS n FROM check_limit_hits').get()).toEqual({ n: 0 })
    expect(pausedSeconds(context)).toBeNull()
    expect(claimForWorker(context)?.findingId).toBe(findings.redis)

    const [retry] = queueForUser(context, 'bob', [findings.nginx]).queued

    expect(retry).toMatchObject({ state: 'queued', workerReturns: 0 })
  })

  it('counts a fourth time as run until its last heartbeat', () => {
    const fixture = checkFixture()
    const { db } = fixture
    const claim = startFirst(fixture)
    const { checkId } = claim

    db.prepare('UPDATE checks SET worker_returns = ?').run(MAX_WORKER_RETURNS)
    stop(fixture, claim)
    expect(getCheck(db, checkId)?.state).toBe('failed')
    expect(getCheck(db, checkId)?.durationMs).toBeLessThanOrEqual(1000)
  })
})

describe('returns by workers and by limits', () => {
  it('have separate counters and caps', () => {
    const fixture = checkFixture()
    const { context, db } = fixture
    const claim = startFirst(fixture)

    db.prepare('UPDATE checks SET limit_returns = ? WHERE id = ?').run(
      MAX_LIMIT_RETURNS,
      claim.checkId,
    )
    release(fixture, claim)
    expect(getCheck(db, claim.checkId)).toMatchObject({
      state: 'queued',
      limitReturns: MAX_LIMIT_RETURNS,
      workerReturns: 1,
    })

    db.prepare('UPDATE checks SET limit_returns = 0, worker_returns = ? WHERE id = ?').run(
      MAX_WORKER_RETURNS,
      claim.checkId,
    )
    const again = claimCheckOf(fixture, claim.checkId)

    finish(fixture, again, LIMITED)
    expect(getCheck(db, claim.checkId)).toMatchObject({
      state: 'queued',
      limitReturns: 1,
      workerReturns: MAX_WORKER_RETURNS,
    })

    resumeForUser(context, 'alice')
    release(fixture, claimCheckOf(fixture, claim.checkId))
    expect(getCheck(db, claim.checkId)).toMatchObject({
      state: 'failed',
      limitReturns: 1,
      workerReturns: MAX_WORKER_RETURNS,
    })
  })

  it('keep the place the limits gave a check', () => {
    const fixture = checkFixture()
    const { context, db } = fixture
    const claim = startFirst(fixture)
    const other = readChecks(context).queued[0]!.id

    db.prepare('UPDATE checks SET limit_returns = 3 WHERE id = ?').run(claim.checkId)
    release(fixture, claim)
    expect(readChecks(context).queued.map(({ id }) => id)).toEqual([other, claim.checkId])
  })

  it.each([
    [2, 1, true],
    [2, 2, false],
    [3, 1, false],
    [3, 0, false],
  ])('keep the place after %i by limits and %i by workers: %s', (limits, workers, kept) => {
    const fixture = checkFixture()
    const { context, db } = fixture
    const claim = startFirst(fixture)
    const other = readChecks(context).queued[0]!.id

    release(fixture, claim)
    db.prepare('UPDATE checks SET limit_returns = ?, worker_returns = ? WHERE id = ?').run(
      limits,
      workers,
      claim.checkId,
    )
    expect(readChecks(context).queued[0]?.id).toBe(kept ? claim.checkId : other)
    expect(claimForWorker(context)?.checkId).toBe(kept ? claim.checkId : other)
  })

  it('count together for the place', () => {
    const fixture = checkFixture()
    const { context, db } = fixture
    const claim = startFirst(fixture)
    const other = readChecks(context).queued[0]!.id
    const returns = db.prepare(
      'UPDATE checks SET limit_returns = ?, worker_returns = ? WHERE id = ?',
    )

    release(fixture, claim)
    returns.run(3, 2, claim.checkId)
    returns.run(3, 1, other)
    expect(readChecks(context).queued.map(({ id }) => id)).toEqual([other, claim.checkId])
    returns.run(2, 3, other)
    expect(readChecks(context).queued.map(({ id }) => id)).toEqual([claim.checkId, other])
  })

  it('never hand out the token id of a returned run again', () => {
    const fixture = checkFixture()
    const { db } = fixture
    let claim = startFirst(fixture)
    const ids: number[] = []

    for (let run = 0; run < MAX_WORKER_RETURNS; run += 1) {
      ids.push(getCheck(db, claim.checkId)!.tokenId!)
      release(fixture, claim)
      claim = claimCheckOf(fixture, claim.checkId)
    }

    ids.push(getCheck(db, claim.checkId)!.tokenId!)
    expect(ids).toEqual([1, 2, 3, 4])
  })
})

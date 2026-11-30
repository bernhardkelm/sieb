// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { WorkerClaim } from '#core/workerProtocol.ts'
import { HOUR_MS, MINUTE_MS } from '#core/timeUnits.ts'
import {
  KEPT_PLACE_RETURNS,
  MAX_LIMIT_RETURNS,
  MAX_SHARED_LIMIT_RETURNS,
  type ReportedLimit,
} from '#core/usageLimit.ts'
import { checkFixture, type CheckFixture } from '#server/checks/__tests__/checkFixtures.ts'
import { readChecks, readDetail } from '#server/checks/readChecks.ts'
import { recordResult } from '#server/checks/recordResult.ts'
import { queueForUser } from '#server/checks/userCommands.ts'
import { claimForWorker, pausedSeconds } from '#server/checks/workerCommands.ts'
import { getCheck, listOpenChecks } from '#server/db/checkRepository.ts'
import { readCheckMetrics } from '#server/db/readCheckMetrics.ts'

const RUN_MS = MINUTE_MS

/**
 * Claims the next check after the pause.
 * @param {CheckFixture} fixture - Fixture
 * @returns {WorkerClaim | null} - Claim
 */
const claimNext = ({ context, advance }: CheckFixture): WorkerClaim | null => {
  advance((pausedSeconds(context) ?? 0) * 1000)

  return claimForWorker(context)
}

/**
 * Ends a claimed check after a minute with a limit.
 * @param {CheckFixture} fixture - Fixture
 * @param {WorkerClaim} claim - Claim
 * @param {Partial<ReportedLimit>} limit - Limit fields to set
 * @returns {void}
 */
const stop = (
  { context, advance }: CheckFixture,
  claim: WorkerClaim,
  limit: Partial<ReportedLimit> = {},
): void => {
  advance(RUN_MS)
  recordResult(context, claim.checkId, {
    status: 'limited',
    error: null,
    durationMs: RUN_MS,
    usage: null,
    reply: null,
    attempt: claim.attempt,
    limit: { kind: 'rate_limit', resetsAt: null, ...limit },
  })
}

/**
 * Ends a claimed check done.
 * @param {CheckFixture} fixture - Fixture
 * @param {WorkerClaim} claim - Claim
 * @returns {void}
 */
const pass = ({ context, advance }: CheckFixture, claim: WorkerClaim): void => {
  advance(RUN_MS)
  recordResult(context, claim.checkId, {
    status: 'done',
    error: null,
    durationMs: RUN_MS,
    usage: null,
    reply: null,
    attempt: claim.attempt,
  })
}

/**
 * Queues nginx before redis.
 * @param {CheckFixture} fixture - Fixture
 * @returns {number[]} - Check ids
 */
const queueBoth = ({ context, findings }: CheckFixture): number[] =>
  queueForUser(context, 'alice', [findings.nginx, findings.redis]).queued.map(({ id }) => id)

describe('a check that limits keep returning', () => {
  it('keeps its place twice, then waits behind the checks with fewer returns', () => {
    const fixture = checkFixture()
    const { context, db } = fixture
    const [first, second] = queueBoth(fixture)

    for (let run = 0; run < KEPT_PLACE_RETURNS; run += 1) {
      stop(fixture, claimNext(fixture)!)
      expect(readChecks(context).queued.map(({ id }) => id)).toEqual([first, second])
    }

    stop(fixture, claimNext(fixture)!)
    expect(readChecks(context).queued.map(({ id, position }) => [id, position])).toEqual([
      [second, 1],
      [first, 2],
    ])
    expect(listOpenChecks(db).map(({ id }) => id)).toEqual([second, first])
    expect(readDetail(context, first!)).toMatchObject({ position: 2, limitReturns: 3 })

    const next = claimNext(fixture)!

    expect(next.checkId).toBe(second)
    pass(fixture, next)
    expect(claimNext(fixture)?.checkId).toBe(first)
  })

  it('is claimed in the order the queue shows', () => {
    const fixture = checkFixture()

    queueBoth(fixture)

    for (let run = 0; run < 20; run += 1) {
      const [shown] = readChecks(fixture.context).queued
      const claim = claimNext(fixture)!

      expect(claim.checkId).toBe(shown?.id)
      stop(fixture, claim)
    }
  })

  it('fails with the next limit after its last return, the others got through', () => {
    const fixture = checkFixture()
    const { context, db } = fixture
    const [hostile, innocent] = queueBoth(fixture)
    let runs = 0

    for (let claim = claimNext(fixture); claim !== null; claim = claimNext(fixture)) {
      if (claim.checkId === innocent) {
        pass(fixture, claim)
      } else {
        stop(fixture, claim)
        runs += 1
      }
    }

    expect(runs).toBe(MAX_LIMIT_RETURNS + 1)
    expect(getCheck(db, innocent!)?.state).toBe('done')
    expect(getCheck(db, hostile!)).toMatchObject({
      state: 'failed',
      error: 'Stopped by a Claude limit (API rate limit) again after 10 returns to the queue.',
      limitReturns: MAX_LIMIT_RETURNS,
    })
    expect(db.prepare('SELECT COUNT(*) AS n FROM api_tokens').get()).toEqual({ n: 0 })
    expect(readDetail(context, hostile!)?.latest).toBe(true)
    expect(readCheckMetrics(db, true, context.clock()).limitHits.rate_limit).toBe(runs)
    expect(
      db.prepare('SELECT SUM(requeued) AS n, COUNT(*) AS hits FROM check_limit_hits').get(),
    ).toEqual({ n: MAX_LIMIT_RETURNS, hits: runs })
    expect(queueForUser(context, 'alice', [fixture.findings.nginx]).queued).toHaveLength(1)
  })

  it('keeps a whole queue through a limit of the plan without a reset time', () => {
    const fixture = checkFixture()
    const { context, db } = fixture
    const ids = queueBoth(fixture)
    const end = context.clock().getTime() + 7 * 24 * HOUR_MS

    while (context.clock().getTime() < end) {
      stop(fixture, claimNext(fixture)!, { kind: 'weekly' })
    }

    expect(ids.map((id) => getCheck(db, id)?.state)).toEqual(['queued', 'queued'])
    pass(fixture, claimNext(fixture)!)
    pass(fixture, claimNext(fixture)!)
    expect(ids.map((id) => getCheck(db, id)?.state)).toEqual(['done', 'done'])
  })

  it('never returns forever, also while another check is stopped as often', () => {
    const fixture = checkFixture()

    queueBoth(fixture)
    let runs = 0

    for (let claim = claimNext(fixture); claim !== null; claim = claimNext(fixture)) {
      stop(fixture, claim)
      runs += 1
    }

    expect(runs).toBeLessThanOrEqual(2 * (MAX_SHARED_LIMIT_RETURNS + 1))
    expect(listOpenChecks(fixture.db)).toEqual([])
  })

  it('fails alone in the queue, a retry starts without returns', () => {
    const fixture = checkFixture()
    const { context, db, findings } = fixture
    const { queued } = queueForUser(context, 'alice', [findings.nginx])

    for (let run = 0; run <= MAX_LIMIT_RETURNS; run += 1) {
      stop(fixture, claimNext(fixture)!)
    }

    expect(getCheck(db, queued[0]!.id)?.state).toBe('failed')
    const [retry] = queueForUser(context, 'bob', [findings.nginx]).queued

    expect(retry).toMatchObject({ state: 'queued', position: 1, limitReturns: 0 })
    expect(claimNext(fixture)?.checkId).toBe(retry?.id)
  })
})

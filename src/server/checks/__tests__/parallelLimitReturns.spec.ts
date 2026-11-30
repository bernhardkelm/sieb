// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { MINUTE_MS } from '#core/timeUnits.ts'
import { MAX_LIMIT_RETURNS } from '#core/usageLimit.ts'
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
import { cancelForUser, queueForUser } from '#server/checks/userCommands.ts'
import { claimForWorker, pausedSeconds } from '#server/checks/workerCommands.ts'
import { getCheck } from '#server/db/checkRepository.ts'

/**
 * Waits for the end of the pause, claims for both workers and lets a minute pass.
 * @param {QueuedFixture} fixture - Fixture
 * @returns {ReturnType<typeof claims>} - Claims
 */
const nextRound = (fixture: QueuedFixture): ReturnType<typeof claims> => {
  wait(fixture, (pausedSeconds(fixture.context) ?? 0) * 1000)
  const started = claims(fixture, 2)

  wait(fixture, MINUTE_MS)

  return started
}

/**
 * Opens a fixture whose two checks run at once.
 * @returns {QueuedFixture} - Fixture
 */
const twoRunning = (): QueuedFixture => {
  const fixture = threeQueued(2)

  cancelForUser(fixture.context, 'alice', fixture.ids[2]!)
  return fixture
}

describe('the returns of checks that limits stop at once', () => {
  it('keep both checks past the cap of a single one, whoever reports first', () => {
    const fixture = twoRunning()
    const { db, ids } = fixture

    for (let round = 0; round <= MAX_LIMIT_RETURNS; round += 1) {
      for (const claim of nextRound(fixture)) {
        limited(fixture, claim!)
      }
    }

    const hits = recordedHits(fixture)

    expect(hits.filter(({ check_id }) => check_id === ids[0]).every(({ echo }) => !echo)).toBe(true)
    expect(hits.filter(({ check_id }) => check_id === ids[1]).every(({ echo }) => echo)).toBe(true)
    expect(ids.slice(0, 2).map((id) => getCheck(db, id))).toMatchObject([
      { state: 'queued', limitReturns: MAX_LIMIT_RETURNS + 1 },
      { state: 'queued', limitReturns: MAX_LIMIT_RETURNS + 1 },
    ])
  })

  it('fail a check at the cap of a single one once the others get through', () => {
    const fixture = twoRunning()
    const { context, db, findings, ids } = fixture

    for (const claim of nextRound(fixture)) {
      limited(fixture, claim!)
    }

    for (let round = 1; round <= MAX_LIMIT_RETURNS; round += 1) {
      for (const claim of nextRound(fixture)) {
        if (claim?.checkId === ids[0]) {
          limited(fixture, claim!)
        } else {
          finish(fixture, claim!)
        }
      }

      queueForUser(context, 'alice', [findings.redis])
    }

    expect(getCheck(db, ids[0]!)).toMatchObject({
      state: 'failed',
      error: 'Stopped by a Claude limit (5-hour limit) again after 10 returns to the queue.',
    })
  })

  it('stay shared after a check that had started before the limit got through', () => {
    const fixture = threeQueued(3)
    const { db, ids } = fixture
    const [ours, other, through] = claims(fixture, 3)

    db.prepare('UPDATE checks SET limit_returns = ? WHERE id = ?').run(MAX_LIMIT_RETURNS, ids[0]!)
    wait(fixture, MINUTE_MS)
    limited(fixture, other!)
    wait(fixture, MINUTE_MS)
    finish(fixture, through!)
    limited(fixture, ours!)
    expect(getCheck(db, ids[0]!)).toMatchObject({
      state: 'queued',
      limitReturns: MAX_LIMIT_RETURNS + 1,
    })
  })

  it('are shared with a check the limit ended with the proposal it had filed', () => {
    const fixture = twoRunning()
    const { db, context, ids } = fixture
    const [ours, other] = claims(fixture, 2)

    insertTokenProposal(db, {
      tokenId: getCheck(db, other!.checkId)!.tokenId!,
      proposedBy: 'alice',
    })
    db.prepare('UPDATE checks SET limit_returns = ? WHERE id = ?').run(MAX_LIMIT_RETURNS, ids[0]!)
    wait(fixture, MINUTE_MS)
    limited(fixture, other!)
    expect(getCheck(db, other!.checkId)?.state).toBe('done')
    limited(fixture, ours!)
    expect(getCheck(db, ids[0]!)?.state).toBe('queued')
    expect(claimForWorker(context)).toBeNull()
  })
})

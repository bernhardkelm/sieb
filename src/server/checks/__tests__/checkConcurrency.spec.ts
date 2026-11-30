// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { createPersonalTokenVerifier } from '#server/auth/personalTokenVerifier.ts'
import type { CheckFixture } from '#server/checks/__tests__/checkFixtures.ts'
import { finish } from '#server/checks/__tests__/escalationFixture.ts'
import { claims, threeQueued } from '#server/checks/__tests__/parallelChecksFixture.ts'
import { readChecks } from '#server/checks/readChecks.ts'
import { cancelForUser } from '#server/checks/userCommands.ts'
import { claimForWorker, recordHeartbeat } from '#server/checks/workerCommands.ts'
import { failChecksOf } from '#server/db/failChecksOf.ts'
import { callerFromAuthInfo } from '#server/mcp/callerFromAuthInfo.ts'

const RESOURCE = new URL('https://sieb.example.com/mcp')

/**
 * Counts the tokens of checks.
 * @param {CheckFixture} fixture - Fixture
 * @returns {number} - Tokens
 */
const tokenCount = ({ db }: CheckFixture): number =>
  Number(db.prepare('SELECT COUNT(*) AS n FROM api_tokens').get()?.n)

describe('claims with a concurrency', () => {
  it.each([1, 2, 3])('of %i run that many checks in queue order', (concurrency) => {
    const fixture = threeQueued(concurrency)
    const started = claims(fixture, 4).map((claim) => claim?.checkId ?? null)

    expect(started).toEqual([0, 1, 2, 3].map((n) => (n < concurrency ? fixture.ids[n] : null)))
    expect(readChecks(fixture.context)).toMatchObject({
      concurrency,
      running: fixture.ids.slice(0, concurrency).map((id) => ({ id, state: 'running' })),
      queued: fixture.ids.slice(concurrency).map((id, n) => ({ id, position: n + 1 })),
    })
  })

  it('start the next check as soon as one of them ended', () => {
    const fixture = threeQueued(2)
    const [first, second] = claims(fixture, 2)

    finish(fixture, second!)
    expect(claims(fixture, 2).map((claim) => claim?.checkId)).toEqual([fixture.ids[2], undefined])
    expect(finish(fixture, first!)).toBe('ok')
  })

  it('let the running checks finish once it is lowered', () => {
    const fixture = threeQueued(2)
    const { context } = fixture
    const [first, second] = claims(fixture, 2)

    context.concurrency = 1
    expect(claimForWorker(context)).toBeNull()
    expect(recordHeartbeat(context, first!.checkId, { phase: 'reporting', attempt: 1 })).toBe('ok')
    expect(recordHeartbeat(context, second!.checkId, { phase: 'reporting', attempt: 1 })).toBe('ok')
    expect(finish(fixture, first!)).toBe('ok')
    expect(claimForWorker(context)).toBeNull()
    expect(finish(fixture, second!)).toBe('ok')
    expect(claims(fixture, 2).map((claim) => claim?.checkId)).toEqual([fixture.ids[2], undefined])
  })

  it('leave the other running check alone when one is cancelled', () => {
    const fixture = threeQueued(2)
    const [first, second] = claims(fixture, 2)

    expect(cancelForUser(fixture.context, 'bob', first!.checkId)).toBe('cancelled')
    expect(tokenCount(fixture)).toBe(1)
    expect(readChecks(fixture.context).running.map(({ id }) => id)).toEqual([second!.checkId])
    expect(finish(fixture, first!)).toBe('not_running')
    expect(finish(fixture, second!)).toBe('ok')
  })

  it('end with every running check of a refused requester', () => {
    const fixture = threeQueued(2)

    claims(fixture, 2)
    expect(failChecksOf(fixture.db, 'alice', 'gone', fixture.context.clock())).toHaveLength(3)
    expect(tokenCount(fixture)).toBe(0)
  })
})

describe('tokens of checks that run at once', () => {
  it('each reach their own finding only', async () => {
    const fixture = threeQueued(2)
    const { db, context, findings } = fixture
    const verify = createPersonalTokenVerifier({ db, clock: context.clock })
    const started = claims(fixture, 2)
    const callers = await Promise.all(started.map((claim) => verify(claim!.token, RESOURCE)))

    expect(callers.map((info) => callerFromAuthInfo(info).check)).toMatchObject([
      { checkId: fixture.ids[0], findingId: findings.nginx },
      { checkId: fixture.ids[1], findingId: findings.redis },
    ])

    finish(fixture, started[0]!)
    await expect(verify(started[0]!.token, RESOURCE)).rejects.toThrow('Unknown token')
    expect(callerFromAuthInfo(await verify(started[1]!.token, RESOURCE)).check?.checkId).toBe(
      fixture.ids[1],
    )
  })
})

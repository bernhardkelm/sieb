// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { HEARTBEAT_INTERVAL_MS, HEARTBEAT_STALE_MS } from '#core/checkLimits.ts'
import { checkFixture, insertTokenProposal } from '#server/checks/__tests__/checkFixtures.ts'
import { propose, runUnsure, sonnetFixture } from '#server/checks/__tests__/escalationFixture.ts'
import { release, startFirst } from '#server/checks/__tests__/workerReturnFixture.ts'
import { readChecks, readDetail } from '#server/checks/readChecks.ts'
import { cancelForUser } from '#server/checks/userCommands.ts'
import { claimForWorker, pausedSeconds, recordHeartbeat } from '#server/checks/workerCommands.ts'
import { getCheck, listOpenChecks } from '#server/db/checkRepository.ts'
import { getProposal, listProposals } from '#server/db/proposalRepository.ts'

const USAGE = {
  inputTokens: 1,
  outputTokens: 2,
  cacheReadTokens: 3,
  cacheCreationTokens: 4,
  costUsd: 0.5,
  turns: 6,
}

describe('released result', () => {
  it('queues the check again at its place, without its token, run and a pause', () => {
    const fixture = checkFixture()
    const { context, db, logs } = fixture
    const claim = startFirst(fixture)
    const tokenId = getCheck(db, claim.checkId)!.tokenId

    expect(release(fixture, claim, { usage: USAGE, reply: 'Half way' })).toBe('ok')
    expect(getCheck(db, claim.checkId)).toMatchObject({
      state: 'queued',
      phase: null,
      startedAt: null,
      heartbeatAt: null,
      finishedAt: null,
      tokenId: null,
      returnedTokenId: tokenId,
      settings: null,
      hostListHash: null,
      tier: null,
      usage: null,
      reply: null,
      error: null,
      limitReturns: 0,
      workerReturns: 1,
    })
    expect(readDetail(context, claim.checkId)).toMatchObject({ position: 1, workerReturns: 1 })
    expect(db.prepare('SELECT COUNT(*) AS n FROM api_tokens').get()).toEqual({ n: 0 })
    expect(db.prepare('SELECT COUNT(*) AS n FROM check_limit_hits').get()).toEqual({ n: 0 })
    expect(pausedSeconds(context)).toBeNull()
    expect(logs.at(-2)).toContain(
      `check ${claim.checkId} returned to the queue (released by the worker, return 1)`,
    )
    expect(logs.at(-1)).toContain('api token deleted')

    const again = claimForWorker(context)

    expect(again).toMatchObject({ checkId: claim.checkId, attempt: 2 })
    expect(again?.token).not.toBe(claim.token)
  })

  it('returns once when it is repeated, also while the check runs again', () => {
    const fixture = checkFixture()
    const { context, db } = fixture
    const claim = startFirst(fixture)

    release(fixture, claim)
    expect(release(fixture, claim)).toBe('not_running')
    expect(getCheck(db, claim.checkId)).toMatchObject({ state: 'queued', workerReturns: 1 })

    const again = claimForWorker(context)!

    expect(release(fixture, claim)).toBe('not_running')
    expect(getCheck(db, claim.checkId)).toMatchObject({ state: 'running', workerReturns: 1 })
    expect(release(fixture, again)).toBe('ok')
    expect(getCheck(db, claim.checkId)).toMatchObject({ state: 'queued', workerReturns: 2 })
  })

  it('returns once when it arrives after the check was found lost', () => {
    const fixture = checkFixture()
    const claim = startFirst(fixture)

    fixture.advance(HEARTBEAT_STALE_MS + 1)
    expect(release(fixture, claim)).toBe('not_running')
    expect(getCheck(fixture.db, claim.checkId)).toMatchObject({ state: 'queued', workerReturns: 1 })
  })

  it('refuses a check cancelled right before, which stays cancelled', () => {
    const fixture = checkFixture()
    const { context, db } = fixture
    const claim = startFirst(fixture)

    cancelForUser(context, 'bob', claim.checkId)
    expect(release(fixture, claim)).toBe('not_running')
    expect(getCheck(db, claim.checkId)).toMatchObject({ state: 'cancelled', workerReturns: 0 })
    expect(claimForWorker(context)?.checkId).not.toBe(claim.checkId)
  })

  it('leaves a check that can be cancelled right after', () => {
    const fixture = checkFixture()
    const { context, db } = fixture
    const claim = startFirst(fixture)

    release(fixture, claim)
    expect(cancelForUser(context, 'bob', claim.checkId)).toBe('cancelled')
    expect(getCheck(db, claim.checkId)).toMatchObject({
      state: 'cancelled',
      startedAt: null,
      workerReturns: 1,
    })
    expect(release(fixture, claim)).toBe('not_running')
    expect(claimForWorker(context)?.checkId).not.toBe(claim.checkId)
  })
})

describe('released result of a run that had filed its proposal', () => {
  it('ends the check done with it and with what the worker reported', () => {
    const fixture = checkFixture()
    const { context, db, advance, logs } = fixture
    const claim = startFirst(fixture)
    const { id, tokenId } = getCheck(db, claim.checkId)!
    const proposal = insertTokenProposal(db, { tokenId: tokenId!, proposedBy: 'alice' })

    advance(HEARTBEAT_INTERVAL_MS)
    expect(release(fixture, claim, { usage: USAGE, durationMs: 29_000 })).toBe('ok')
    expect(getCheck(db, id)).toMatchObject({
      state: 'done',
      proposalId: proposal,
      error: null,
      usage: USAGE,
      durationMs: 29_000,
      workerReturns: 0,
      settings: { confirmed: true },
    })
    expect(logs.at(-2)).toContain(`check ${id} done (released by the worker)`)
    expect(readChecks(context).recent.map((check) => check.id)).toEqual([id])
    expect(recordHeartbeat(context, id, { phase: 'reporting', attempt: 1 })).toBe('not_running')
    expect(claimForWorker(context)?.checkId).not.toBe(id)
  })

  it('escalates an unsure one, the worker confirmed the settings', () => {
    const fixture = sonnetFixture()
    const claim = startFirst(fixture)
    const proposalId = propose(fixture, claim.checkId)

    release(fixture, claim)
    expect(listOpenChecks(fixture.db).map((check) => check.escalates)).toEqual([
      null,
      { checkId: claim.checkId, proposalId },
    ])
    expect(fixture.logs.at(-1)).toContain(`escalated from check ${claim.checkId}`)
  })

  it('replaces the proposal an escalated check re-checked, and files no second one', () => {
    const fixture = sonnetFixture()
    const { proposalId, escalated } = runUnsure(fixture)
    const claim = claimForWorker(fixture.context)!
    const second = propose(fixture, claim.checkId)

    expect(release(fixture, claim)).toBe('ok')
    expect(getCheck(fixture.db, escalated!.id)).toMatchObject({ state: 'done', proposalId: second })
    expect(getProposal(fixture.db, proposalId)).toMatchObject({
      state: 'superseded',
      resolution: 'replaced',
    })
    expect(() => propose(fixture, claim.checkId)).toThrow('access_ended')
    expect(listOpenChecks(fixture.db)).toEqual([])
    expect(listProposals(fixture.db)).toHaveLength(2)
  })
})

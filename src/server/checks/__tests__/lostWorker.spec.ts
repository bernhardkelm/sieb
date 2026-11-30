// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { HEARTBEAT_STALE_MS } from '#core/checkLimits.ts'
import { MINUTE_MS } from '#core/timeUnits.ts'
import { checkFixture, insertTokenProposal, REDIS } from '#server/checks/__tests__/checkFixtures.ts'
import {
  finish,
  propose,
  runUnsure,
  sonnetFixture,
} from '#server/checks/__tests__/escalationFixture.ts'
import { loseWorkers, startFirst } from '#server/checks/__tests__/workerReturnFixture.ts'
import { readChecks, readDetail } from '#server/checks/readChecks.ts'
import { readUsage } from '#server/checks/readUsage.ts'
import { cancelForUser } from '#server/checks/userCommands.ts'
import { claimForWorker, recordHeartbeat } from '#server/checks/workerCommands.ts'
import { touchRunningCheck } from '#server/db/checkHeartbeats.ts'
import { getCheck, listOpenChecks } from '#server/db/checkRepository.ts'
import { expireCheck } from '#server/db/expireChecks.ts'
import { getProposal, listProposals } from '#server/db/proposalRepository.ts'
import { readCheckMetrics } from '#server/db/readCheckMetrics.ts'

describe('a check whose worker is lost', () => {
  it('goes back to its place in the queue and is claimed again', () => {
    const fixture = checkFixture()
    const { context, db } = fixture
    const claim = startFirst(fixture)

    loseWorkers(fixture)
    expect(getCheck(db, claim.checkId)).toMatchObject({
      state: 'queued',
      tokenId: null,
      returnedTokenId: 1,
      workerReturns: 1,
      limitReturns: 0,
      error: null,
    })
    expect(readDetail(context, claim.checkId)?.position).toBe(1)
    expect(claimForWorker(context)).toMatchObject({ checkId: claim.checkId, attempt: 2 })
  })

  it('counts as lost when it also ran past its time', () => {
    const fixture = checkFixture({ timeoutSeconds: 60 })
    const claim = startFirst(fixture)

    fixture.advance(30 * MINUTE_MS)
    expect(readChecks(fixture.context).queued[0]).toMatchObject({ id: claim.checkId })
  })

  it('fails past its time while its worker still sends heartbeats', () => {
    const fixture = checkFixture({ timeoutSeconds: 60 })
    const claim = startFirst(fixture)

    insertTokenProposal(fixture.db, { tokenId: 1, proposedBy: 'alice' })
    fixture.advance(30 * MINUTE_MS)
    touchRunningCheck(
      fixture.db,
      claim.checkId,
      { phase: 'investigating', attempt: claim.attempt },
      fixture.context.clock(),
    )
    expect(readChecks(fixture.context).recent[0]).toMatchObject({
      id: claim.checkId,
      state: 'failed',
      error: 'Timed out: the check ran longer than 60 seconds.',
      workerReturns: 0,
    })
    expect(fixture.logs.some((line) => line.includes('failed (timeout)'))).toBe(true)
  })

  it('is returned once by any number of sweeps', () => {
    const fixture = checkFixture()
    const { id } = getCheck(fixture.db, startFirst(fixture).checkId)!

    loseWorkers(fixture)
    loseWorkers(fixture)
    expect(expireCheck(fixture.db, id, 1200, fixture.context.clock())).toBeNull()
    expect(getCheck(fixture.db, id)?.workerReturns).toBe(1)
  })
})

describe('a lost run that had filed its proposal', () => {
  it('ends done, counted until its last heartbeat', () => {
    const fixture = checkFixture()
    const { context, db, advance, logs } = fixture
    const { checkId } = startFirst(fixture)
    const proposal = insertTokenProposal(db, { tokenId: 1, proposedBy: 'alice' })

    advance(MINUTE_MS)
    recordHeartbeat(context, checkId, { phase: 'reporting', attempt: 1 })
    loseWorkers(fixture)

    expect(getCheck(db, checkId)).toMatchObject({
      state: 'done',
      proposalId: proposal,
      durationMs: MINUTE_MS,
      finishedAt: context.clock().toISOString(),
      error: null,
      workerReturns: 0,
      settings: { confirmed: false },
    })
    expect(logs.at(-2)).toContain(`check ${checkId} done (worker lost)`)
    expect(readDetail(context, checkId)?.durationMs).toBe(MINUTE_MS)
    expect(readCheckMetrics(db, true, context.clock())).toMatchObject({
      durationSecondsSum: 60,
      durationCount: 1,
    })
    expect(claimForWorker(context)?.checkId).not.toBe(checkId)
  })

  it('is not escalated, its settings are unconfirmed', () => {
    const fixture = sonnetFixture()
    const { checkId } = startFirst(fixture)

    propose(fixture, checkId)
    loseWorkers(fixture)
    expect(getCheck(fixture.db, checkId)?.state).toBe('done')
    expect(listOpenChecks(fixture.db).map((check) => check.escalates)).toEqual([null])
  })

  it('replaces the proposal an escalated check re-checked, and files no second one', () => {
    const fixture = sonnetFixture()
    const { proposalId, escalated } = runUnsure(fixture)
    const claim = claimForWorker(fixture.context)!
    const second = propose(fixture, claim.checkId, { confidence: 'high' })

    expect(claim.checkId).toBe(escalated?.id)
    loseWorkers(fixture)

    expect(getCheck(fixture.db, claim.checkId)).toMatchObject({ state: 'done', proposalId: second })
    expect(getProposal(fixture.db, proposalId)).toMatchObject({
      state: 'superseded',
      resolution: 'replaced',
    })
    expect(fixture.logs.at(-1)).toContain(`proposal ${proposalId} replaced by proposal ${second}`)
    expect(() => propose(fixture, claim.checkId, { confidence: 'high' })).toThrow('access_ended')
    expect(finish(fixture, claim)).toBe('not_running')
    expect(listOpenChecks(fixture.db)).toEqual([])
    expect(listProposals(fixture.db)).toHaveLength(2)
  })
})

describe('a check that cannot be taken back', () => {
  it('blocks neither the others nor the requests, and goes back once it can', () => {
    const fixture = checkFixture({ concurrency: 2 })
    const { context, db, logs } = fixture
    const broken = startFirst(fixture)
    const other = claimForWorker(context)!

    db.exec(`CREATE TRIGGER broken BEFORE DELETE ON api_tokens WHEN OLD.check_id = ${broken.checkId}
      BEGIN SELECT RAISE(ABORT, 'disk on fire'); END`)
    loseWorkers(fixture)

    expect(logs).toContain(
      `[sieb] check ${broken.checkId} timed out and could not be taken back: disk on fire (ERR_SQLITE_ERROR)`,
    )
    expect(getCheck(db, broken.checkId)).toMatchObject({
      state: 'running',
      tokenId: 1,
      returnedTokenId: null,
      workerReturns: 0,
    })
    expect(readChecks(context)).toMatchObject({
      running: [{ id: broken.checkId }],
      queued: [{ id: other.checkId, workerReturns: 1 }],
    })
    expect(readDetail(context, other.checkId)?.state).toBe('queued')
    expect(readUsage(context, 'UTC').windows).toBeDefined()
    expect(claimForWorker(context)).toMatchObject({
      checkId: other.checkId,
      imageRef: `${REDIS}:7.4`,
    })
    expect(finish(fixture, { ...other, attempt: 2 })).toBe('ok')
    expect(cancelForUser(context, 'bob', 9999)).toBe('not_found')

    db.exec('DROP TRIGGER broken')
    expect(claimForWorker(context)).toMatchObject({ checkId: broken.checkId, attempt: 2 })
    expect(getCheck(db, broken.checkId)?.workerReturns).toBe(1)
  })

  it('keeps the proposal it re-checked when the replacement fails with it', () => {
    const fixture = sonnetFixture()
    const { proposalId } = runUnsure(fixture)
    const claim = claimForWorker(fixture.context)!

    propose(fixture, claim.checkId, { confidence: 'high' })
    fixture.db.exec(`CREATE TRIGGER broken BEFORE UPDATE ON decision_proposals
      WHEN OLD.id = ${proposalId} BEGIN SELECT RAISE(ABORT, 'disk on fire'); END`)
    fixture.advance(HEARTBEAT_STALE_MS + 1)

    expect(readChecks(fixture.context).running.map(({ id }) => id)).toEqual([claim.checkId])
    expect(getProposal(fixture.db, proposalId)?.state).toBe('open')
    fixture.db.exec('DROP TRIGGER broken')
    expect(readChecks(fixture.context).running).toEqual([])
    expect(getProposal(fixture.db, proposalId)?.state).toBe('superseded')
  })
})

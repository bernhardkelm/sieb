// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { DAY_MS, HOUR_MS } from '#core/timeUnits.ts'
import { REDIS, type CheckFixture } from '#server/checks/__tests__/checkFixtures.ts'
import {
  finish,
  propose,
  reportOf,
  runUnsure,
  sonnetFixture,
} from '#server/checks/__tests__/escalationFixture.ts'
import { readChecks, readDetail } from '#server/checks/readChecks.ts'
import { cancelForUser, queueForUser } from '#server/checks/userCommands.ts'
import { claimForWorker, recordHeartbeat } from '#server/checks/workerCommands.ts'
import { touchRunningCheck } from '#server/db/checkHeartbeats.ts'
import { getCheck, listOpenChecks } from '#server/db/checkRepository.ts'
import { deleteOldChecks } from '#server/db/deleteOldChecks.ts'
import { escalateCheck } from '#server/db/escalateCheck.ts'
import { failChecksOf } from '#server/db/failChecksOf.ts'
import { getProposal, listProposals } from '#server/db/proposalRepository.ts'
import { rejectProposal } from '#server/db/rejectProposal.ts'

/**
 * Returns the state and resolution of a proposal.
 * @param {CheckFixture} fixture - Fixture
 * @param {number} id - Proposal id
 * @returns {[string, string | null]} - State and resolution
 */
const stateOf = ({ db }: CheckFixture, id: number): [string, string | null] => {
  const proposal = getProposal(db, id)!

  return [proposal.state, proposal.resolution]
}

describe('a check with an unsure result', () => {
  it('is queued once more with the escalation pair, for the same user', () => {
    const fixture = sonnetFixture()
    const { first, proposalId, escalated } = runUnsure(fixture)

    expect(escalated).toMatchObject({
      state: 'queued',
      requestedBy: 'alice',
      findingId: fixture.findings.nginx,
      escalates: { checkId: first, proposalId },
    })
    expect(readDetail(fixture.context, first)).toMatchObject({
      state: 'done',
      escalatedTo: escalated?.id,
      escalates: null,
    })
    expect(readChecks(fixture.context).queued[0]).toMatchObject({
      id: escalated?.id,
      escalates: { checkId: first, stored: true, proposalId },
    })
    expect(getProposal(fixture.db, proposalId)?.check).toEqual({
      id: first,
      stored: true,
      run: { tier: 'high', model: 'sonnet', effort: 'medium' },
      escalatedFrom: null,
      escalatedTo: escalated?.id,
    })
    expect(fixture.logs.at(-1)).toContain(
      `check ${escalated?.id} queued, escalated from check ${first} (proposal ${proposalId})`,
    )

    const claim = claimForWorker(fixture.context)!

    expect(claim).toMatchObject({
      checkId: escalated?.id,
      settings: { model: 'opus', effort: 'high' },
    })
    expect(readDetail(fixture.context, claim.checkId)?.tier).toBe('high')
  })

  it('gets the same prompt as the first run', () => {
    const fixture = sonnetFixture()

    queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    const first = claimForWorker(fixture.context)!

    propose(fixture, first.checkId)
    finish(fixture, first)

    const second = claimForWorker(fixture.context)!

    expect(second.prompt).toBe(first.prompt)
    expect(Object.keys(second).sort()).toEqual(Object.keys(first).sort())
  })

  it('is escalated when inconclusive, and when a limit came after its proposal', () => {
    expect(
      runUnsure(sonnetFixture(), {
        verdict: 'inconclusive',
        justification: null,
        confidence: 'high',
        missing: ['the runtime'],
      }).escalated,
    ).not.toBeNull()

    const fixture = sonnetFixture()
    const { escalated } = runUnsure(
      fixture,
      {},
      { status: 'limited', limit: { kind: 'session', resetsAt: null } },
    )

    expect(escalated?.state).toBe('queued')
    expect(claimForWorker(fixture.context)).toBeNull()
    fixture.advance(HOUR_MS)
    expect(claimForWorker(fixture.context)?.checkId).toBe(escalated?.id)
  })

  it.each([
    ['sure', { confidence: 'medium' as const }, {}],
    ['failed', {}, { status: 'failed' as const, error: 'turn limit' }],
    ['without a report', {}, { settings: null }],
  ])('is not escalated when %s', (_name, proposal, result) => {
    expect(runUnsure(sonnetFixture(), proposal, result).escalated).toBeNull()
  })

  it.each([
    [
      'runs on Opus with the effort of the worker',
      { choices: { default: { model: 'claude-opus-4-1' } } },
    ],
    ['leaves the model to the worker', { choices: { default: { effort: 'low' as const } } }],
    ['switched the escalation off', { escalation: { enabled: false } }],
  ])('is not escalated while sieb %s', (_name, fields) => {
    const settings =
      'choices' in fields ? fields : { choices: { default: { model: 'sonnet' } }, ...fields }

    expect(runUnsure(sonnetFixture(settings)).escalated).toBeNull()
  })

  it('is not escalated once somebody rejected its proposal', () => {
    const fixture = sonnetFixture()

    queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    const claim = claimForWorker(fixture.context)!
    const id = propose(fixture, claim.checkId)

    rejectProposal(fixture.db, id, 'no', 'bob', fixture.context.clock())
    finish(fixture, claim)
    expect(listOpenChecks(fixture.db)).toEqual([])
  })

  it('is not escalated without a proposal or when cancelled', () => {
    const fixture = sonnetFixture()

    queueForUser(fixture.context, 'alice', [fixture.findings.nginx, fixture.findings.redis])
    finish(fixture, claimForWorker(fixture.context)!)

    const second = claimForWorker(fixture.context)!

    propose(fixture, second.checkId, { imageRefs: [REDIS] })
    cancelForUser(fixture.context, 'alice', second.checkId)
    expect(listOpenChecks(fixture.db)).toEqual([])
  })
})

describe('the proposal of an escalated check', () => {
  it('replaces the first one when the check is done, not earlier', () => {
    const fixture = sonnetFixture()
    const { proposalId, escalated } = runUnsure(fixture)
    const claim = claimForWorker(fixture.context)!
    const second = propose(fixture, claim.checkId, { confidence: 'high' })

    expect(stateOf(fixture, proposalId)).toEqual(['open', null])
    expect(
      recordHeartbeat(fixture.context, claim.checkId, { phase: 'reporting', attempt: 1 }),
    ).toBe('ok')
    finish(fixture, claim)

    expect(getProposal(fixture.db, proposalId)).toMatchObject({
      state: 'superseded',
      resolution: 'replaced',
      resolvedBy: 'sieb',
    })
    expect(stateOf(fixture, second)).toEqual(['open', null])
    expect(getProposal(fixture.db, second)?.check).toMatchObject({
      id: escalated?.id,
      run: { tier: 'high', model: 'opus', effort: 'high' },
      escalatedFrom: escalated?.escalates?.checkId,
    })
    expect(fixture.logs.at(-1)).toContain(`proposal ${proposalId} replaced by proposal ${second}`)
  })

  it('never starts a second escalation, even on a non-Opus pair', () => {
    const fixture = sonnetFixture({
      choices: { default: { model: 'haiku' } },
      escalation: { model: 'sonnet' },
    })
    const { proposalId } = runUnsure(fixture)
    const claim = claimForWorker(fixture.context)!

    expect(claim.settings?.model).toBe('sonnet')
    propose(fixture, claim.checkId)
    finish(fixture, claim)
    expect(listOpenChecks(fixture.db)).toEqual([])
    expect(stateOf(fixture, proposalId)[0]).toBe('superseded')
  })

  it.each([
    ['files nothing', false, { status: 'done' as const }],
    ['fails after filing', true, { status: 'failed' as const, error: 'turn limit' }],
    ['fails before filing', false, { status: 'failed' as const, error: 'boom' }],
  ])('leaves the first one alone when the check %s', (_name, files, result) => {
    const fixture = sonnetFixture()
    const { proposalId } = runUnsure(fixture)
    const before = getProposal(fixture.db, proposalId)
    const claim = claimForWorker(fixture.context)!

    if (files) {
      propose(fixture, claim.checkId, { confidence: 'high' })
    }

    finish(fixture, claim, result)
    expect(getProposal(fixture.db, proposalId)).toEqual(before)
    expect(listOpenChecks(fixture.db)).toEqual([])
  })

  it('leaves the first one alone when the check is cancelled or runs past its time', () => {
    const ends = { cancel: 'cancelled', timeout: 'failed', requester: 'failed' }

    for (const [end, state] of Object.entries(ends)) {
      const fixture = sonnetFixture()
      const { proposalId } = runUnsure(fixture)
      const claim = claimForWorker(fixture.context)!

      propose(fixture, claim.checkId)

      if (end === 'cancel') {
        cancelForUser(fixture.context, 'bob', claim.checkId)
      } else if (end === 'timeout') {
        fixture.advance(HOUR_MS)
        touchRunningCheck(
          fixture.db,
          claim.checkId,
          { phase: 'investigating', attempt: claim.attempt },
          fixture.context.clock(),
        )
        readChecks(fixture.context)
      } else {
        failChecksOf(fixture.db, 'alice', 'gone', fixture.context.clock())
      }

      expect(getCheck(fixture.db, claim.checkId)?.state).toBe(state)
      expect(stateOf(fixture, proposalId)).toEqual(['open', null])
    }
  })
})

describe('an escalated check in the queue', () => {
  it('can be cancelled, and Retry queues an ordinary check', () => {
    const fixture = sonnetFixture()
    const { proposalId, escalated } = runUnsure(fixture)

    expect(cancelForUser(fixture.context, 'alice', escalated!.id)).toBe('cancelled')
    expect(stateOf(fixture, proposalId)).toEqual(['open', null])

    const { queued } = queueForUser(fixture.context, 'alice', [fixture.findings.nginx])

    expect(queued[0]).toMatchObject({ escalates: null })
    expect(claimForWorker(fixture.context)?.settings?.model).toBe('sonnet')
  })

  it('counts as the one open check of its finding', () => {
    const fixture = sonnetFixture()

    runUnsure(fixture)
    expect(queueForUser(fixture.context, 'bob', [fixture.findings.nginx]).skipped).toEqual([
      { findingId: fixture.findings.nginx, reason: 'already_open' },
    ])
  })

  it('takes the slot its first check freed, and none beyond the cap', () => {
    const fixture = sonnetFixture({ escalation: { enabled: false } })
    const { first } = runUnsure(fixture)
    const now = fixture.context.clock()

    fixture.db.exec('UPDATE check_settings SET escalation_enabled = 1')
    queueForUser(fixture.context, 'bob', [fixture.findings.redis])
    const check = getCheck(fixture.db, first)!

    expect(escalateCheck(fixture.db, check, now, 1)).toBeNull()
    expect(escalateCheck(fixture.db, check, now, 2)).not.toBeNull()
  })

  it('returns to the queue after a Claude limit and stays an escalation', () => {
    const fixture = sonnetFixture()
    const { first, proposalId, escalated } = runUnsure(fixture)

    finish(fixture, claimForWorker(fixture.context)!, {
      status: 'limited',
      limit: { kind: 'opus', resetsAt: null },
    })
    expect(getCheck(fixture.db, escalated!.id)).toMatchObject({
      state: 'queued',
      limitReturns: 1,
      escalates: { checkId: first, proposalId },
    })
    expect(fixture.db.prepare('SELECT tier, escalated_from FROM check_limit_hits').get()).toEqual({
      tier: 'high',
      escalated_from: first,
    })

    fixture.advance(HOUR_MS)
    const claim = claimForWorker(fixture.context)!

    expect(claim.settings).toMatchObject({ model: 'opus', effort: 'high' })
    propose(fixture, claim.checkId, { confidence: 'high' })
    finish(fixture, claim)
    expect(stateOf(fixture, proposalId)[0]).toBe('superseded')
  })

  it('still replaces the proposal once the retention deleted its first check', () => {
    const fixture = sonnetFixture()
    const { first, proposalId, escalated } = runUnsure(fixture)

    fixture.advance(40 * DAY_MS)
    deleteOldChecks(fixture.db, new Date(fixture.context.clock().getTime() - 30 * DAY_MS))
    expect(getCheck(fixture.db, first)).toBeNull()
    expect(readDetail(fixture.context, escalated!.id)?.escalates).toEqual({
      checkId: first,
      stored: false,
      proposalId,
    })

    const claim = claimForWorker(fixture.context)!

    propose(fixture, claim.checkId, { confidence: 'high' })
    finish(fixture, claim, { settings: reportOf(claim) })
    expect(stateOf(fixture, proposalId)[0]).toBe('superseded')
    expect(listProposals(fixture.db, { state: 'open' })).toHaveLength(1)
  })
})

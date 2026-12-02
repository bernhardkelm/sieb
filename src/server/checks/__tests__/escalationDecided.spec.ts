// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { buildModelInput } from '#core/__tests__/modelInput.ts'
import type { AcceptPlan } from '#core/proposalAccept.ts'
import { validateAcceptEdits } from '#core/proposalAcceptEdits.ts'
import { currentDecisionRefs } from '#core/proposalFreshness.ts'
import {
  NGINX,
  OTHER,
  OWN,
  REDIS,
  START,
  type CheckFixture,
} from '#server/checks/__tests__/checkFixtures.ts'
import {
  finish,
  propose,
  runUnsure,
  sonnetFixture,
} from '#server/checks/__tests__/escalationFixture.ts'
import { saveModels } from '#server/checks/checkSettingsCommands.ts'
import { readDetail } from '#server/checks/readChecks.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'
import { buildSnapshot } from '#server/db/__tests__/dbFixtures.ts'
import { acceptProposal } from '#server/db/acceptProposal.ts'
import { createDecision } from '#server/db/createDecision.ts'
import { listDecisionsByVuln } from '#server/db/decisionRepository.ts'
import { getProposal, resolveProposal } from '#server/db/proposalRepository.ts'
import { rejectProposal } from '#server/db/rejectProposal.ts'
import { revokeDecision } from '#server/db/revokeDecision.ts'
import { applySnapshot } from '#server/sync/applySnapshot.ts'
import { storePullProbe } from '#server/visibility/pullProbeRepository.ts'

/**
 * Accepts a proposal as a reviewer.
 * @param {CheckFixture} fixture - Fixture
 * @param {number} id - Proposal id
 * @returns {void}
 */
const accept = ({ db, context }: CheckFixture, id: number): void => {
  const proposal = getProposal(db, id)!
  const now = context.clock()
  const plan = validateAcceptEdits(proposal, undefined, now) as { ok: true; value: AcceptPlan }

  expect(
    acceptProposal(db, id, {
      expectedDecisionIds: currentDecisionRefs(proposal, listDecisionsByVuln(db, proposal.vulnId)),
      plan: plan.value,
      actor: 'bob',
      now,
    }).ok,
  ).toBe(true)
}

/**
 * Decides nginx without a proposal.
 * @param {CheckFixture} fixture - Fixture
 * @returns {number} - Decision id
 */
const decide = ({ db, context }: CheckFixture): number => {
  const result = createDecision(
    db,
    {
      vulnId: 'CVE-2025-1000',
      scope: 'image',
      imageRef: NGINX,
      status: 'accepted',
      justification: null,
      reason: 'Known',
      expiresAt: null,
      upstreamPending: false,
      waitingFor: null,
    },
    'bob',
    context.clock(),
  )

  return result.ok ? result.decision.id : 0
}

/**
 * Syncs without nginx, which resolves its finding.
 * @param {CheckFixture} fixture - Fixture
 * @returns {void}
 */
const resolveNginx = ({ db, context, advance }: CheckFixture): void => {
  advance(1000)
  applySnapshot(
    db,
    buildSnapshot([{ imageRef: REDIS }, { imageRef: OWN, owner: 'self' }, { imageRef: OTHER }]),
    context.clock(),
  )
}

describe('a decision before the escalated check is claimed', () => {
  it.each<[string, RegExp, (fixture: CheckFixture, proposalId: number) => void]>([
    ['accepted', /^Proposal #\d+ was accepted before/, (fixture, id) => accept(fixture, id)],
    [
      'rejected',
      /^Proposal #\d+ was rejected before/,
      ({ db, context }, id) => rejectProposal(db, id, 'no', 'bob', context.clock()),
    ],
    [
      'replaced',
      /^Proposal #\d+ was replaced before/,
      ({ db }, id) =>
        resolveProposal(db, id, {
          state: 'superseded',
          resolution: 'other_accepted',
          note: null,
          decisionIds: [],
          at: 't',
          by: 'bob',
        }),
    ],
    ['decided without it', /^The finding was decided before/, (fixture) => decide(fixture)],
    ['resolved', /^The finding was resolved before/, (fixture) => resolveNginx(fixture)],
    [
      'out of reach',
      /^The image is no longer public/,
      ({ db }) => {
        db.exec(`UPDATE findings SET image_ref = 'registry.example.org/team/nginx'
        WHERE image_ref = '${NGINX}'`)
        storePullProbe(
          db,
          'registry.example.org/team/nginx',
          { result: 'restricted', reason: null },
          START,
        )
      },
    ],
    [
      'no longer escalated',
      /^The escalation was switched off/,
      ({ context }) =>
        saveModels(
          context,
          'bob',
          buildModelInput({
            version: 2,
            choices: { default: { model: 'sonnet', effort: 'medium' } },
            escalation: { enabled: false },
          }),
        ),
    ],
  ])('cancels it when %s', (_name, reason, act) => {
    const fixture = sonnetFixture()
    const { proposalId, escalated } = runUnsure(fixture)

    act(fixture, proposalId)
    const before = getProposal(fixture.db, proposalId)

    expect(claimForWorker(fixture.context)).toBeNull()

    const detail = readDetail(fixture.context, escalated!.id)

    expect(detail).toMatchObject({ state: 'cancelled', error: null, startedAt: null })
    expect(detail?.cancelReason).toMatch(reason)
    expect(getProposal(fixture.db, proposalId)).toEqual(before)
    expect(fixture.logs.join('\n')).toContain(detail?.cancelReason)
  })

  it('names a dismissed inconclusive proposal as dismissed', () => {
    const fixture = sonnetFixture()
    const { proposalId, escalated } = runUnsure(fixture, {
      verdict: 'inconclusive',
      justification: null,
      missing: ['the runtime'],
    })

    rejectProposal(fixture.db, proposalId, 'no', 'bob', fixture.context.clock())
    claimForWorker(fixture.context)
    expect(readDetail(fixture.context, escalated!.id)?.cancelReason).toContain('was dismissed')
  })

  it('does not cancel it for a decision that was taken back', () => {
    const fixture = sonnetFixture()
    const { escalated } = runUnsure(fixture)

    revokeDecision(fixture.db, decide(fixture), 'bob', fixture.context.clock())
    expect(claimForWorker(fixture.context)?.checkId).toBe(escalated?.id)
  })
})

describe('a decision while the escalated check runs', () => {
  it('leaves a proposal it files afterwards open, beside the decision', () => {
    const fixture = sonnetFixture()
    const { proposalId } = runUnsure(fixture)
    const claim = claimForWorker(fixture.context)!

    accept(fixture, proposalId)
    const second = propose(fixture, claim.checkId, {
      verdict: 'needs_patch',
      justification: null,
      confidence: 'high',
    })

    finish(fixture, claim)
    expect(getProposal(fixture.db, proposalId)).toMatchObject({
      state: 'accepted',
      resolvedBy: 'bob',
    })
    expect(getProposal(fixture.db, second)).toMatchObject({
      state: 'open',
      basisDecisions: [{ decisionId: expect.any(Number) }],
    })
  })

  it('keeps a proposal it filed just before the first one was accepted', () => {
    const fixture = sonnetFixture()
    const { proposalId } = runUnsure(fixture)
    const claim = claimForWorker(fixture.context)!
    const second = propose(fixture, claim.checkId, { confidence: 'high' })

    accept(fixture, proposalId)
    finish(fixture, claim)
    expect(getProposal(fixture.db, proposalId)?.state).toBe('accepted')
    expect(getProposal(fixture.db, second)?.state).toBe('open')
  })

  it('supersedes the first one as usual when the second is accepted', () => {
    const fixture = sonnetFixture()
    const { proposalId } = runUnsure(fixture)
    const claim = claimForWorker(fixture.context)!
    const second = propose(fixture, claim.checkId, { confidence: 'high' })

    accept(fixture, second)
    finish(fixture, claim)
    expect(getProposal(fixture.db, proposalId)).toMatchObject({
      state: 'superseded',
      resolution: 'other_accepted',
    })
  })

  it('leaves both open when the finding was decided without a proposal', () => {
    const fixture = sonnetFixture()
    const { proposalId } = runUnsure(fixture)
    const claim = claimForWorker(fixture.context)!

    propose(fixture, claim.checkId, { confidence: 'high' })
    decide(fixture)
    finish(fixture, claim)
    expect(getProposal(fixture.db, proposalId)?.state).toBe('open')
  })

  it('leaves the first one open when a reviewer rejected the second', () => {
    const fixture = sonnetFixture()
    const { proposalId } = runUnsure(fixture)
    const claim = claimForWorker(fixture.context)!
    const second = propose(fixture, claim.checkId, { confidence: 'high' })

    rejectProposal(fixture.db, second, 'no', 'bob', fixture.context.clock())
    finish(fixture, claim)
    expect(getProposal(fixture.db, proposalId)?.state).toBe('open')
  })

  it('refuses a proposal once the finding is resolved', () => {
    const fixture = sonnetFixture()

    runUnsure(fixture)
    const claim = claimForWorker(fixture.context)!

    resolveNginx(fixture)
    expect(() => propose(fixture, claim.checkId)).toThrow('unknown_finding')
  })
})

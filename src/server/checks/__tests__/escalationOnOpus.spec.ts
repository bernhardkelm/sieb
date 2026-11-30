// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { buildInitialModels, buildModelInput } from '#core/__tests__/modelInput.ts'
import type { ReportedRunSettings } from '#core/checkRunSettings.ts'
import type { ModelSettingsInput } from '#core/checkSettings.ts'
import type { SourceInstance } from '#core/sourceSnapshot.ts'
import type { WorkerClaim } from '#core/workerProtocol.ts'
import { checkFixture, NGINX, type CheckFixture } from '#server/checks/__tests__/checkFixtures.ts'
import { finish, propose, reportOf, runUnsure } from '#server/checks/__tests__/escalationFixture.ts'
import { saveModels } from '#server/checks/checkSettingsCommands.ts'
import { queueForUser } from '#server/checks/userCommands.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'
import { buildSnapshot } from '#server/db/__tests__/dbFixtures.ts'
import { getCheck, listOpenChecks } from '#server/db/checkRepository.ts'
import { getProposal } from '#server/db/proposalRepository.ts'
import { applySnapshot } from '#server/sync/applySnapshot.ts'

const REST = { severity: 'Medium', exposure: 'internal' } as const
const REST_EFFORT = buildInitialModels().choices.rest.effort

/**
 * Opens a check fixture of a fresh install whose nginx finding has other facts.
 * @param {Partial<SourceInstance>} facts - Facts of the finding
 * @param {boolean} kev - Whether the finding is KEV listed
 * @returns {CheckFixture} - Fixture
 */
const freshFixture = (facts: Partial<SourceInstance> = REST, kev = false): CheckFixture => {
  const fixture = checkFixture()
  const snapshot = buildSnapshot([{ imageRef: NGINX, ...facts }], kev ? ['CVE-2025-1000'] : [])

  applySnapshot(fixture.db, snapshot, fixture.context.clock())
  return fixture
}

/**
 * Opens a fixture with a Rest finding and other model settings.
 * @param {ModelSettingsInput} input - Settings to save
 * @returns {CheckFixture} - Fixture
 */
const savedFixture = (input: ModelSettingsInput): CheckFixture => {
  const fixture = freshFixture()

  saveModels(fixture.context, 'alice', input)
  return fixture
}

/**
 * Starts a check of nginx and files an unsure proposal.
 * @param {CheckFixture} fixture - Fixture
 * @returns {WorkerClaim} - Claim of the running check
 */
const startUnsure = (fixture: CheckFixture): WorkerClaim => {
  queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
  const claim = claimForWorker(fixture.context)!

  propose(fixture, claim.checkId)
  return claim
}

describe('an unsure check of the Rest tier on a fresh install', () => {
  it('runs once more with the escalation pair, and the second proposal replaces the first', () => {
    const fixture = freshFixture()
    const first = startUnsure(fixture)

    expect(first.settings).toMatchObject({ model: 'opus', effort: REST_EFFORT })
    finish(fixture, first)

    const proposalId = getCheck(fixture.db, first.checkId)!.proposalId!
    const second = claimForWorker(fixture.context)!

    expect(second.settings).toMatchObject({ model: 'opus', effort: 'high' })
    expect(getCheck(fixture.db, second.checkId)).toMatchObject({
      requestedBy: 'alice',
      tier: 'rest',
      escalates: { checkId: first.checkId, proposalId },
    })

    const replacement = propose(fixture, second.checkId)

    expect(getProposal(fixture.db, proposalId)?.state).toBe('open')
    finish(fixture, second)
    expect(getProposal(fixture.db, proposalId)).toMatchObject({
      state: 'superseded',
      resolution: 'replaced',
      resolvedBy: 'sieb',
    })
    expect(getProposal(fixture.db, replacement)?.state).toBe('open')
    expect(listOpenChecks(fixture.db)).toEqual([])
  })

  it('runs once more when inconclusive', () => {
    const proposal = {
      verdict: 'inconclusive',
      justification: null,
      confidence: 'high',
      missing: ['the runtime'],
    } as const

    expect(
      runUnsure(freshFixture(), { ...proposal, missing: [...proposal.missing] }).escalated,
    ).not.toBeNull()
  })

  it('is left alone when sure', () => {
    expect(runUnsure(freshFixture(), { confidence: 'medium' }).escalated).toBeNull()
  })

  it('never starts a third run, even after the pair was raised', () => {
    const fixture = freshFixture()

    runUnsure(fixture)
    const second = claimForWorker(fixture.context)!

    propose(fixture, second.checkId)
    fixture.db.exec(`UPDATE check_settings SET escalation_effort = 'max'`)
    finish(fixture, second)
    expect(listOpenChecks(fixture.db)).toEqual([])
  })
})

describe('an unsure check on Opus is left alone', () => {
  it.each<[string, Partial<SourceInstance>, boolean]>([
    ['kev', REST, true],
    ['critical', { severity: 'Critical', exposure: 'internal' }, false],
    ['high', { severity: 'High', exposure: 'gated' }, false],
  ])('in the tier %s of a fresh install', (tier, facts, kev) => {
    const fixture = freshFixture(facts, kev)
    const { first, escalated } = runUnsure(fixture)

    expect(getCheck(fixture.db, first)?.tier).toBe(tier)
    expect(escalated).toBeNull()
  })

  it('while the escalation is switched off', () => {
    const fixture = savedFixture({
      ...buildInitialModels(),
      escalation: { enabled: false, model: 'opus', effort: 'high' },
    })

    expect(runUnsure(fixture).escalated).toBeNull()
  })

  it('while the escalation model is not Opus', () => {
    const fixture = savedFixture({
      ...buildInitialModels(),
      escalation: { enabled: true, model: 'sonnet', effort: 'max' },
    })

    expect(runUnsure(fixture).escalated).toBeNull()
  })

  it('with the effort of the worker', () => {
    const fixture = savedFixture(buildModelInput({ choices: { default: { model: 'opus' } } }))
    const claim = startUnsure(fixture)

    finish(fixture, claim, {
      settings: { ...reportOf(claim), effort: { value: 'low', source: 'worker' } },
    })
    expect(getCheck(fixture.db, claim.checkId)?.settings).toMatchObject({
      confirmed: true,
      effort: { value: 'low', source: 'worker' },
    })
    expect(listOpenChecks(fixture.db)).toEqual([])
  })

  it('with the model of the worker', () => {
    const fixture = savedFixture(buildModelInput({ choices: { rest: { effort: 'low' } } }))
    const claim = startUnsure(fixture)

    finish(fixture, claim, {
      settings: { ...reportOf(claim), model: { value: 'opus', source: 'worker' } },
    })
    expect(listOpenChecks(fixture.db)).toEqual([])
  })

  it('without a report of the worker', () => {
    expect(runUnsure(freshFixture(), {}, { settings: null }).escalated).toBeNull()
  })
})

describe('a forged report about a check on Opus', () => {
  const LOW = { value: 'low', source: 'sieb' } as const

  it.each<[string, ModelSettingsInput, (claim: WorkerClaim) => Partial<ReportedRunSettings>]>([
    [
      'a lower effort than sieb sent',
      buildInitialModels({ rest: { effort: 'high' } }),
      () => ({ effort: LOW }),
    ],
    [
      'an effort sieb never sent',
      buildModelInput({ choices: { default: { model: 'opus' } } }),
      () => ({ effort: LOW }),
    ],
    [
      'a model sieb never sent',
      buildModelInput({ choices: { rest: { effort: 'low' } } }),
      () => ({ model: { value: 'opus', source: 'sieb' } }),
    ],
    [
      'another source of the effort sieb sent',
      buildInitialModels(),
      (claim) => ({ effort: { value: claim.settings!.effort, source: 'worker' } }),
    ],
  ])('causes no run with %s', (_name, input, forge) => {
    const fixture = savedFixture(input)
    const claim = startUnsure(fixture)

    finish(fixture, claim, { settings: { ...reportOf(claim), ...forge(claim) } })
    expect(getCheck(fixture.db, claim.checkId)?.settings?.confirmed).toBe(false)
    expect(listOpenChecks(fixture.db)).toEqual([])
  })
})

// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { buildModelInput } from '#core/__tests__/modelInput.ts'
import type { SourceInstance } from '#core/sourceSnapshot.ts'
import {
  checkFixture,
  NGINX,
  REDIS,
  type CheckFixture,
} from '#server/checks/__tests__/checkFixtures.ts'
import { finish, sonnetFixture } from '#server/checks/__tests__/escalationFixture.ts'
import { saveModels } from '#server/checks/checkSettingsCommands.ts'
import { readChecks, readDetail } from '#server/checks/readChecks.ts'
import { cancelForUser, queueForUser } from '#server/checks/userCommands.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'
import { buildSnapshot } from '#server/db/__tests__/dbFixtures.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import { applySnapshot } from '#server/sync/applySnapshot.ts'

const TABLE = buildModelInput({
  choices: {
    default: { model: 'sonnet', effort: 'medium' },
    kev: { effort: 'xhigh', model: 'opus' },
    critical: { model: 'opus' },
    high: { effort: 'high' },
  },
})

/**
 * Syncs nginx and redis with other facts.
 * @param {CheckFixture} fixture - Fixture
 * @param {readonly Partial<SourceInstance>[]} rows - Instances
 * @param {string[]} kevIds - KEV listed ids
 * @returns {void}
 */
const sync = (
  { db, context }: CheckFixture,
  rows: readonly Partial<SourceInstance>[],
  kevIds: string[] = [],
): void => {
  applySnapshot(db, buildSnapshot(rows, kevIds), context.clock())
}

describe('claim by tier', () => {
  it.each([
    ['kev', { severity: 'Low', exposure: 'internal' }, true, 'opus', 'xhigh'],
    ['critical', { severity: 'Medium', exposure: 'public' }, false, 'opus', 'medium'],
    ['critical', { severity: 'Critical', exposure: 'internal' }, false, 'opus', 'medium'],
    ['high', { severity: 'High', exposure: 'gated' }, false, 'sonnet', 'high'],
    ['rest', { severity: 'Medium', exposure: 'internal' }, false, 'sonnet', 'medium'],
  ] as const)('sends the pair of %s for %o', (tier, facts, kev, model, effort) => {
    const fixture = checkFixture()

    saveModels(fixture.context, 'alice', TABLE)
    sync(fixture, [{ imageRef: NGINX, ...facts }], kev ? ['CVE-2025-1000'] : [])
    queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    const claim = claimForWorker(fixture.context)!

    expect(claim.settings).toEqual({ model, effort, webHosts: null })
    finish(fixture, claim)
    expect(readDetail(fixture.context, claim.checkId)).toMatchObject({
      tier,
      settings: { confirmed: true, model: { value: model }, effort: { value: effort } },
    })
    expect(readChecks(fixture.context).recent[0]).toMatchObject({ tier, escalates: null })
  })

  it.each([
    ['kev', 'xhigh', { severity: 'Low', exposure: 'internal' }, true],
    ['critical', 'high', { severity: 'Critical', exposure: 'internal' }, false],
    ['high', 'high', { severity: 'High', exposure: 'gated' }, false],
    ['rest', 'medium', { severity: 'Medium', exposure: 'internal' }, false],
  ] as const)('sends for %s opus with %s effort on a fresh install', (tier, effort, facts, kev) => {
    const fixture = checkFixture()

    sync(fixture, [{ imageRef: NGINX, ...facts }], kev ? ['CVE-2025-1000'] : [])
    queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    const claim = claimForWorker(fixture.context)!

    expect(claim.settings).toEqual({ model: 'opus', effort, webHosts: null })
    expect(getCheck(fixture.db, claim.checkId)?.tier).toBe(tier)
  })

  it('uses the facts at the claim, not at queueing, and the worst of all instances', () => {
    const fixture = checkFixture()

    saveModels(fixture.context, 'alice', TABLE)
    sync(fixture, [{ imageRef: NGINX, severity: 'Low', exposure: 'internal' }])
    queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    sync(fixture, [
      { imageRef: NGINX, severity: 'Low', exposure: 'internal' },
      { imageRef: NGINX, severity: 'Low', exposure: 'public', resourceName: 'edge' },
    ])

    expect(claimForWorker(fixture.context)?.settings?.model).toBe('opus')
  })

  it('sends the stored default for a tier that is open', () => {
    const fixture = checkFixture()

    queueForUser(fixture.context, 'alice', [fixture.findings.nginx, fixture.findings.redis])
    const first = claimForWorker(fixture.context)!

    expect(first.settings).toEqual({ model: 'opus', effort: 'high', webHosts: null })
    finish(fixture, first)
    saveModels(
      fixture.context,
      'alice',
      buildModelInput({ choices: { default: { model: 'haiku', effort: 'low' } } }),
    )
    expect(claimForWorker(fixture.context)?.settings).toMatchObject({
      model: 'haiku',
      effort: 'low',
    })
  })
})

describe('the stored tier', () => {
  it('is missing before the start and for a check cancelled in the queue', () => {
    const fixture = sonnetFixture()
    const { queued } = queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    const id = queued[0]!.id

    expect(queued[0]?.tier).toBeNull()
    cancelForUser(fixture.context, 'alice', id)
    expect(readDetail(fixture.context, id)).toMatchObject({ tier: null, cancelReason: null })
  })

  it('goes with the limit hit and is decided again when the check comes back', () => {
    const fixture = sonnetFixture()

    sync(fixture, [{ imageRef: NGINX, severity: 'Low', exposure: 'internal' }, { imageRef: REDIS }])
    queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    const claim = claimForWorker(fixture.context)!

    expect(getCheck(fixture.db, claim.checkId)?.tier).toBe('rest')
    finish(fixture, claim, { status: 'limited', limit: { kind: 'session', resetsAt: null } })
    expect(getCheck(fixture.db, claim.checkId)).toMatchObject({ state: 'queued', tier: null })
    expect(fixture.db.prepare('SELECT tier, escalated_from FROM check_limit_hits').get()).toEqual({
      tier: 'rest',
      escalated_from: null,
    })

    sync(fixture, [{ imageRef: NGINX, severity: 'Critical' }])
    fixture.advance(3600_000)
    claimForWorker(fixture.context)
    expect(getCheck(fixture.db, claim.checkId)?.tier).toBe('critical')
  })
})

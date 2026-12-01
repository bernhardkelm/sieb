import { describe, expect, it } from 'vitest'

import type { EffectiveDecision } from '#core/effectiveDecision.ts'
import { workKindOf } from '#core/openWork.ts'
import { computeOverviewStats } from '#core/overviewStats.ts'

import { buildBaseline, buildDecision, buildFinding, NOW } from './coreBuilders.ts'

const EXPIRED: EffectiveDecision = { state: 'expired', expiresAt: '2026-05-01T00:00:00.000Z' }
const PAST = '2026-05-01T00:00:00.000Z'

describe('workKindOf', () => {
  it('needs no work while a verdict is active', () => {
    expect(workKindOf(buildDecision({ status: 'accepted' }), { state: 'active' })).toBeNull()
    expect(workKindOf(buildDecision({ status: 'not_affected' }), { state: 'active' })).toBeNull()
  })

  it('keeps a planned fix in its series past its date', () => {
    const patch = buildDecision({ status: 'fix_planned' })
    const upstream = buildDecision({ status: 'fix_planned', upstreamPending: true })

    expect(workKindOf(patch, { state: 'fix_planned' })).toBe('patch')
    expect(workKindOf(patch, EXPIRED)).toBe('patch')
    expect(workKindOf(upstream, { state: 'fix_planned' })).toBe('upstream')
    expect(workKindOf(upstream, EXPIRED)).toBe('upstream')
  })

  it('counts the rest as undecided', () => {
    const plan = buildDecision({ status: 'fix_planned' })

    expect(workKindOf(null, null)).toBe('undecided')
    expect(workKindOf(buildDecision({ status: 'accepted' }), EXPIRED)).toBe('undecided')
    expect(workKindOf(plan, { state: 'revoked', revokedAt: PAST })).toBe('undecided')
    expect(
      workKindOf(plan, {
        state: 'reopened',
        reopenedAt: PAST,
        reason: 'kev_listed',
        imageRef: 'nginx',
      } as EffectiveDecision),
    ).toBe('undecided')
  })
})

describe('work counts of the overview stats', () => {
  it('split the open findings without an active verdict, each counted once', () => {
    const vulns = ['CVE-1', 'CVE-2', 'CVE-3', 'CVE-4', 'CVE-5', 'CVE-6', 'CVE-7', 'CVE-8']
    const findings = vulns.flatMap((vulnId, index) => [
      buildFinding({ id: index * 2 + 1, vulnId, imageRef: 'a', severity: 'High' }),
      buildFinding({ id: index * 2 + 2, vulnId, imageRef: 'b', severity: 'High' }),
    ])
    const all = { scope: 'all', imageRef: null } as const
    const decisions = [
      buildDecision({ id: 1, vulnId: 'CVE-1', ...all, status: 'fix_planned' }),
      buildDecision({ id: 2, vulnId: 'CVE-2', ...all, status: 'fix_planned', expiresAt: PAST }),
      buildDecision({
        id: 3,
        vulnId: 'CVE-3',
        imageRef: 'a',
        status: 'fix_planned',
        upstreamPending: true,
        waitingFor: 'x 1',
        expiresAt: PAST,
      }),
      buildDecision({ id: 4, vulnId: 'CVE-4', ...all, status: 'accepted' }),
      buildDecision({ id: 5, vulnId: 'CVE-5', ...all, status: 'accepted', expiresAt: PAST }),
      buildDecision({
        id: 6,
        vulnId: 'CVE-6',
        imageRef: 'a',
        status: 'fix_planned',
        revokedAt: PAST,
        revokedBy: 'dev',
      }),
      buildDecision({
        id: 7,
        vulnId: 'CVE-7',
        ...all,
        status: 'fix_planned',
        baselines: [buildBaseline({ imageRef: 'a', severity: 'Low' })],
      }),
    ]
    const stats = computeOverviewStats(findings, decisions, NOW)

    expect(stats.toPatch).toBe(4)
    expect(stats.waitingUpstream).toBe(1)
    expect(stats.reopened).toBe(1)
    expect(stats.accepted).toBe(2)
    expect(stats.toPatch + stats.waitingUpstream + stats.undecided).toBe(
      stats.open - stats.notAffected - stats.accepted,
    )
  })
})

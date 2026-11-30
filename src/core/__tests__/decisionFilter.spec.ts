import { describe, expect, it } from 'vitest'

import { isDecisionFilter, isExpiring, matchesDecisionFilter } from '#core/decisionFilter.ts'
import type { EffectiveDecision } from '#core/effectiveDecision.ts'

import { buildDecision, NOW } from './coreBuilders.ts'
import { DAY_MS } from '#core/timeUnits.ts'

/**
 * Builds an active decision view expiring after some days.
 * @param {number | null} days - Days until expiry, null for none
 * @returns {Parameters<typeof isExpiring>[0]} - Decision with state
 */
const activeIn = (days: number | null): Parameters<typeof isExpiring>[0] => ({
  decision: buildDecision({
    expiresAt: days === null ? null : new Date(NOW.getTime() + days * DAY_MS).toISOString(),
  }),
  effective: { state: 'active' },
})

const FIX_STATES: EffectiveDecision[] = [
  { state: 'fix_planned' },
  { state: 'expired', expiresAt: '2026-05-20T00:00:00.000Z' },
  {
    state: 'reopened',
    reopenedAt: null,
    reason: 'kev_listed',
    imageRef: 'index.docker.io/library/nginx',
    severity: 'High',
    kev: true,
    baselineSeverity: 'High',
    baselineKev: false,
  },
]

describe('decision filters', () => {
  it('treats active decisions expiring within 14 days as expiring', () => {
    expect(isExpiring(activeIn(14), NOW)).toBe(true)
    expect(isExpiring(activeIn(15), NOW)).toBe(false)
    expect(isExpiring(activeIn(null), NOW)).toBe(false)
    expect(isExpiring({ ...activeIn(3), effective: { state: 'fix_planned' } }, NOW)).toBe(false)
  })

  it('matches states and expiring', () => {
    expect(matchesDecisionFilter(activeIn(3), 'expiring', NOW)).toBe(true)
    expect(matchesDecisionFilter(activeIn(3), 'active', NOW)).toBe(true)
    expect(matchesDecisionFilter(activeIn(3), 'reopened', NOW)).toBe(false)
    expect(isDecisionFilter('fix_planned')).toBe(true)
    expect(isDecisionFilter('needs_action')).toBe(true)
    expect(isDecisionFilter('soon')).toBe(false)
  })

  it.each(FIX_STATES)('splits $state planned fixes by who has to act', (effective) => {
    const own = { decision: buildDecision({ status: 'fix_planned' }), effective }
    const waiting = {
      decision: buildDecision({ status: 'fix_planned', upstreamPending: true }),
      effective,
    }

    expect(matchesDecisionFilter(own, 'needs_action', NOW)).toBe(true)
    expect(matchesDecisionFilter(own, 'upstream_pending', NOW)).toBe(false)
    expect(matchesDecisionFilter(own, effective.state, NOW)).toBe(true)
    expect(matchesDecisionFilter(waiting, 'needs_action', NOW)).toBe(false)
    expect(matchesDecisionFilter(waiting, 'upstream_pending', NOW)).toBe(true)
  })

  it('needs no action on revoked planned fixes and other statuses', () => {
    const revoked: EffectiveDecision = { state: 'revoked', revokedAt: '2026-05-20T00:00:00.000Z' }
    const fix = buildDecision({ status: 'fix_planned' })

    expect(matchesDecisionFilter({ decision: fix, effective: revoked }, 'needs_action', NOW)).toBe(
      false,
    )
    expect(matchesDecisionFilter(activeIn(3), 'needs_action', NOW)).toBe(false)
  })
})

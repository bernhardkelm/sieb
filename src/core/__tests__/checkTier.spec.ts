import { describe, expect, it } from 'vitest'

import { buildSourceInstance } from '#core/__tests__/coreBuilders.ts'
import { CHECK_TIERS, tierOf, type CheckTier } from '#core/checkTier.ts'
import { EXPOSURES } from '#core/exposure.ts'
import { aggregateFinding } from '#core/findingAggregation.ts'
import { SEVERITIES } from '#core/severity.ts'

const ALL = [...EXPOSURES, null] as const

describe('tierOf', () => {
  it.each([
    [true, 'Critical', 'public', 'kev'],
    [true, 'Unknown', 'internal', 'kev'],
    [true, 'Low', null, 'kev'],
    [false, 'Critical', 'public', 'critical'],
    [false, 'Critical', 'gated', 'critical'],
    [false, 'Critical', 'internal', 'critical'],
    [false, 'Critical', null, 'critical'],
    [false, 'High', 'public', 'critical'],
    [false, 'Medium', 'public', 'critical'],
    [false, 'Low', 'public', 'critical'],
    [false, 'Unknown', 'public', 'critical'],
    [false, 'High', 'gated', 'high'],
    [false, 'High', 'internal', 'high'],
    [false, 'High', null, 'high'],
    [false, 'Medium', 'gated', 'rest'],
    [false, 'Medium', 'internal', 'rest'],
    [false, 'Medium', null, 'rest'],
    [false, 'Low', 'gated', 'rest'],
    [false, 'Low', 'internal', 'rest'],
    [false, 'Low', null, 'rest'],
    [false, 'Unknown', 'gated', 'rest'],
    [false, 'Unknown', 'internal', 'rest'],
    [false, 'Unknown', null, 'rest'],
  ] as const)('kev %s, %s, %s is %s', (kev, severity, exposure, tier) => {
    expect(tierOf({ kev, severity, exposure })).toBe(tier)
  })

  it('never lists a finding without KEV data as kev', () => {
    const tiers = SEVERITIES.flatMap((severity) =>
      ALL.map((exposure) => tierOf({ kev: false, severity, exposure })),
    )

    expect(new Set<CheckTier>(tiers)).toEqual(new Set(['critical', 'high', 'rest']))
  })

  it('of a finding is the highest tier of its instances', () => {
    const instances = SEVERITIES.flatMap((severity) =>
      ALL.map((exposure) => buildSourceInstance({ severity, exposure })),
    )

    for (const a of instances) {
      for (const b of instances) {
        const own = [a, b].map(({ severity, exposure }) =>
          CHECK_TIERS.indexOf(tierOf({ kev: false, severity, exposure })),
        )

        expect(tierOf(aggregateFinding([a, b], new Set()))).toBe(CHECK_TIERS[Math.min(...own)])
      }
    }
  })
})

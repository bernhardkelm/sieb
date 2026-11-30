import { describe, expect, it } from 'vitest'

import { buildCheck } from '@/__tests__/checkBuilders'
import { sortChecks } from '@/components/checks/checkSort'

describe('sortChecks', () => {
  it('sorts by tier, highest first and checks without one last', () => {
    const tiers = [null, 'rest', 'kev', 'high', 'critical'] as const
    const checks = tiers.map((tier, index) => buildCheck({ id: index + 1, tier }))
    const sorted = sortChecks(checks, { column: 'tier', direction: 'asc' })

    expect(sorted.map((check) => check.tier)).toEqual(['kev', 'critical', 'high', 'rest', null])
  })
})

import type { Exposure } from '#core/exposure.ts'
import type { Severity } from '#core/severity.ts'

/** Risk tiers of checks, highest first, every check belongs to exactly one */
export const CHECK_TIERS = ['kev', 'critical', 'high', 'rest'] as const

export type CheckTier = (typeof CHECK_TIERS)[number]

/** What decides the tier of a finding */
export interface TierFacts {
  kev: boolean
  severity: Severity
  exposure: Exposure | null // null without an exposure label
}

/**
 * Returns the tier of a finding, the first that matches. The fields of a finding are the highest
 * over all its instances, so this is also the highest tier any of them has on its own.
 * @param {TierFacts} facts - KEV listing, severity and exposure
 * @returns {CheckTier} - Tier
 */
export const tierOf = ({ kev, severity, exposure }: TierFacts): CheckTier => {
  if (kev) {
    return 'kev'
  }

  if (severity === 'Critical' || exposure === 'public') {
    return 'critical'
  }

  return severity === 'High' ? 'high' : 'rest'
}

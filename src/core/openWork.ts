import type { Decision } from '#core/decision.ts'
import type { EffectiveDecision } from '#core/effectiveDecision.ts'

/** Why an open finding still needs work: a fix to apply, an upstream release, a decision */
export const WORK_KINDS = ['patch', 'upstream', 'undecided'] as const

export type WorkKind = (typeof WORK_KINDS)[number]

type PlanFields = Pick<Decision, 'status' | 'upstreamPending'>

/**
 * Returns whether a decision plans a fix that still stands, also past its date: an expired plan
 * is overdue work, not an undecided finding.
 * @param {PlanFields} decision - Governing decision
 * @param {EffectiveDecision} effective - Its state
 * @returns {boolean} - True for a planned or expired fix_planned decision
 */
export const isStandingPlan = (decision: PlanFields, effective: EffectiveDecision): boolean =>
  decision.status === 'fix_planned' &&
  (effective.state === 'fix_planned' || effective.state === 'expired')

/**
 * Returns why an open finding still needs work.
 * @param {PlanFields | null} decision - Governing decision, null for none
 * @param {EffectiveDecision | null} effective - Its state, null for none
 * @returns {WorkKind | null} - Kind, null for an active not_affected or accepted decision
 */
export const workKindOf = (
  decision: PlanFields | null,
  effective: EffectiveDecision | null,
): WorkKind | null => {
  if (decision === null || effective === null) {
    return 'undecided'
  }

  if (effective.state === 'active') {
    return null
  }

  if (!isStandingPlan(decision, effective)) {
    return 'undecided'
  }

  return decision.upstreamPending ? 'upstream' : 'patch'
}

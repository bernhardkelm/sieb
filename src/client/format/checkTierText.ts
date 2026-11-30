import type { ModelTier } from '#core/checkSettings.ts'
import type { CheckTier } from '#core/checkTier.ts'

/** Names of the tiers */
export const TIER_LABELS: Record<CheckTier, string> = {
  kev: 'KEV',
  critical: 'Critical or public',
  high: 'High',
  rest: 'Rest',
}

/** Names of the tiers in a narrow column */
export const SHORT_TIER_LABELS: Record<CheckTier, string> = { ...TIER_LABELS, critical: 'Critical' }

/** Names of the tiers on the settings page, default included */
export const MODEL_TIER_LABELS: Record<ModelTier, string> = { default: 'Default', ...TIER_LABELS }

/** What each tier covers, the first one that matches wins */
export const MODEL_TIER_HINTS: Record<ModelTier, string> = {
  default: 'What a tier below leaves open.',
  kev: 'CVEs listed as known exploited.',
  critical: 'Critical severity, or any severity on a public workload.',
  high: 'High severity on a workload that is gated, internal or of unknown exposure.',
  rest: 'Medium, low and unknown severity on a workload that is not public.',
}

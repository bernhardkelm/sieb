import {
  CLAUDE_DEFAULT_EFFORT,
  ESCALATION_KEY,
  type UsageDimension,
  type UsageOutcome,
  type UsageTier,
  type UsageTotals,
  type UsageWindow,
} from '#core/checkUsage/overview.ts'
import { costText } from '@/format/checkResultText'
import { formatElapsed } from '@/format/checkText'
import { TIER_LABELS } from '@/format/checkTierText'
import { formatCount } from '@/format/count'

export const USAGE_WINDOW_LABELS: Record<UsageWindow, string> = {
  last5Hours: '5 hours',
  last7Days: '7 days',
  last30Days: '30 days',
}

export const USAGE_DIMENSION_LABELS: Record<UsageDimension, string> = {
  model: 'Model',
  effort: 'Effort',
  tier: 'Tier',
}

export const USAGE_OUTCOME_LABELS: Record<UsageOutcome, string> = {
  proposal: 'Proposal',
  unsure: 'Unsure',
  noProposal: 'No proposal',
  failed: 'Failed',
  cancelled: 'Cancelled',
}

export interface UsageField {
  label: string
  value: (totals: UsageTotals) => string
}

/**
 * Formats the summed cost estimate.
 * @param {UsageTotals} totals - Totals
 * @returns {string} - Text such as "$0.42", "none" when nothing reported one
 */
export const usageCostText = (totals: UsageTotals): string => costText(totals.costUsd) ?? 'none'

/**
 * Formats the average duration.
 * @param {UsageTotals} totals - Totals
 * @returns {string} - Text such as "3m 07s", "none" without a finished check
 */
export const usageAverageText = (totals: UsageTotals): string =>
  totals.averageDurationMs === null ? 'none' : formatElapsed(totals.averageDurationMs)

/** Rows of the window table */
export const USAGE_FIELDS: UsageField[] = [
  { label: 'Checks', value: ({ checks }) => formatCount(checks) },
  { label: 'Stopped by a limit', value: ({ stoppedRuns }) => formatCount(stoppedRuns) },
  { label: 'Input tokens', value: ({ inputTokens }) => formatCount(inputTokens) },
  { label: 'Output tokens', value: ({ outputTokens }) => formatCount(outputTokens) },
  { label: 'Cache tokens', value: ({ cacheTokens }) => formatCount(cacheTokens) },
  { label: 'Cost estimate', value: usageCostText },
  { label: 'Run time', value: ({ runtimeMs }) => formatElapsed(runtimeMs) },
  { label: 'Average duration', value: usageAverageText },
]

/**
 * Returns all tokens of totals.
 * @param {UsageTotals} totals - Totals
 * @returns {number} - Input, output and cache tokens
 */
export const allTokens = ({ inputTokens, outputTokens, cacheTokens }: UsageTotals): number =>
  inputTokens + outputTokens + cacheTokens

const TIER_GROUP_LABELS: Record<UsageTier, string> = {
  ...TIER_LABELS,
  [ESCALATION_KEY]: 'Escalation',
}

const GROUP_LABELS: Record<UsageDimension, Partial<Record<string, string>>> = {
  model: {},
  effort: { [CLAUDE_DEFAULT_EFFORT]: 'Claude Code default' },
  tier: TIER_GROUP_LABELS,
}

/**
 * Names a group of the split.
 * @param {UsageDimension} dimension - Dimension
 * @param {string | null} key - Value of the dimension, null when not recorded
 * @returns {string} - Label
 */
export const usageGroupLabel = (dimension: UsageDimension, key: string | null): string =>
  key === null ? 'not recorded' : (GROUP_LABELS[dimension][key] ?? key)

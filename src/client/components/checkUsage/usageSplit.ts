import {
  ESCALATION_KEY,
  USAGE_OUTCOMES,
  type UsageGroup,
  type UsageOutcome,
} from '#core/checkUsage/overview.ts'
import { formatCount } from '@/format/count'
import { formatShare } from '@/format/share'

/** Outcomes that have a share, a cancelled check never got one */
export const SHARED_OUTCOMES = USAGE_OUTCOMES.filter((outcome) => outcome !== 'cancelled')

/**
 * Returns the share of an outcome among the checks of a group that were not cancelled.
 * @param {UsageGroup} group - Group
 * @param {UsageOutcome} outcome - Outcome
 * @returns {number | null} - Share from 0 to 1, null without such a check
 */
export const outcomeShare = (group: UsageGroup, outcome: UsageOutcome): number | null => {
  const total = group.checks - group.outcomes.cancelled

  return total === 0 ? null : group.outcomes[outcome] / total
}

/**
 * Formats the share of an outcome with its count.
 * @param {UsageGroup} group - Group
 * @param {UsageOutcome} outcome - Outcome
 * @returns {string} - Text such as "62% (8)", "none" without a check
 */
export const outcomeText = (group: UsageGroup, outcome: UsageOutcome): string => {
  const share = outcomeShare(group, outcome)

  return share === null ? 'none' : `${formatShare(share)} (${formatCount(group.outcomes[outcome])})`
}

/**
 * Formats the share of the ended checks of a tier that were escalated, with its count.
 * @param {UsageGroup} group - Group of the tier split
 * @returns {string} - Text such as "20% (2)", "none" for the escalated checks and without a check
 */
export const escalatedText = ({ key, checks, escalated }: UsageGroup): string =>
  key === ESCALATION_KEY || checks === 0
    ? 'none'
    : `${formatShare(escalated / checks)} (${formatCount(escalated)})`

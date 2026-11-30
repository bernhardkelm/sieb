import { ESCALATION_KEY, type UsageGroup, type UsageOutcome } from '#core/checkUsage/overview.ts'
import { formatCount } from '@/format/count'
import { formatShare } from '@/format/share'

/**
 * Returns the share of an outcome among the checks of a group.
 * @param {UsageGroup} group - Group
 * @param {UsageOutcome} outcome - Outcome
 * @returns {number | null} - Share from 0 to 1, null without such a check
 */
export const outcomeShare = (group: UsageGroup, outcome: UsageOutcome): number | null =>
  group.checks === 0 ? null : group.outcomes[outcome] / group.checks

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
 * Formats the share of the checks of a tier that were escalated, with its count.
 * @param {UsageGroup} group - Group of the tier split
 * @returns {string} - Text such as "20% (2)", "none" for the escalated checks and without a check
 */
export const escalatedText = ({ key, checks, escalated }: UsageGroup): string =>
  key === ESCALATION_KEY || checks === 0
    ? 'none'
    : `${formatShare(escalated / checks)} (${formatCount(escalated)})`

import type { ProposalCheckRun } from '#core/proposalRecord.ts'
import { TIER_LABELS } from '@/format/checkTierText'

/**
 * Describes what the check behind a proposal ran with.
 * @param {ProposalCheckRun} run - Requested model and effort, and the tier
 * @returns {string} - Text such as "sonnet, medium effort, tier Rest", without what is not known
 */
export const checkRunText = ({ model, effort, tier }: ProposalCheckRun): string =>
  [
    model,
    effort === null ? null : `${effort} effort`,
    tier === null ? null : `tier ${TIER_LABELS[tier]}`,
  ]
    .filter((part) => part !== null)
    .join(', ')

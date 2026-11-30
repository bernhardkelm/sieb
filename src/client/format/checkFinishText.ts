import type { CheckView } from '#core/check.ts'
import { NO_FAILURE_REASON } from '@/format/checkText'
import { shortImageName } from '@/format/imageName'

export interface CheckFinishNotice {
  title: string
  description: string
  /** Proposal the check filed, null without one or for a failed check */
  proposalId: number | null
  failed: boolean
}

/**
 * Builds the toast for an escalated check of the user that ended.
 * @param {CheckView} check - Ended check
 * @param {number} first - Proposal it re-checked
 * @returns {CheckFinishNotice} - Notice that names the proposal that counts now
 */
const escalatedNotice = (check: CheckView, first: number): CheckFinishNotice => {
  if (check.state === 'failed') {
    return {
      title: `Re-check failed: ${check.vulnId}`,
      description: `${check.error ?? NO_FAILURE_REASON} Proposal #${first} is unchanged.`,
      proposalId: null,
      failed: true,
    }
  }

  const filed = check.state === 'done' ? check.proposalId : null
  const unchanged =
    check.state === 'cancelled'
      ? `Proposal #${first}, its re-check was cancelled`
      : `Proposal #${first}, its re-check filed no other`

  return {
    title: `Auto-check done: ${check.vulnId} · ${shortImageName(check.imageRef)}`,
    description:
      filed === null
        ? unchanged
        : `Proposal #${filed}, re-checked with a stronger model or more effort`,
    proposalId: filed ?? first,
    failed: false,
  }
}

/**
 * Builds the toast for an Auto-check of the user that ended.
 * @param {CheckView} check - Done or failed check, or a cancelled escalated one
 * @returns {CheckFinishNotice} - Title such as "Auto-check done: CVE-1 · nginx", detail and proposal
 */
export const checkFinishNotice = (check: CheckView): CheckFinishNotice => {
  if (check.escalates !== null) {
    return escalatedNotice(check, check.escalates.proposalId)
  }

  if (check.state === 'failed') {
    return {
      title: `Auto-check failed: ${check.vulnId}`,
      description: check.error ?? NO_FAILURE_REASON,
      proposalId: null,
      failed: true,
    }
  }

  return {
    title: `Auto-check done: ${check.vulnId} · ${shortImageName(check.imageRef)}`,
    description:
      check.proposalId === null ? 'Checked, no proposal' : `Proposal #${check.proposalId}`,
    proposalId: check.proposalId,
    failed: false,
  }
}

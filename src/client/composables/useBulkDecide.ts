import type { BulkDecisionResult } from '#core/decisionApiTypes.ts'
import { createBulkDecisions } from '@/api/decisionsApi'
import type { BulkRunOptions } from '@/api/proposalBulkApi'
import { bulkSkipSummary } from '@/components/decision/bulkSkipSummary'
import type { BulkTarget } from '@/components/decision/bulkTargets'
import type { DecisionFormValue } from '@/components/decision/decisionFormModel'
import { bulkDecisionRequest } from '@/components/decision/decisionRequests'
import { useDecisionSettle } from '@/composables/useDecisionSettle'
import { countOf } from '@/format/count'
import { STATUS_LABELS } from '@/format/labels'
import { notifySuccess } from '@/toast/toastManager'
import { rethrowWithNotice } from '@/toast/validationNotice'

/** Result of a bulk decision, stopped when shouldStop ended it before the last CVE */
export interface BulkDecideOutcome extends BulkDecisionResult {
  stopped: boolean
}

export type BulkDecide = (
  targets: BulkTarget[],
  value: DecisionFormValue,
  options?: BulkRunOptions,
) => Promise<BulkDecideOutcome>

/**
 * Returns the findings a target decides, every open image of a CVE counting as one.
 * @param {BulkTarget} target - CVE with its images
 * @returns {number} - Findings
 */
export const targetFindings = (target: BulkTarget): number =>
  target.imageRefs === 'all-open' ? 1 : target.imageRefs.length

/**
 * Creates image-scoped decisions for several CVEs, one request per CVE, reporting the findings
 * decided so far after each and stopping between CVEs once asked. The decisions created before
 * a failure or a stop are applied and their findings marked seen all the same.
 * @returns {BulkDecide} - Bulk decide command
 */
export const useBulkDecide = (): BulkDecide => {
  const { settle, markDecidedSeen } = useDecisionSettle()

  /**
   * Creates image-scoped decisions for several CVEs, one request per CVE.
   * @param {BulkTarget[]} targets - CVEs with their images
   * @param {DecisionFormValue} value - Form values, scope ignored
   * @param {BulkRunOptions} options - Progress in findings and stop check
   * @returns {Promise<BulkDecideOutcome>} - Created decisions and skipped images of the CVEs sent
   */
  const bulkDecide = async (
    targets: BulkTarget[],
    value: DecisionFormValue,
    { onProgress, shouldStop }: BulkRunOptions = {},
  ): Promise<BulkDecideOutcome> => {
    const total: BulkDecideOutcome = { created: [], skipped: [], stopped: false }
    const findings = targets.reduce((sum, target) => sum + targetFindings(target), 0)
    let done = 0

    try {
      for (const [index, target] of targets.entries()) {
        if (index > 0 && shouldStop?.() === true) {
          total.stopped = true
          break
        }

        const result = await createBulkDecisions(bulkDecisionRequest(target, value))

        total.created.push(...result.created)
        total.skipped.push(...result.skipped)
        done += targetFindings(target)
        onProgress?.(done, findings)
      }
    } catch (error) {
      if (total.created.length > 0) {
        settle(total.created)
        markDecidedSeen(total.created)
      }

      return rethrowWithNotice('Bulk decision incomplete', error)
    }

    const stopped = total.stopped
      ? `, stopped with ${countOf(findings - done, 'finding')} left`
      : ''

    settle(total.created)
    markDecidedSeen(total.created)
    notifySuccess(
      `${STATUS_LABELS[value.status]}: ${countOf(total.created.length, 'decision')}${stopped}`,
      bulkSkipSummary(total.skipped),
    )
    return total
  }

  return bulkDecide
}

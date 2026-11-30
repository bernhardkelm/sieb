import { computed, watch, type ComputedRef } from 'vue'

import type { CheckView } from '#core/check.ts'
import { useChecksStore } from '@/stores/checksStore'
import { useProposalReviewStore } from '@/stores/proposalReviewStore'

/**
 * Finds the queued or running check that re-checks a proposal with the escalation pair, and reloads
 * the reviewed proposal once it ended, which may have replaced it.
 * @param {() => number} proposalId - Reviewed proposal
 * @returns {ComputedRef<CheckView | null>} - Open escalated check, null without one
 */
export const useProposalRecheckNote = (proposalId: () => number): ComputedRef<CheckView | null> => {
  const checks = useChecksStore()
  const review = useProposalReviewStore()
  const open = computed(
    () => checks.open.find((check) => check.escalates?.proposalId === proposalId()) ?? null,
  )

  watch(
    () => ({ proposal: proposalId(), check: open.value?.id ?? null }),
    (now, before) => {
      if (now.proposal === before.proposal && before.check !== null && now.check === null) {
        void review.reload()
      }
    },
  )

  return open
}

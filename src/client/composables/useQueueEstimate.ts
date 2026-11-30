import { computed, type ComputedRef } from 'vue'

import { estimateQueue } from '#core/checkUsage/queueEta.ts'
import { useNow } from '@/composables/useNow'
import { queueEstimateText, type QueueEstimateText } from '@/format/queueEstimateText'
import { useCheckUsageStore } from '@/stores/checkUsageStore'
import { useChecksStore } from '@/stores/checksStore'

/**
 * Estimates when the queue is done, from the open checks of the poll and the usage overview. The
 * average duration is the one of the last 7 days, without a finished check there of the last 30.
 * @returns {ComputedRef<QueueEstimateText | null>} - Text, null while there is nothing to estimate from
 */
export const useQueueEstimate = (): ComputedRef<QueueEstimateText | null> => {
  const checks = useChecksStore()
  const usage = useCheckUsageStore()
  const now = useNow()

  return computed(() => {
    if (usage.overview === null) {
      return null
    }

    const { windows, limits } = usage.overview
    const averageDurationMs =
      windows.last7Days.averageDurationMs ?? windows.last30Days.averageDurationMs
    const eta = estimateQueue({
      now: now.value,
      running: checks.running,
      queued: checks.queued.length,
      concurrency: checks.concurrency,
      averageDurationMs,
      pause: checks.pause,
      capacity: limits.capacity,
      reset: limits.reset,
    })

    return eta === null || averageDurationMs === null
      ? null
      : queueEstimateText(eta, {
          openChecks: checks.open.length,
          concurrency: checks.concurrency,
          averageDurationMs,
          capacity: limits.capacity,
        })
  })
}

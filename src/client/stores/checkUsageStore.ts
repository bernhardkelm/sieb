import { defineStore } from 'pinia'
import { ref, shallowRef, watch } from 'vue'

import type { ChecksResponse } from '#core/check.ts'
import type { CheckUsageOverview } from '#core/checkUsage/overview.ts'
import { MINUTE_MS } from '#core/timeUnits.ts'
import { errorMessage } from '@/api/apiRequest'
import { fetchCheckUsage } from '@/api/checkUsageApi'
import { useChecksStore } from '@/stores/checksStore'
import { createHold } from '@/stores/hold'

/** Age at which a shown overview refetches without an event, its windows roll on */
export const CHECK_USAGE_MAX_AGE_MS = 10 * MINUTE_MS

/**
 * Names what the overview depends on in a checks answer: the check that ended last, the pause, and
 * the returns after a limit of the open checks, which also count a limit that started no pause.
 * @param {ChecksResponse | null} response - Checks answer
 * @returns {string | null} - Mark that moves with an ended check, a recorded limit or a changed pause, null before the first answer
 */
export const usageMark = (response: ChecksResponse | null): string | null => {
  if (response === null) {
    return null
  }

  const [ended] = response.recent
  const { pause, running, queued } = response
  const returns = [...running, ...queued].reduce((sum, check) => sum + check.limitReturns, 0)

  return [ended?.id, ended?.finishedAt, pause?.since, pause?.until, returns].join('|')
}

/**
 * Holds the usage overview of the Checks page with calendar days of the browser's time zone.
 * Fetched when shown, again when a check ends, a limit is recorded or the pause changes, and once
 * it is CHECK_USAGE_MAX_AGE_MS old, never with every checks poll. The newest request wins and a
 * failed refetch keeps the last answer.
 */
export const useCheckUsageStore = defineStore('checkUsage', () => {
  const checks = useChecksStore()

  const overview = shallowRef<CheckUsageOverview | null>(null)
  const error = ref<string | null>(null)
  let request = 0
  let requestedAt = 0

  /**
   * Fetches the overview.
   * @returns {Promise<void>} - Resolves when stored or the error recorded
   */
  const refresh = async (): Promise<void> => {
    const current = ++request

    requestedAt = Date.now()

    try {
      const next = await fetchCheckUsage(Intl.DateTimeFormat().resolvedOptions().timeZone)

      if (current === request) {
        overview.value = next
        error.value = null
      }
    } catch (failure) {
      if (current === request) {
        error.value = errorMessage(failure)
      }
    }
  }

  const shown = createHold(() => {
    void refresh()
  })

  watch(
    () => checks.response,
    (next, previous) => {
      if (!shown.held() || next?.enabled !== true) {
        return
      }

      const moved = previous !== null && usageMark(next) !== usageMark(previous)

      if (moved || Date.now() - requestedAt >= CHECK_USAGE_MAX_AGE_MS) {
        void refresh()
      }
    },
  )

  return { overview, error, refresh, show: shown.take }
})

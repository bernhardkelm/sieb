import { defineStore } from 'pinia'
import { ref, shallowRef, watch } from 'vue'

import type { CheckDetail } from '#core/check.ts'
import { ApiError } from '@/api/ApiError'
import { errorMessage } from '@/api/apiRequest'
import { fetchCheckDetail } from '@/api/checksApi'
import { isOpenCheck } from '@/components/checks/checkLookup'
import { useChecksStore } from '@/stores/checksStore'
import { useDataVersionStore } from '@/stores/dataVersionStore'

/**
 * Holds the detail of the check in the check panel. Reloads with every checks poll while the
 * check is open and whenever the data version moves; the shown detail stays until the new one
 * arrives, and only a check without one counts as loading. Answers of superseded requests are dropped.
 */
export const useCheckDetailStore = defineStore('checkDetail', () => {
  const dataVersion = useDataVersionStore()
  const checks = useChecksStore()

  const checkId = ref<number | null>(null)
  const detail = shallowRef<CheckDetail | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  const notFound = ref(false)
  let request = 0

  /**
   * Fetches the detail of a check; another check starts empty.
   * @param {number} id - Check id
   * @returns {Promise<void>} - Resolves when stored or the error recorded
   */
  const load = async (id: number): Promise<void> => {
    const current = ++request

    if (checkId.value !== id) {
      detail.value = null
      error.value = null
      notFound.value = false
    }

    checkId.value = id
    loading.value = detail.value === null

    try {
      const next = await fetchCheckDetail(id)

      if (current === request) {
        detail.value = next
        error.value = null
        notFound.value = false
      }
    } catch (failure) {
      if (current === request) {
        notFound.value = failure instanceof ApiError && failure.status === 404
        detail.value = notFound.value ? null : detail.value
        error.value = errorMessage(failure)
      }
    } finally {
      if (current === request) {
        loading.value = false
      }
    }
  }

  /**
   * Fetches the current check again.
   * @returns {Promise<void>} - Resolves when reloaded, at once without a check
   */
  const reload = async (): Promise<void> => {
    if (checkId.value !== null) {
      await load(checkId.value)
    }
  }

  /**
   * Forgets the check when the panel closes.
   * @returns {void}
   */
  const clear = (): void => {
    request += 1
    checkId.value = null
    detail.value = null
    error.value = null
    notFound.value = false
    loading.value = false
  }

  watch(
    () => checks.response,
    () => {
      if (detail.value !== null && isOpenCheck(detail.value)) {
        void reload()
      }
    },
  )

  watch(
    () => dataVersion.version,
    () => {
      void reload()
    },
  )

  return { checkId, detail, loading, error, notFound, load, reload, clear }
})

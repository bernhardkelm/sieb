import { defineStore } from 'pinia'
import { ref, shallowRef, watch } from 'vue'

import type { CheckView } from '#core/check.ts'
import { errorMessage } from '@/api/apiRequest'
import { fetchCheckHistory } from '@/api/checksApi'
import { connects, mergeRecent } from '@/stores/checkHistoryMerge'
import { useChecksStore } from '@/stores/checksStore'
import { useDataVersionStore } from '@/stores/dataVersionStore'

/**
 * Holds every ended check sieb keeps, newest first, in the compact shape of the list. Pages load
 * one after the other in the background, the first load shows each page as it arrives, a later
 * one replaces the list once complete. A check that ends joins from the checks poll, so a full
 * refetch only runs when the data version moves or the poll cannot connect to the loaded list.
 * The newest request wins and a failed refetch keeps the last list.
 */
export const useCheckHistoryStore = defineStore('checkHistory', () => {
  const dataVersion = useDataVersionStore()
  const checks = useChecksStore()

  const items = shallowRef<readonly CheckView[]>([])
  const loaded = ref(false)
  const complete = ref(false)
  const error = ref<string | null>(null)
  let request = 0
  let loading = false

  /**
   * Shows the pages loaded so far together with what the poll knows.
   * @param {readonly CheckView[]} rows - Loaded checks
   * @returns {void}
   */
  const show = (rows: readonly CheckView[]): void => {
    items.value = mergeRecent(rows, connects(rows, checks.recent) ? checks.recent : [])
    loaded.value = true
  }

  /**
   * Loads every page.
   * @param {number} current - Number of the request, a newer one stops this load
   * @returns {Promise<void>} - Resolves once the last page is stored or the load is superseded
   */
  const loadPages = async (current: number): Promise<void> => {
    const rows: CheckView[] = []
    let next: string | null = null

    do {
      const page = await fetchCheckHistory(next)

      if (current !== request) {
        return
      }

      rows.push(...page.checks)
      next = page.next

      if (!complete.value && next !== null && rows.length > items.value.length) {
        show([...rows])
      }
    } while (next !== null)

    show(rows)
    complete.value = true
    error.value = null
  }

  /**
   * Loads the whole history.
   * @returns {Promise<void>} - Resolves when stored or the error recorded
   */
  const refresh = async (): Promise<void> => {
    const current = ++request

    loading = true

    try {
      await loadPages(current)
    } catch (failure) {
      if (current === request) {
        error.value = errorMessage(failure)
      }
    } finally {
      if (current === request) {
        loading = false
      }
    }
  }

  /**
   * Loads the history unless it is complete or loading.
   * @returns {Promise<void>} - Resolves when loaded
   */
  const ensureLoaded = async (): Promise<void> => {
    if (!complete.value && !loading) {
      await refresh()
    }
  }

  watch(
    () => checks.recent,
    (recent) => {
      if (!loaded.value) {
        return
      }

      if (connects(items.value, recent)) {
        items.value = mergeRecent(items.value, recent)
      } else if (!loading) {
        void refresh()
      }
    },
  )

  watch(
    () => dataVersion.version,
    () => {
      if (loaded.value) {
        void refresh()
      }
    },
  )

  return { items, loaded, complete, error, refresh, ensureLoaded }
})

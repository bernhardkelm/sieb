import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'

import type { HomeAction } from '#core/homeApiTypes.ts'
import type { StatsResponse } from '#core/statsApiTypes.ts'
import { errorMessage } from '@/api/apiRequest'
import { fetchHome } from '@/api/homeApi'
import { fetchStats } from '@/api/statsApi'
import { useDataVersionStore } from '@/stores/dataVersionStore'

/**
 * Holds what only the Home view needs: the patch actions of the planned fixes and the stats of
 * the last 30 days, whatever range the sidebar shows. The newest request wins, a failed refetch
 * keeps the last answer, and loaded data refetches when the data version moves.
 */
export const useHomeStore = defineStore('home', () => {
  const dataVersion = useDataVersionStore()
  const actions = shallowRef<HomeAction[]>([])
  const stats = shallowRef<StatsResponse | null>(null)
  const loaded = ref(false)
  const error = ref<string | null>(null)
  let request = 0

  const actionByDecision = computed(
    () => new Map(actions.value.map(({ decisionId, action }) => [decisionId, action])),
  )

  /**
   * Fetches the actions and the stats.
   * @returns {Promise<void>} - Resolves when stored or the error recorded
   */
  const refresh = async (): Promise<void> => {
    const current = ++request

    try {
      const [home, nextStats] = await Promise.all([fetchHome(), fetchStats('30d')])

      if (current === request) {
        actions.value = home.actions
        stats.value = nextStats
        loaded.value = true
        error.value = null
      }
    } catch (failure) {
      if (current === request) {
        error.value = errorMessage(failure)
      }
    }
  }

  /**
   * Fetches the data unless loaded.
   * @returns {Promise<void>} - Resolves when loaded
   */
  const ensureLoaded = async (): Promise<void> => {
    if (!loaded.value) {
      await refresh()
    }
  }

  watch(
    () => dataVersion.version,
    () => {
      if (loaded.value) {
        void refresh()
      }
    },
  )

  return { stats, actionByDecision, loaded, error, refresh, ensureLoaded }
})

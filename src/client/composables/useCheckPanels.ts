import { computed, nextTick, type ComputedRef } from 'vue'
import { isNavigationFailure, useRoute, useRouter } from 'vue-router'

import { useCheckRoute } from '@/composables/useCheckRoute'
import { useFindingPanel } from '@/composables/useFindingPanel'
import type { CursorPanel } from '@/composables/useCursorPanel'
import { CHECK_PARAM, ROUTE_NAMES } from '@/router/routeNames'

export interface CheckPanels {
  /** Check panel as the list cursor drives it */
  panel: CursorPanel
  /** Check of the panel, null while it is closed */
  checkId: ComputedRef<number | null>
  open: (id: number) => Promise<boolean>
  /** Closes the check panel and returns focus */
  close: () => Promise<void>
  /** Closes the topmost panel, the finding panel before the check panel */
  closeTop: () => boolean
}

/**
 * Opens checks in the check panel at `/checks/<id>`, keeping filters and sort. Changes replace the
 * history entry, so moving through the list does not flood the back button. Closing returns focus
 * to the link of a running or queued check, else to the cursor row; focus a press outside the
 * panel put elsewhere stays there.
 * @param {() => Promise<void>} refocus - Focuses the cursor row
 * @returns {CheckPanels} - Open check and the panel actions
 */
export const useCheckPanels = (refocus: () => Promise<void>): CheckPanels => {
  const route = useRoute()
  const router = useRouter()
  const checkRoute = useCheckRoute()
  const { findingId, closeFinding } = useFindingPanel()

  const shownId = computed(() =>
    route.name === ROUTE_NAMES.CHECK ? String(route.params[CHECK_PARAM]) : null,
  )

  /**
   * Opens a check.
   * @param {number} id - Check id
   * @returns {Promise<boolean>} - Whether the navigation went through
   */
  const open = async (id: number): Promise<boolean> =>
    !isNavigationFailure(await router.replace(checkRoute(id)))

  /**
   * Closes the check panel, keeping the query, and moves focus back once it left with the panel.
   * @returns {Promise<void>} - Resolves once focused
   */
  const close = async (): Promise<void> => {
    const link = document.querySelector<HTMLElement>(
      `[data-check-link="${CSS.escape(shownId.value ?? '')}"]`,
    )

    await router.replace({ name: ROUTE_NAMES.CHECKS, query: route.query })
    await nextTick()

    if (document.activeElement !== null && document.activeElement !== document.body) {
      return
    }

    if (link?.isConnected) {
      link.focus()
    } else {
      await refocus()
    }
  }

  /**
   * Closes the finding panel when open, else the check panel.
   * @returns {boolean} - Whether a panel was open
   */
  const closeTop = (): boolean => {
    if (findingId.value !== null) {
      void closeFinding()
      return true
    }

    if (shownId.value !== null) {
      void close()
      return true
    }

    return false
  }

  return {
    panel: { shownId, open: (id) => open(Number(id)) },
    checkId: computed(() => (shownId.value === null ? null : Number(shownId.value))),
    open,
    close,
    closeTop,
  }
}

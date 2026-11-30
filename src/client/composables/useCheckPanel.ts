import { nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

import { useFindingPanel } from '@/composables/useFindingPanel'
import { usePanelDismiss } from '@/composables/usePanelDismiss'
import { shortcutScope } from '@/keyboard/keyboardTarget'
import { useCheckDetailStore } from '@/stores/checkDetailStore'

export interface CheckPanelControls {
  /** Panel element, bound with ref="panel" */
  panel: Ref<HTMLElement | null>
  onKeydown: (event: KeyboardEvent) => void
}

/**
 * Drives the check panel: loads the check whenever the id changes, focuses the panel when it opens
 * and keeps focus where it is while it follows the list cursor, closes on Escape and on a press
 * outside, and clears the detail store on unmount. A finding panel above it closes first.
 * @param {() => number} checkId - Shown check id
 * @param {() => void} close - Closes the panel
 * @returns {CheckPanelControls} - Panel ref and key handling
 */
export const useCheckPanel = (checkId: () => number, close: () => void): CheckPanelControls => {
  const store = useCheckDetailStore()
  const { findingId } = useFindingPanel()
  const panel = ref<HTMLElement | null>(null)

  usePanelDismiss(panel, close, () => findingId.value === null)

  /**
   * Closes the panel on Escape pressed inside it.
   * @param {KeyboardEvent} event - Keydown event
   * @returns {void}
   */
  const onKeydown = (event: KeyboardEvent): void => {
    if (
      event.key !== 'Escape' ||
      event.defaultPrevented ||
      findingId.value !== null ||
      shortcutScope(event.target) !== 'panel'
    ) {
      return
    }

    event.preventDefault()
    close()
  }

  watch(
    checkId,
    (id) => {
      void store.load(id)
    },
    { immediate: true },
  )

  onMounted(async () => {
    await nextTick()
    panel.value?.focus({ preventScroll: true })
  })

  onBeforeUnmount(() => {
    store.clear()
  })

  return { panel, onKeydown }
}

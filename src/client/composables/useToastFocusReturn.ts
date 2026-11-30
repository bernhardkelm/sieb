import { injectToastProviderContext } from 'reka-ui'
import { watch, type Ref } from 'vue'

/**
 * Hands keyboard focus to the toast viewport when its toast closes while others stay, such as a
 * focused toast the cap drops.
 * @param {Ref<HTMLElement | null>} item - Toast element
 * @param {() => boolean} open - Whether the toast is open
 * @returns {void}
 */
export const useToastFocusReturn = (item: Ref<HTMLElement | null>, open: () => boolean): void => {
  const { toastStore, viewport } = injectToastProviderContext()

  watch(open, (isOpen) => {
    const active = document.activeElement
    const holdsFocus = item.value?.contains(active) === true

    if (
      !isOpen &&
      holdsFocus &&
      active?.matches(':focus-visible') === true &&
      toastStore.toasts.value.some((toast) => toast.open)
    ) {
      viewport.value?.focus()
    }
  })
}

import { ref, watch, type Ref } from 'vue'

/**
 * Follows whether the pointer is over an element. Listens in the capture phase, so the state is
 * current for every other listener on the element.
 * @param {Ref<HTMLElement | undefined>} element - Element
 * @returns {Ref<boolean>} - Whether the pointer is over it
 */
export const usePointerOver = (element: Ref<HTMLElement | undefined>): Ref<boolean> => {
  const over = ref(false)

  watch(
    element,
    (target, _previous, onCleanup) => {
      const listeners = new AbortController()
      const options = { capture: true, signal: listeners.signal }

      target?.addEventListener(
        'pointermove',
        () => {
          over.value = true
        },
        options,
      )
      target?.addEventListener(
        'pointerleave',
        () => {
          over.value = false
        },
        options,
      )
      onCleanup(() => {
        listeners.abort()
      })
    },
    { immediate: true },
  )

  return over
}

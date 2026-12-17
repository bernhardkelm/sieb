import { onScopeDispose, readonly, ref, watch, type Ref } from 'vue'

import { TOAST_CLEARED_BARS, toastLift } from '@/toast/toastLift'

/**
 * Keeps the toasts clear of the bars at the bottom. Measures before every paint while toasts are
 * shown, since the bars also move with scrolling, animations and their own content.
 * @param {Readonly<Ref<HTMLElement | undefined>>} viewport - List that holds the toasts
 * @param {() => boolean} shown - Whether any toast is on screen
 * @returns {Readonly<Ref<number>>} - Distance from the bottom of the window in px
 */
export const useToastLift = (
  viewport: Readonly<Ref<HTMLElement | undefined>>,
  shown: () => boolean,
): Readonly<Ref<number>> => {
  const lift = ref(0)
  let frame = 0

  /**
   * Measures toasts and bars, then waits for the next frame.
   * @returns {void}
   */
  const follow = (): void => {
    frame = requestAnimationFrame(follow)

    if (viewport.value === undefined) {
      return
    }

    const { left, right, height } = viewport.value.getBoundingClientRect()
    const bars = [...document.querySelectorAll(TOAST_CLEARED_BARS)]

    lift.value = toastLift(
      { left, right, height },
      bars.map((bar) => bar.getBoundingClientRect()),
      window.innerHeight,
    )
  }

  watch(
    shown,
    (isShown) => {
      cancelAnimationFrame(frame)

      if (isShown) {
        frame = requestAnimationFrame(follow)
      } else {
        lift.value = 0
      }
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    cancelAnimationFrame(frame)
  })

  return readonly(lift)
}

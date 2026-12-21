import { injectToastProviderContext } from 'reka-ui'
import { onScopeDispose, ref, watch, type Ref } from 'vue'

import { usePointerOver } from '@/composables/usePointerOver'

// Reka's events on the viewport that stop and restart the close timers
const PAUSE_EVENT = 'toast.viewportPause'
const RESUME_EVENT = 'toast.viewportResume'

export interface ToastPause {
  /** Whether the close timers of all toasts stand still */
  paused: Ref<boolean>
  pause: () => void
  resume: () => void
}

/**
 * Follows the pause and resume events of the toasts, pauses them while the tab is hidden, also
 * before the first one arrives, and keeps Reka's own pause flag in step. Reka clears the flag on a
 * keyboard close while the other timers stay stopped, and when the last toast leaves, also in a
 * hidden tab, which would start the next one's timer there. It leaves the flag set when the last
 * toast closes under the pointer, which would stop the next toast for good.
 * @returns {ToastPause} - Pause state and the handlers of the toast events
 */
export const useToastPause = (): ToastPause => {
  const { isClosePausedRef, toastStore, viewport } = injectToastProviderContext()
  const paused = ref(false)
  const pointerOver = usePointerOver(viewport)

  /**
   * Returns whether any toast is open.
   * @returns {boolean} - Whether a toast is open
   */
  const hasOpen = (): boolean => toastStore.toasts.value.some((toast) => toast.open)

  /**
   * Returns whether the pointer or the focus keeps open toasts paused.
   * @returns {boolean} - Whether a toast is in use
   */
  const inUse = (): boolean =>
    hasOpen() && (pointerOver.value || viewport.value?.contains(document.activeElement) === true)

  /**
   * Stops or restarts all timers along with Reka's flag, a no-op when they already are, since a
   * second pause event would subtract the elapsed time twice.
   * @param {boolean} stopped - Whether the timers stand still
   * @returns {void}
   */
  const setPaused = (stopped: boolean): void => {
    if (paused.value === stopped) {
      return
    }

    viewport.value?.dispatchEvent(new CustomEvent(stopped ? PAUSE_EVENT : RESUME_EVENT))
    paused.value = stopped
    isClosePausedRef.value = stopped
  }

  /**
   * Pauses the toasts of a hidden tab and resumes them in a visible one unless they are in use.
   * @returns {void}
   */
  const followVisibility = (): void => {
    if (document.hidden) {
      setPaused(true)
    } else if (!inUse()) {
      setPaused(false)
    }
  }

  watch(
    isClosePausedRef,
    (flagged) => {
      if (flagged) {
        return
      }

      if (paused.value && (hasOpen() || document.hidden)) {
        isClosePausedRef.value = true
      } else if (document.hidden || pointerOver.value) {
        setPaused(true)
      }
    },
    { flush: 'sync' },
  )

  watch(
    toastStore.toasts,
    () => {
      if (!hasOpen()) {
        pointerOver.value = false
        paused.value = false
        isClosePausedRef.value = false
      }
    },
    { flush: 'sync' },
  )

  followVisibility()
  document.addEventListener('visibilitychange', followVisibility)
  onScopeDispose(() => {
    document.removeEventListener('visibilitychange', followVisibility)
  })

  return {
    paused,
    pause: () => {
      paused.value = true
    },
    resume: () => {
      paused.value = false
    },
  }
}

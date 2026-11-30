/** A signal that fires some time after another one */
export interface DelayedSignal {
  signal: AbortSignal
  dispose: () => void // drops the timer and the listener
}

/**
 * Creates a signal that fires a delay after another one, or after now when that one already fired.
 * Its timer does not keep the process alive.
 * @param {AbortSignal} source - Signal the delay starts with
 * @param {number} ms - Delay in milliseconds
 * @returns {DelayedSignal} - The delayed signal and its cleanup call
 */
export const delayedSignal = (source: AbortSignal, ms: number): DelayedSignal => {
  const controller = new AbortController()
  let timer: NodeJS.Timeout | undefined

  /**
   * Starts the delay.
   * @returns {void}
   */
  const start = (): void => {
    timer = setTimeout(() => controller.abort(), ms)
    timer.unref()
  }

  if (source.aborted) {
    start()
  } else {
    source.addEventListener('abort', start, { once: true })
  }

  return {
    signal: controller.signal,
    dispose: () => {
      source.removeEventListener('abort', start)
      clearTimeout(timer)
    },
  }
}

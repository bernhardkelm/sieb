/**
 * Waits for a delay, returning early when the signal fires.
 * @param {number} ms - Delay in milliseconds
 * @param {AbortSignal} signal - Signal that ends the wait
 * @returns {Promise<void>} - Resolves after the delay or with the signal, never rejects
 */
export const wait = async (ms: number, signal: AbortSignal): Promise<void> => {
  if (signal.aborted) {
    return
  }

  const { promise, resolve } = Promise.withResolvers<void>()
  const timer = setTimeout(resolve, ms)
  /**
   * Ends the wait.
   * @returns {void}
   */
  const onAbort = (): void => resolve()

  signal.addEventListener('abort', onAbort, { once: true })
  await promise
  signal.removeEventListener('abort', onAbort)
  clearTimeout(timer)
}

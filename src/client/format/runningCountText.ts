/**
 * Formats how many checks run for the heading of the running ones. One check at a time needs no
 * number, and more running than a lowered limit allows shows the plain number.
 * @param {number} running - Running checks
 * @param {number} concurrency - Checks that may run at once
 * @returns {string | null} - Text such as "2 of 3" or "2", null for none
 */
export const runningCountText = (running: number, concurrency: number): string | null => {
  if (running > concurrency) {
    return String(running)
  }

  return concurrency > 1 ? `${running} of ${concurrency}` : null
}

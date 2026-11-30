import type { FinishedRun } from '#checker/check/runCheck.ts'

/**
 * Builds the log line of a finished run, a released check reads as handed back.
 * @param {number} checkId - Check id
 * @param {FinishedRun} run - Result, whether sieb took it and why the check goes back
 * @returns {string} - Log line
 */
export const runLogLine = (checkId: number, run: FinishedRun): string => {
  const { result, handBack, delivered } = run
  const after = `after ${Math.round(result.durationMs / 1000)} s`

  if (handBack !== null) {
    const outcome = delivered ? 'handed back to sieb' : 'not handed back, sieb was not reached,'

    return `[sieb-checker] check ${checkId} ${outcome} ${after}: ${handBack.reason}`
  }

  return (
    `[sieb-checker] check ${checkId} ${result.status} ${after}` +
    (result.error ? `: ${result.error}` : '')
  )
}

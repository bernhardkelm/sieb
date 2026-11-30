import type { CheckContext } from '#server/checks/checkContext.ts'
import { expiryLogLines } from '#server/checks/workerReturnLogLines.ts'
import { expireCheck, listTimedOutChecks } from '#server/db/expireChecks.ts'
import { errorText } from '#server/logSafe.ts'

/**
 * Takes the running checks that timed out from their workers, one by one, and logs each of them:
 * back into the queue without heartbeats, failed past the total time. A check that cannot be taken
 * is logged and left for the next call, every caller goes on.
 * @param {CheckContext} context - Check context
 * @returns {void}
 */
export const expireAndLog = ({ db, clock, timeoutSeconds, log }: CheckContext): void => {
  const now = clock()

  for (const id of listTimedOutChecks(db, timeoutSeconds, now)) {
    try {
      const expired = expireCheck(db, id, timeoutSeconds, now)

      for (const line of expired === null ? [] : expiryLogLines(expired)) {
        log(line)
      }
    } catch (error) {
      log(`[sieb] check ${id} timed out and could not be taken back: ${errorText(error)}`)
    }
  }
}

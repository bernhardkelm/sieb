import type { ApiToken } from '#core/apiToken.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import type { EndedCheck } from '#server/db/endCheck.ts'
import type { StoppedRun } from '#server/db/stopRun.ts'
import { logSafe } from '#server/logSafe.ts'
import { tokenLogLine } from '#server/tokenLogLine.ts'

/**
 * Describes the target of a check for a log line.
 * @param {StoredCheck} check - Check
 * @returns {string} - Vulnerability and image
 */
export const targetText = (check: StoredCheck): string =>
  `${logSafe(check.vulnId)} in ${logSafe(check.imageRef)}`

/**
 * Builds the log line of a claimed check, without the token secret.
 * @param {StoredCheck} check - Started check
 * @param {ApiToken} token - Minted token
 * @returns {string} - Log line
 */
export const claimLogLine = (check: StoredCheck, token: ApiToken): string =>
  `[sieb] check ${check.id} claimed for ${logSafe(check.requestedBy)}: ${targetText(check)}, ` +
  `token ${token.id}`

/**
 * Builds the log line of an ended check, without the reply or the error text of the worker.
 * @param {StoredCheck} check - Ended check
 * @param {string} cause - What ended it, such as "result", "timeout" or "cancelled by alice"
 * @returns {string} - Log line
 */
export const endLogLine = (check: StoredCheck, cause: string): string => {
  const proposal = check.proposalId === null ? 'no proposal' : `proposal ${check.proposalId}`
  const reason = check.cancelReason ?? cause

  return `[sieb] check ${check.id} ${check.state} (${logSafe(reason)}): ${targetText(check)}, ${proposal}`
}

/**
 * Builds the log line of a deleted check token.
 * @param {ApiToken | null} token - Deleted token, null when it was already gone
 * @returns {string[]} - Log line, none without a token
 */
const deletedTokenLines = (token: ApiToken | null): string[] =>
  token === null ? [] : [tokenLogLine('deleted', token)]

/**
 * Builds the log lines of an ended check and its deleted token.
 * @param {EndedCheck} ended - Ended check and its token
 * @param {string} cause - What ended it
 * @returns {string[]} - Log lines
 */
export const endLogLines = (ended: EndedCheck, cause: string): string[] => [
  endLogLine(ended.check, cause),
  ...deletedTokenLines(ended.token),
]

/**
 * Builds the log lines of a run that stopped early: its check back in the queue or ended, and its
 * deleted token.
 * @param {StoppedRun} run - Stored check and its token
 * @param {string} cause - What stopped the run
 * @param {number} returns - Returns to the queue for that cause so far, this one included
 * @returns {string[]} - Log lines
 */
export const stopLogLines = (
  { check, token }: StoppedRun,
  cause: string,
  returns: number,
): string[] => [
  check.state === 'queued'
    ? `[sieb] check ${check.id} returned to the queue (${cause}, return ${returns}): ${targetText(check)}`
    : endLogLine(check, cause),
  ...deletedTokenLines(token),
]

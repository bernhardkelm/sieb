import type { CheckPause } from '#core/usageLimit.ts'
import { endLogLine, targetText } from '#server/checks/checkLogLines.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import type { LimitedCheck } from '#server/db/limitCheck.ts'
import { logSafe } from '#server/logSafe.ts'
import { tokenLogLine } from '#server/tokenLogLine.ts'

/**
 * Builds the log line of a check that went back into the queue.
 * @param {StoredCheck} check - Queued check
 * @returns {string} - Log line
 */
const returnLogLine = (check: StoredCheck): string =>
  `[sieb] check ${check.id} returned to the queue (Claude limit, return ${check.limitReturns}): ${targetText(check)}`

/**
 * Builds the log lines of a limited result: the check, its deleted token and the pause.
 * @param {LimitedCheck} limited - Stored check, token and pause
 * @returns {string[]} - Log lines
 */
export const limitLogLines = ({ check, token, pause }: LimitedCheck): string[] => [
  check.state === 'queued' ? returnLogLine(check) : endLogLine(check, 'Claude limit'),
  ...(token === null ? [] : [tokenLogLine('deleted', token)]),
  `[sieb] checks paused until ${pause.until} (Claude limit ${pause.limit}, ` +
    `${pause.estimated ? 'estimated' : 'reset time reported'})`,
]

/**
 * Builds the log line of a pause somebody ended.
 * @param {CheckPause} pause - Ended pause
 * @param {string} actor - Who ended it
 * @returns {string} - Log line
 */
export const resumeLogLine = (pause: CheckPause, actor: string): string =>
  `[sieb] checks resumed: by=${JSON.stringify(logSafe(actor))}, Claude limit pause until ${pause.until} cleared`

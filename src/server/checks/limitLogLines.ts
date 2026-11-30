import type { CheckPause } from '#core/usageLimit.ts'
import { stopLogLines } from '#server/checks/checkLogLines.ts'
import type { LimitedCheck } from '#server/db/limitCheck.ts'
import { logSafe } from '#server/logSafe.ts'

/**
 * Builds the log line of the pause a limited result started, or of the earlier limit it repeats.
 * @param {LimitedCheck} limited - Stored check, limit and pause
 * @returns {string} - Log line
 */
const pauseLogLine = ({ check, limit, pause }: LimitedCheck): string =>
  pause === null
    ? `[sieb] check ${check.id} repeated an earlier Claude limit (${limit}), no new pause`
    : `[sieb] checks paused until ${pause.until} (Claude limit ${pause.limit}, ` +
      `${pause.estimated ? 'estimated' : 'reset time reported'})`

/**
 * Builds the log lines of a limited result: the check, its deleted token and the pause.
 * @param {LimitedCheck} limited - Stored check, token, limit and pause
 * @returns {string[]} - Log lines
 */
export const limitLogLines = (limited: LimitedCheck): string[] => [
  ...stopLogLines(limited, 'Claude limit', limited.check.limitReturns),
  pauseLogLine(limited),
]

/**
 * Builds the log line of a pause somebody ended.
 * @param {CheckPause} pause - Ended pause
 * @param {string} actor - Who ended it
 * @returns {string} - Log line
 */
export const resumeLogLine = (pause: CheckPause, actor: string): string =>
  `[sieb] checks resumed: by=${JSON.stringify(logSafe(actor))}, Claude limit pause until ${pause.until} cleared`

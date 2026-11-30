import { stopLogLines } from '#server/checks/checkLogLines.ts'
import { followUpLogLines } from '#server/checks/escalationLogLines.ts'
import type { ExpiredCheck } from '#server/db/expireChecks.ts'
import type { StoppedRun } from '#server/db/stopRun.ts'

const EXPIRY_CAUSES: Record<ExpiredCheck['kind'], string> = {
  lost: 'worker lost',
  timed_out: 'timeout',
}

/**
 * Builds the log lines of a check its worker handed back.
 * @param {StoppedRun} run - Stored check and its deleted token
 * @returns {string[]} - Log lines
 */
export const releaseLogLines = (run: StoppedRun): string[] =>
  stopLogLines(run, 'released by the worker', run.check.workerReturns)

/**
 * Builds the log lines of a check whose run timed out, and of what followed it.
 * @param {ExpiredCheck} expired - Stored check, its deleted token and what followed
 * @returns {string[]} - Log lines
 */
export const expiryLogLines = ({ kind, followUp, ...run }: ExpiredCheck): string[] => [
  ...stopLogLines(run, EXPIRY_CAUSES[kind], run.check.workerReturns),
  ...followUpLogLines(run.check, followUp),
]

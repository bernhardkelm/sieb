import { targetText } from '#server/checks/checkLogLines.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import type { CheckFollowUp } from '#server/db/followUpCheck.ts'
import type { ReplacedProposal } from '#server/db/replaceEscalated.ts'

/**
 * Builds the log line of a queued escalated check.
 * @param {StoredCheck} check - Escalated check
 * @returns {string} - Log line
 */
const escalatedLogLine = (check: StoredCheck): string =>
  `[sieb] check ${check.id} queued, escalated from check ${check.escalates?.checkId} ` +
  `(proposal ${check.escalates?.proposalId}): ${targetText(check)}`

/**
 * Builds the log line of a proposal an escalated check replaced.
 * @param {StoredCheck} check - Escalated check
 * @param {ReplacedProposal} replaced - Replaced proposal and the one in its place
 * @returns {string} - Log line
 */
const replacedLogLine = (check: StoredCheck, replaced: ReplacedProposal): string =>
  `[sieb] proposal ${replaced.proposalId} replaced by proposal ${replaced.replacedBy} ` +
  `of escalated check ${check.id}: ${targetText(check)}`

/**
 * Builds the log lines of what followed the end of a check.
 * @param {StoredCheck} check - Check whose run is over
 * @param {CheckFollowUp} followUp - Replaced proposal and queued escalated check
 * @returns {string[]} - Log lines, none when nothing followed
 */
export const followUpLogLines = (
  check: StoredCheck,
  { replaced, escalated }: CheckFollowUp,
): string[] => [
  ...(replaced === null ? [] : [replacedLogLine(check, replaced)]),
  ...(escalated === null ? [] : [escalatedLogLine(escalated)]),
]

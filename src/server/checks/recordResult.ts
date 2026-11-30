import type { WorkerResult } from '#core/workerProtocol.ts'
import { checkedImagesOf } from '#core/checkPull.ts'
import { agreedSettings } from '#server/checks/agreedSettings.ts'
import type { CheckContext } from '#server/checks/checkContext.ts'
import { endLogLines } from '#server/checks/checkLogLines.ts'
import { escalatedLogLine, replacedLogLine } from '#server/checks/escalationLogLines.ts'
import { limitLogLines } from '#server/checks/limitLogLines.ts'
import { expireAndLog } from '#server/checks/readChecks.ts'
import type { WorkerUpdate } from '#server/checks/workerCommands.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { endCheck, type CheckOutcome } from '#server/db/endCheck.ts'
import { escalateCheck } from '#server/db/escalateCheck.ts'
import { inTransaction } from '#server/db/inTransaction.ts'
import { listInstances } from '#server/db/instanceRepository.ts'
import { limitCheck } from '#server/db/limitCheck.ts'
import { replaceEscalated } from '#server/db/replaceEscalated.ts'

/**
 * Maps a result to the outcome of the check. The exported digests get the tags the finding's
 * instances name for them.
 * @param {CheckContext} context - Check context
 * @param {StoredCheck} check - Running check
 * @param {WorkerResult} result - Validated result
 * @returns {CheckOutcome} - Outcome, done for a limited result
 */
const outcomeOf = (
  context: CheckContext,
  check: StoredCheck,
  result: WorkerResult,
): CheckOutcome => {
  const digests = result.pulledDigests ?? (result.pulledDigest ? [result.pulledDigest] : [])

  return {
    state: result.status === 'failed' ? 'failed' : 'done',
    error: result.error,
    durationMs: result.durationMs,
    usage: result.usage,
    reply: result.reply,
    pulledDigest: result.pulledDigest ?? null,
    pulledImages: checkedImagesOf(digests, listInstances(context.db, check.findingId)),
    source: result.source ?? null,
    settings: agreedSettings(context, check, result.settings ?? null),
  }
}

/**
 * Ends a running check, or puts it back into the queue for a limited result.
 * @param {CheckContext} context - Check context
 * @param {StoredCheck} check - Running check
 * @param {WorkerResult} result - Validated result
 * @returns {{ check: StoredCheck; lines: string[] } | null} - Stored check with its log lines, null when it no longer ran
 */
const endRun = (
  context: CheckContext,
  check: StoredCheck,
  result: WorkerResult,
): { check: StoredCheck; lines: string[] } | null => {
  const outcome = outcomeOf(context, check, result)

  if (result.status === 'limited') {
    const limit = result.limit ?? { kind: 'usage', resetsAt: null }
    const limited = limitCheck(context.db, check, limit, outcome, context.clock())

    return limited === null ? null : { check: limited.check, lines: limitLogLines(limited) }
  }

  const ended = endCheck(context.db, check, outcome, context.clock())

  return ended === null ? null : { check: ended.check, lines: endLogLines(ended, 'result') }
}

/**
 * Stores the result of a running check in one transaction. A done check then replaces the proposal
 * it re-checked, or is escalated itself.
 * @param {CheckContext} context - Check context
 * @param {StoredCheck} check - Running check
 * @param {WorkerResult} result - Validated result
 * @returns {string[] | null} - Log lines, null when the check no longer ran
 */
const storeResult = (
  context: CheckContext,
  check: StoredCheck,
  result: WorkerResult,
): string[] | null =>
  inTransaction(context.db, () => {
    const run = endRun(context, check, result)

    if (run === null) {
      return null
    }

    const replaced = replaceEscalated(context.db, run.check, context.clock())
    const escalated = escalateCheck(context.db, run.check, context.clock())

    return [
      ...run.lines,
      ...(replaced === null ? [] : [replacedLogLine(run.check, replaced)]),
      ...(escalated === null ? [] : [escalatedLogLine(escalated)]),
    ]
  })

/**
 * Ends a running check with the worker's result, links the proposal its token filed and deletes the
 * token, or puts it back into the queue when a Claude limit stopped it. A result that names another
 * attempt than the running one repeats the result of an earlier run.
 * @param {CheckContext} context - Check context
 * @param {number} id - Check id
 * @param {WorkerResult} result - Validated result
 * @returns {WorkerUpdate} - ok, not_found for an unknown check, not_running once it ended or went back into the queue
 */
export const recordResult = (
  context: CheckContext,
  id: number,
  result: WorkerResult,
): WorkerUpdate => {
  expireAndLog(context)

  const check = getCheck(context.db, id)

  if (check === null) {
    return 'not_found'
  }

  const current = (result.attempt ?? check.limitReturns) === check.limitReturns
  const lines = check.state === 'running' && current ? storeResult(context, check, result) : null

  if (lines === null) {
    return 'not_running'
  }

  for (const line of lines) {
    context.log(line)
  }

  return 'ok'
}

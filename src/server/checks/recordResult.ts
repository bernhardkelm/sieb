import type { WorkerResult } from '#core/workerProtocol.ts'
import { checkedImagesOf } from '#core/checkPull.ts'
import { agreedSettings } from '#server/checks/agreedSettings.ts'
import type { CheckContext } from '#server/checks/checkContext.ts'
import { endLogLines } from '#server/checks/checkLogLines.ts'
import { followUpLogLines } from '#server/checks/escalationLogLines.ts'
import { expireAndLog } from '#server/checks/expireAndLog.ts'
import { limitLogLines } from '#server/checks/limitLogLines.ts'
import type { WorkerUpdate } from '#server/checks/workerCommands.ts'
import { releaseLogLines } from '#server/checks/workerReturnLogLines.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { endCheck, type CheckOutcome } from '#server/db/endCheck.ts'
import { followUpCheck } from '#server/db/followUpCheck.ts'
import { inTransaction } from '#server/db/inTransaction.ts'
import { listInstances } from '#server/db/instanceRepository.ts'
import { limitCheck } from '#server/db/limitCheck.ts'
import { returnCheck } from '#server/db/returnCheck.ts'

/** A check whose run is over, with the log lines of its end */
interface EndedRun {
  check: StoredCheck
  lines: string[]
}

/**
 * Maps a result to the outcome of the check. The exported digests get the tags the finding's
 * instances name for them.
 * @param {CheckContext} context - Check context
 * @param {StoredCheck} check - Running check
 * @param {WorkerResult} result - Validated result
 * @returns {CheckOutcome} - Outcome, done for a limited or released result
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
 * Ends a running check, or puts it back into the queue for a limited or released result.
 * @param {CheckContext} context - Check context
 * @param {StoredCheck} check - Running check
 * @param {WorkerResult} result - Validated result
 * @returns {EndedRun | null} - Stored check with its log lines, null when it no longer ran
 */
const endRun = (
  context: CheckContext,
  check: StoredCheck,
  result: WorkerResult,
): EndedRun | null => {
  const outcome = outcomeOf(context, check, result)
  const now = context.clock()

  if (result.status === 'limited') {
    const limit = result.limit ?? { kind: 'usage', resetsAt: null }
    const limited = limitCheck(context.db, check, limit, outcome, now)

    return limited === null ? null : { check: limited.check, lines: limitLogLines(limited) }
  }

  if (result.status === 'released') {
    const released = returnCheck(context.db, check, outcome, now)

    return released === null ? null : { check: released.check, lines: releaseLogLines(released) }
  }

  const ended = endCheck(context.db, check, outcome, now)

  return ended === null ? null : { check: ended.check, lines: endLogLines(ended, 'result') }
}

/**
 * Stores the result of a running check and follows up on it, in one transaction. A result that names
 * another attempt than the running one belongs to an earlier run.
 * @param {CheckContext} context - Check context
 * @param {number} id - Check id
 * @param {WorkerResult} result - Validated result
 * @returns {string[] | Exclude<WorkerUpdate, 'ok'>} - Log lines, or why nothing was stored
 */
const storeResult = (
  context: CheckContext,
  id: number,
  result: WorkerResult,
): string[] | Exclude<WorkerUpdate, 'ok'> =>
  inTransaction(context.db, () => {
    const check = getCheck(context.db, id)

    if (check === null) {
      return 'not_found'
    }

    const current = check.state === 'running' && check.attempt === result.attempt
    const run = current ? endRun(context, check, result) : null

    if (run === null) {
      return 'not_running'
    }

    const followUp = followUpCheck(context.db, run.check, context.clock())

    return [...run.lines, ...followUpLogLines(run.check, followUp)]
  })

/**
 * Ends a running check with the worker's result, links the proposal its token filed and deletes the
 * token, or puts it back into the queue when a Claude limit stopped it or its worker released it.
 * @param {CheckContext} context - Check context
 * @param {number} id - Check id
 * @param {WorkerResult} result - Validated result
 * @returns {WorkerUpdate} - ok, not_found for an unknown check, not_running once that run is over
 */
export const recordResult = (
  context: CheckContext,
  id: number,
  result: WorkerResult,
): WorkerUpdate => {
  expireAndLog(context)

  const stored = storeResult(context, id, result)

  if (typeof stored === 'string') {
    return stored
  }

  for (const line of stored) {
    context.log(line)
  }

  return 'ok'
}

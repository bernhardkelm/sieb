import type { CheckCreateResponse } from '#core/checkQueueing.ts'
import type { CheckContext } from '#server/checks/checkContext.ts'
import { endLogLines } from '#server/checks/checkLogLines.ts'
import { expireAndLog } from '#server/checks/expireAndLog.ts'
import { resumeLogLine } from '#server/checks/limitLogLines.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import { listOpenCheckViews } from '#server/db/checkViews.ts'
import { CANCELLED, endCheck } from '#server/db/endCheck.ts'
import { getFinding } from '#server/db/findingRepository.ts'
import { queueChecks } from '#server/db/queueChecks.ts'
import { clearPause, readPause } from '#server/db/limitHits.ts'
import { logSafe } from '#server/logSafe.ts'

export type CancelResult = 'cancelled' | 'not_found' | 'finished'

const QUEUE_PROBE_WAIT_MS = 6000

/**
 * Probes the own images of the findings to queue that have no fresh pull probe, waiting at most
 * a few seconds; an image still unprobed then counts as visibility unknown.
 * @param {CheckContext} context - Check context
 * @param {readonly number[]} findingIds - Distinct finding ids
 * @returns {Promise<void>}
 */
export const probeBeforeQueue = async (
  context: CheckContext,
  findingIds: readonly number[],
): Promise<void> => {
  const images = findingIds
    .map((id) => getFinding(context.db, id))
    .filter((finding) => finding !== null)

  await context.pullProber?.probeOwn(images, QUEUE_PROBE_WAIT_MS)
}

/**
 * Queues checks of a user's findings and answers them with their queue positions.
 * @param {CheckContext} context - Check context
 * @param {string} actor - Requesting user
 * @param {readonly number[]} findingIds - Distinct finding ids
 * @param {boolean} force - Queues findings an open proposal covers as related findings
 * @returns {CheckCreateResponse} - Queued checks and skipped findings
 */
export const queueForUser = (
  context: CheckContext,
  actor: string,
  findingIds: readonly number[],
  force = false,
): CheckCreateResponse => {
  const { queued, skipped } = queueChecks(
    context.db,
    {
      findingIds,
      requestedBy: actor,
      publicRegistries: context.publicRegistries,
      credentialVault: context.privateVault,
      force,
    },
    context.clock(),
  )
  const queuedIds = new Set(queued.map((check) => check.id))

  if (queued.length > 0) {
    context.log(
      `[sieb] ${logSafe(actor)} queued check(s) ${queued.map((check) => check.id).join(', ')}`,
    )
  }

  return {
    queued: listOpenCheckViews(context.db).filter((check) => queuedIds.has(check.id)),
    skipped,
  }
}

/**
 * Cancels a queued or running check. A running check's token is deleted at once, so the worker
 * can file nothing more, and its next heartbeat is refused.
 * @param {CheckContext} context - Check context
 * @param {string} actor - Cancelling user
 * @param {number} id - Check id
 * @returns {CancelResult} - cancelled, not_found for an unknown check, finished once it ended
 */
export const cancelForUser = (context: CheckContext, actor: string, id: number): CancelResult => {
  expireAndLog(context)

  const check = getCheck(context.db, id)

  if (check === null) {
    return 'not_found'
  }

  const ended = endCheck(context.db, check, CANCELLED, context.clock())

  if (ended === null) {
    return 'finished'
  }

  for (const line of endLogLines(ended, `by ${actor}`)) {
    context.log(line)
  }

  return 'cancelled'
}

/**
 * Ends the pause after a Claude limit, so the next claim gets a check again. Does nothing without a pause.
 * @param {CheckContext} context - Check context
 * @param {string} actor - Resuming user
 * @returns {void}
 */
export const resumeForUser = (context: CheckContext, actor: string): void => {
  const now = context.clock()
  const pause = readPause(context.db, now)

  if (pause !== null && clearPause(context.db, actor, now)) {
    context.log(resumeLogLine(pause, actor))
  }
}

import type { CheckPhase } from '#core/check.ts'
import type { WorkerClaim } from '#core/workerProtocol.ts'
import { buildCheckPrompt } from '#core/checkPrompt.ts'
import type { CheckContext } from '#server/checks/checkContext.ts'
import { claimLogLine, endLogLine } from '#server/checks/checkLogLines.ts'
import { expireAndLog } from '#server/checks/readChecks.ts'
import { getCheck, touchRunningCheck } from '#server/db/checkRepository.ts'
import { claimCheck } from '#server/db/claimCheck.ts'
import { readPause } from '#server/db/limitHits.ts'
import { triageWorkflow } from '#server/mcp/triagePromptText.ts'
import { tokenLogLine } from '#server/tokenLogLine.ts'

export type WorkerUpdate = 'ok' | 'not_found' | 'not_running'

/**
 * Returns how long a Claude limit still pauses the claims.
 * @param {CheckContext} context - Check context
 * @returns {number | null} - Whole seconds, null without a pause
 */
export const pausedSeconds = (context: CheckContext): number | null => {
  const now = context.clock()
  const pause = readPause(context.db, now)

  return pause === null ? null : Math.ceil((Date.parse(pause.until) - now.getTime()) / 1000)
}

/**
 * Starts the next queued check for the worker after failing timed out ones, unless a Claude limit
 * pauses the claims. The prompt carries the
 * full triage workflow, a headless run cannot load the triage_finding prompt. The answer is the
 * only place the token secret appears.
 * @param {CheckContext} context - Check context
 * @returns {WorkerClaim | null} - Assignment, null during a pause, while a check runs or the queue is empty
 */
export const claimForWorker = (context: CheckContext): WorkerClaim | null => {
  expireAndLog(context)

  if (readPause(context.db, context.clock()) !== null) {
    return null
  }

  const { claimed, skipped } = claimCheck(
    context.db,
    {
      publicRegistries: context.publicRegistries,
      timeoutSeconds: context.timeoutSeconds,
      credentialVault: context.privateVault,
    },
    context.clock(),
  )

  for (const check of skipped) {
    context.log(endLogLine(check, 'not startable'))
  }

  if (claimed === null) {
    return null
  }

  const { check, finding, instances, pull, token, secret, settings } = claimed

  context.log(tokenLogLine('created', token))
  context.log(claimLogLine(check, token))

  return {
    checkId: check.id,
    findingId: finding.id,
    vulnId: finding.vulnId,
    imageRef: pull.imageRef,
    imageDigest: pull.imageDigest,
    images: pull.images,
    prompt: `${buildCheckPrompt({ finding: { ...finding, packages: [] }, instances }, pull)}\n\n${triageWorkflow(true)}`,
    mcpUrl: context.mcpUrl,
    token: secret,
    timeoutSeconds: context.timeoutSeconds,
    maxTurns: context.maxTurns,
    attempt: check.limitReturns,
    settings,
  }
}

/**
 * Records a heartbeat after failing timed out checks, so a heartbeat of a timed out check is
 * refused like one of a cancelled check.
 * @param {CheckContext} context - Check context
 * @param {number} id - Check id
 * @param {CheckPhase} phase - Phase the worker is in
 * @returns {WorkerUpdate} - ok, not_found for an unknown check, not_running once it ended
 */
export const recordHeartbeat = (
  context: CheckContext,
  id: number,
  phase: CheckPhase,
): WorkerUpdate => {
  expireAndLog(context)

  if (touchRunningCheck(context.db, id, phase, context.clock())) {
    return 'ok'
  }

  return getCheck(context.db, id) === null ? 'not_found' : 'not_running'
}

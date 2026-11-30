import type { WorkerClaim, WorkerResult, WorkerResultParts } from '#core/workerProtocol.ts'
import type { CheckedSource } from '#core/privateAccess.ts'
import type { WorkerApi } from '#checker/api/workerApi.ts'
import { cleanUpCheck } from '#checker/check/cleanUpCheck.ts'
import { earlyEnd, type HandBack } from '#checker/check/earlyEnd.ts'
import { withPulledImages } from '#checker/check/pulledNote.ts'
import { startHeartbeat } from '#checker/check/heartbeat.ts'
import { sendResult } from '#checker/check/sendResult.ts'
import type { CheckerConfig } from '#checker/checkerConfig.ts'
import { runClaude } from '#checker/claude/runClaude.ts'
import { runSettingsOf } from '#checker/claude/runSettings.ts'
import { writeClaudeFiles } from '#checker/claude/writeClaudeFiles.ts'
import { CANCELLED_REASON } from '#checker/failureReason.ts'
import type { WorkspacePreparer } from '#checker/prepare/prepareTypes.ts'
import type { ProcessRunner } from '#checker/process/processRunner.ts'
import { checkLayout } from '#checker/workspace/checkLayout.ts'
import { createCheckDirs } from '#checker/workspace/prepareWorkspace.ts'
import type { PulledImage } from '#checker/workspace/resolveImage.ts'

/** What running a check needs */
export interface CheckDeps {
  api: WorkerApi
  runner: ProcessRunner
  config: CheckerConfig
  preparer: WorkspacePreparer // the fetcher in two-container mode, else the local pull
  now: () => number // monotonic milliseconds, wall-clock steps must not change durations
  stopSignal: AbortSignal // fires on SIGTERM and SIGINT
  reportEnd: AbortSignal // fires RESULT_AFTER_STOP_MS after the stop signal
  log: (line: string) => void
  heartbeatIntervalMs?: number
  resultRetryMs?: number
}

/** A finished run of a check */
export interface FinishedRun {
  result: WorkerResult
  delivered: boolean // false when sieb could not be told
  handBack: HandBack | null // why a released check goes back to sieb
}

/**
 * Runs one claimed check: has the workspace prepared, runs Claude, reports the result and then
 * always releases the workspace and wipes the check directory, so a slow wipe on shutdown
 * cannot lose the result. A 409 or 404 heartbeat answer or a worker stop kills the running
 * process group or the fetcher request: sieb's answer ends the check as failed, a stop or a lost
 * fetcher hands it back as released. Heartbeats go on until the result is sent. A check claimed
 * after the stop is handed back without preparing anything.
 * @param {WorkerClaim} claim - Claimed check
 * @param {CheckDeps} deps - API, process runner, config, preparer, monotonic clock, stop signals and log
 * @returns {Promise<FinishedRun>} - The result, whether sieb took it and why it goes back
 */
export const runCheck = async (claim: WorkerClaim, deps: CheckDeps): Promise<FinishedRun> => {
  const started = deps.now()
  const deadline = started + claim.timeoutSeconds * 1000
  const cancel = new AbortController()
  const signal = AbortSignal.any([cancel.signal, deps.stopSignal])
  const { config } = deps
  const settings = runSettingsOf(claim, config)
  const layout = checkLayout(
    config.workdir,
    claim.checkId,
    config.fetcher === null ? null : config.sharedDir,
  )

  /**
   * Returns the time left until the check deadline.
   * @returns {number} - Milliseconds, negative once it passed
   */
  const remainingMs = (): number => deadline - deps.now()
  const context = { runner: deps.runner, config, signal, log: deps.log, remainingMs }
  const heartbeat = startHeartbeat({
    api: deps.api,
    checkId: claim.checkId,
    attempt: claim.attempt,
    phase: 'preparing',
    onAbort: () => cancel.abort(CANCELLED_REASON),
    log: deps.log,
    intervalMs: deps.heartbeatIntervalMs,
  })
  let pulled: PulledImage[] = []
  let source: CheckedSource | null = null
  let parts: WorkerResultParts
  let handBack: HandBack | null = null
  let preparing = false

  try {
    signal.throwIfAborted()
    await createCheckDirs(layout)
    signal.throwIfAborted()
    preparing = true

    const prepared = await deps.preparer.prepare(claim, layout, context, (images) => {
      pulled = images
    })

    pulled = prepared.images.prepared
    source = 'checked' in prepared.source ? prepared.source.checked : null
    await writeClaudeFiles(claim, layout, config, settings.webHosts.hosts)
    signal.throwIfAborted()
    heartbeat.setPhase('investigating')
    parts = await runClaude(claim, prepared, layout, {
      ...context,
      settings,
      timeoutMs: remainingMs(),
    })
  } catch (error) {
    ;({ parts, handBack } = earlyEnd(error, cancel.signal, deps.stopSignal))
  }

  heartbeat.setPhase('reporting')

  const result: WorkerResult = {
    ...withPulledImages(parts, pulled),
    source,
    settings,
    durationMs: Math.max(0, Math.round(deps.now() - started)),
    attempt: claim.attempt,
  }
  let delivered = false

  try {
    delivered = await sendResult({ ...deps, closed: cancel.signal }, claim.checkId, result)
  } finally {
    heartbeat.stop()
    await cleanUpCheck(deps, {
      checkId: claim.checkId,
      root: layout.root,
      prepared: preparing,
    })
  }

  return { result, delivered, handBack }
}

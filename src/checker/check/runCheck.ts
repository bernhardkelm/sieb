import type { WorkerClaim, WorkerResult } from '#core/workerProtocol.ts'
import type { CheckedSource } from '#core/privateAccess.ts'
import type { WorkerApi } from '#checker/api/workerApi.ts'
import { withPulledImages } from '#checker/check/pulledNote.ts'
import { startHeartbeat } from '#checker/check/heartbeat.ts'
import { sendResult } from '#checker/check/sendResult.ts'
import { wipeCheckDir } from '#checker/check/wipe.ts'
import type { CheckerConfig } from '#checker/checkerConfig.ts'
import { runClaude } from '#checker/claude/runClaude.ts'
import { runSettingsOf } from '#checker/claude/runSettings.ts'
import { writeClaudeFiles } from '#checker/claude/writeClaudeFiles.ts'
import { CANCELLED_REASON, failureReason } from '#checker/failureReason.ts'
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
  log: (line: string) => void
  heartbeatIntervalMs?: number
  resultRetryMs?: number
}

/** A finished run of a check */
export interface FinishedRun {
  result: WorkerResult
  delivered: boolean // false when sieb could not be told
}

/**
 * Runs one claimed check: has the workspace prepared, runs Claude, reports the result and then
 * always releases the workspace and wipes the check directory, so a slow wipe on shutdown
 * cannot lose the result. A 409 or 404 heartbeat answer or a worker stop kills the running
 * process group or the fetcher request and ends the check as failed.
 * @param {WorkerClaim} claim - Claimed check
 * @param {CheckDeps} deps - API, process runner, config, preparer, monotonic clock, stop signal and log
 * @returns {Promise<FinishedRun>} - The result and whether sieb took it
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
    phase: 'preparing',
    onAbort: () => cancel.abort(CANCELLED_REASON),
    log: deps.log,
    intervalMs: deps.heartbeatIntervalMs,
  })
  let pulled: PulledImage[] = []
  let source: CheckedSource | null = null
  let parts: Omit<WorkerResult, 'durationMs'>

  try {
    await createCheckDirs(layout)

    const prepared = await deps.preparer.prepare(claim, layout, context, (images) => {
      pulled = images
    })

    pulled = prepared.images.prepared
    source = 'checked' in prepared.source ? prepared.source.checked : null
    await writeClaudeFiles(claim, layout, config, settings.webHosts.hosts)
    heartbeat.setPhase('investigating')
    parts = await runClaude(claim, prepared, layout, {
      ...context,
      settings,
      timeoutMs: remainingMs(),
    })
  } catch (error) {
    parts = { status: 'failed', error: failureReason(error, signal), usage: null, reply: null }
  }

  heartbeat.setPhase('reporting')

  const result: WorkerResult = {
    ...withPulledImages(parts, pulled),
    source,
    settings,
    durationMs: Math.max(0, Math.round(deps.now() - started)),
    ...(claim.attempt === undefined ? {} : { attempt: claim.attempt }),
  }
  let delivered = false

  try {
    delivered = await sendResult(deps, claim.checkId, result)
  } finally {
    heartbeat.stop()
    await deps.preparer.release(claim.checkId)
    await wipeCheckDir(layout.root, deps.log)
  }

  return { result, delivered }
}

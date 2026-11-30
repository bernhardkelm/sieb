import { mkdir } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'

import { errorMessage } from '#core/errorMessage.ts'
import { createWorkerApi } from '#checker/api/workerApi.ts'
import { runCheck } from '#checker/check/runCheck.ts'
import { RESULT_AFTER_STOP_MS } from '#checker/check/sendResult.ts'
import { wipeStaleChecks } from '#checker/check/wipe.ts'
import { runWorkerLoop } from '#checker/check/workerLoop.ts'
import { readCheckerConfig } from '#checker/checkerConfig.ts'
import { delayedSignal } from '#checker/delayedSignal.ts'
import { STOPPED_REASON } from '#checker/failureReason.ts'
import { createFetcherPreparer } from '#checker/prepare/fetcherPreparer.ts'
import { localPreparer } from '#checker/prepare/localPreparer.ts'
import { waitForFetcher } from '#checker/prepare/waitForFetcher.ts'
import { processRunner } from '#checker/process/processRunner.ts'
import { printable } from '#checker/safeText.ts'
import { wait } from '#checker/wait.ts'

/**
 * Writes a log line to stdout with control characters replaced, since lines carry untrusted
 * text such as registry errors and Claude's reply.
 * @param {string} line - Log line
 * @returns {void}
 */
const log = (line: string): void => {
  console.log(printable(line))
}

/**
 * Reads the configuration, wipes leftovers of an earlier run, waits for the fetcher in
 * two-container mode and polls sieb for checks until SIGTERM or SIGINT, which also end the running
 * check and hand it back.
 * @returns {Promise<void>}
 */
const main = async (): Promise<void> => {
  const config = readCheckerConfig(process.env)
  const stop = new AbortController()
  const reportEnd = delayedSignal(stop.signal, RESULT_AFTER_STOP_MS).signal
  const api = createWorkerApi({ baseUrl: config.workerUrl, secret: config.workerSecret })
  const preparer =
    config.fetcher === null ? localPreparer : createFetcherPreparer(config.fetcher, log)

  /**
   * Waits for the fetcher in two-container mode.
   * @returns {Promise<void>} - Resolves once it is ready or the worker stops
   */
  const fetcherReady = async (): Promise<void> => {
    if (config.fetcher !== null) {
      await waitForFetcher(config.fetcher, stop.signal, wait, log)
    }
  }

  process.once('SIGTERM', () => stop.abort(STOPPED_REASON))
  process.once('SIGINT', () => stop.abort(STOPPED_REASON))
  await mkdir(config.workdir, { recursive: true })
  await wipeStaleChecks(config.workdir, log)
  await fetcherReady()

  const mode =
    config.fetcher === null
      ? `platform ${config.platform}, single container`
      : `fetcher ${config.fetcher.url}, shared workspace ${config.sharedDir}`

  log(
    `[sieb-checker] polling ${config.workerUrl} every ${config.pollSeconds} s ` +
      `(${mode}, work directory ${config.workdir})`,
  )
  await runWorkerLoop({
    api,
    pollMs: config.pollSeconds * 1000,
    stopSignal: stop.signal,
    sleep: wait,
    check: (claim) =>
      runCheck(claim, {
        api,
        runner: processRunner,
        config,
        preparer,
        now: () => performance.now(),
        stopSignal: stop.signal,
        reportEnd,
        log,
      }),
    waitForFetcher: fetcherReady,
    log,
  })
  log('[sieb-checker] stopped')
}

main().then(
  // a heartbeat or wipe still running would hold up the exit past the grace period
  () => process.exit(),
  (error: unknown) => {
    console.error(`[sieb-checker] ${printable(errorMessage(error))}`)
    process.exit(1)
  },
)

import type { DatabaseSync } from 'node:sqlite'
import { serve } from '@hono/node-server'

import type { Clock } from '#core/clock.ts'
import { createCheckContext, type CheckContext } from '#server/checks/checkContext.ts'
import { expireAndLog } from '#server/checks/expireAndLog.ts'
import type { ServerConfig } from '#server/config.ts'
import type { CredentialVault } from '#server/credentials/credentialVault.ts'
import { touchRunningChecks } from '#server/db/checkHeartbeats.ts'
import { createWorkerApp } from '#server/http/workerApp.ts'
import { errorText } from '#server/logSafe.ts'
import type { PullProber } from '#server/visibility/pullProber.ts'

/** Interval of the timeout sweep, so a lost worker's check goes on without any request */
export const EXPIRY_INTERVAL_MS = 30 * 1000

export interface RunningChecks {
  context: CheckContext
  stop: () => void
}

/**
 * Starts Auto-check when SIEB_CHECKS_ENABLED is on: the shared check context, the worker
 * listener on SIEB_WORKER_PORT with the fetcher routes behind SIEB_FETCHER_SECRET, and the
 * timeout sweep. Running checks within their total time count as just seen, so their workers have
 * HEARTBEAT_STALE_MS to reach sieb again after an outage of it.
 * @param {{ config: ServerConfig; db: DatabaseSync; clock: Clock; vault: CredentialVault | null; pullProber?: PullProber | null }} deps - Configuration, database, clock, credential vault and pull prober
 * @returns {RunningChecks | null} - Context and stop function, null while checks are off
 */
export const startChecks = ({
  config,
  db,
  clock,
  vault,
  pullProber = null,
}: {
  config: ServerConfig
  db: DatabaseSync
  clock: Clock
  vault: CredentialVault | null
  pullProber?: PullProber | null
}): RunningChecks | null => {
  if (config.checks === null || config.publicUrl === null) {
    return null
  }

  const context = createCheckContext({
    db,
    clock,
    log: console.log,
    publicRegistries: config.publicRegistries,
    publicUrl: config.publicUrl,
    config: config.checks,
    retentionDays: config.checkRetentionDays,
    vault,
    pullProber,
  })

  touchRunningChecks(db, context.timeoutSeconds, clock())

  const server = serve(
    {
      fetch: createWorkerApp({
        context,
        secret: config.checks.workerSecret,
        fetcherSecret: config.checks.fetcherSecret,
      }).fetch,
      hostname: config.host,
      port: config.checks.workerPort,
    },
    (info) => {
      console.log(`[sieb] serving /worker on http://${info.address}:${info.port}`)
    },
  )
  const sweep = setInterval(() => {
    try {
      expireAndLog(context)
    } catch (error) {
      console.error(`[sieb] check timeout sweep failed: ${errorText(error)}`)
    }
  }, EXPIRY_INTERVAL_MS)

  sweep.unref()

  return {
    context,
    stop: () => {
      clearInterval(sweep)
      server.close()
    },
  }
}

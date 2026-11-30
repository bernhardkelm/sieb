import type { DatabaseSync } from 'node:sqlite'

import { TIMEOUT_MARGIN_MS } from '#core/checkLimits.ts'
import type { WorkerHeartbeat } from '#core/workerProtocol.ts'

/**
 * Records a heartbeat of a running check.
 * @param {DatabaseSync} db - Open database
 * @param {number} id - Check id
 * @param {WorkerHeartbeat} heartbeat - Current phase and attempt
 * @param {Date} now - Heartbeat time
 * @returns {boolean} - True when the check was running in that attempt
 */
export const touchRunningCheck = (
  db: DatabaseSync,
  id: number,
  { phase, attempt }: WorkerHeartbeat,
  now: Date,
): boolean =>
  db
    .prepare(
      `UPDATE checks SET phase = ?, heartbeat_at = ?
       WHERE id = ? AND state = 'running' AND attempt = ?`,
    )
    .run(phase, now.toISOString(), id, attempt).changes > 0

/**
 * Counts the running checks within their total time as just seen, for a start of sieb: their workers
 * could not reach it before. One past it has no worker any more and stays lost.
 * @param {DatabaseSync} db - Open database
 * @param {number} timeoutSeconds - Configured check timeout
 * @param {Date} now - Start time
 * @returns {void}
 */
export const touchRunningChecks = (db: DatabaseSync, timeoutSeconds: number, now: Date): void => {
  const earliest = new Date(now.getTime() - timeoutSeconds * 1000 - TIMEOUT_MARGIN_MS)

  db.prepare(`UPDATE checks SET heartbeat_at = ? WHERE state = 'running' AND started_at >= ?`).run(
    now.toISOString(),
    earliest.toISOString(),
  )
}

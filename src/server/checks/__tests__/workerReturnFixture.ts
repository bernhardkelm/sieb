import { expect } from 'vitest'

import { HEARTBEAT_STALE_MS } from '#core/checkLimits.ts'
import type { WorkerClaim, WorkerResult } from '#core/workerProtocol.ts'
import type { CheckFixture } from '#server/checks/__tests__/checkFixtures.ts'
import { finish } from '#server/checks/__tests__/escalationFixture.ts'
import { expireAndLog } from '#server/checks/expireAndLog.ts'
import type { recordResult } from '#server/checks/recordResult.ts'
import { queueForUser } from '#server/checks/userCommands.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'

/**
 * Queues nginx and redis and claims the check of nginx.
 * @param {CheckFixture} fixture - Fixture
 * @returns {WorkerClaim} - Claim
 */
export const startFirst = ({ context, findings }: CheckFixture): WorkerClaim => {
  queueForUser(context, 'alice', [findings.nginx, findings.redis])

  return claimForWorker(context)!
}

const PARKED = 1000

/**
 * Claims one queued check, the others stand at the end of the queue for that claim alone.
 * @param {CheckFixture} fixture - Fixture
 * @param {number} id - Queued check
 * @returns {WorkerClaim} - Claim
 */
export const claimCheckOf = ({ db, context }: CheckFixture, id: number): WorkerClaim => {
  const others = db.prepare(`SELECT id FROM checks WHERE state = 'queued' AND id <> ?`).all(id)
  const park = db.prepare('UPDATE checks SET limit_returns = limit_returns + ? WHERE id = ?')

  others.forEach((other) => park.run(PARKED, other.id!))
  const claim = claimForWorker(context)

  others.forEach((other) => park.run(-PARKED, other.id!))
  expect(claim?.checkId).toBe(id)

  return claim!
}

/**
 * Hands a claimed check back as a stopping worker does.
 * @param {CheckFixture} fixture - Fixture
 * @param {WorkerClaim} claim - Claim
 * @param {Partial<WorkerResult>} fields - Result fields to set
 * @returns {ReturnType<typeof recordResult>} - Answer
 */
export const release = (
  fixture: CheckFixture,
  claim: WorkerClaim,
  fields: Partial<WorkerResult> = {},
): ReturnType<typeof recordResult> => finish(fixture, claim, { status: 'released', ...fields })

/**
 * Lets the heartbeats of the running checks grow stale, then sweeps.
 * @param {CheckFixture} fixture - Fixture
 * @returns {void}
 */
export const loseWorkers = ({ context, advance }: CheckFixture): void => {
  advance(HEARTBEAT_STALE_MS + 1)
  expireAndLog(context)
}

/** The two ways a worker returns its check */
export const RETURNS = [
  ['released', (fixture: CheckFixture, claim: WorkerClaim) => void release(fixture, claim)],
  ['lost', (fixture: CheckFixture) => loseWorkers(fixture)],
] as const satisfies readonly [string, (fixture: CheckFixture, claim: WorkerClaim) => void][]

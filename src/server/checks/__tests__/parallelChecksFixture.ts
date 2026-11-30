import { MAX_CHECK_TIMEOUT_SECONDS } from '#core/checkLimits.ts'
import type { WorkerClaim, WorkerResult } from '#core/workerProtocol.ts'
import type { ReportedLimit } from '#core/usageLimit.ts'
import { checkFixture, type CheckFixture } from '#server/checks/__tests__/checkFixtures.ts'
import { finish } from '#server/checks/__tests__/escalationFixture.ts'
import type { recordResult } from '#server/checks/recordResult.ts'
import { queueForUser } from '#server/checks/userCommands.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'

/** A check fixture with queued checks */
export interface QueuedFixture extends CheckFixture {
  ids: number[] // check ids in queue order
}

/** A recorded limit */
export interface RecordedHit {
  check_id: number
  echo: number
  streak: number
  paused_until: string
  resumed_by: string | null
}

/**
 * Opens a fixture with three queued checks that may run for hours.
 * @param {number} concurrency - Checks that may run at once
 * @returns {QueuedFixture} - Fixture and check ids
 */
export const threeQueued = (concurrency: number): QueuedFixture => {
  const fixture = checkFixture({ concurrency, timeoutSeconds: MAX_CHECK_TIMEOUT_SECONDS })
  const { context, findings } = fixture

  context.publicRegistries = [...context.publicRegistries, 'registry.example.org']
  const { queued } = queueForUser(context, 'alice', [
    findings.nginx,
    findings.redis,
    findings.other,
  ])

  return { ...fixture, ids: queued.map(({ id }) => id) }
}

/**
 * Claims for as many workers as poll at once.
 * @param {CheckFixture} fixture - Fixture
 * @param {number} workers - Polling workers
 * @returns {(WorkerClaim | null)[]} - Answer of each poll
 */
export const claims = ({ context }: CheckFixture, workers: number): (WorkerClaim | null)[] =>
  Array.from({ length: workers }, () => claimForWorker(context))

/**
 * Lets time pass while every running check sends its heartbeats.
 * @param {CheckFixture} fixture - Fixture
 * @param {number} ms - Milliseconds
 * @returns {void}
 */
export const wait = ({ db, context, advance }: CheckFixture, ms: number): void => {
  advance(ms)
  db.prepare(`UPDATE checks SET heartbeat_at = ? WHERE state = 'running'`).run(
    context.clock().toISOString(),
  )
}

/**
 * Ends a claimed run with a limit of the plan.
 * @param {CheckFixture} fixture - Fixture
 * @param {WorkerClaim} claim - Claim
 * @param {Partial<ReportedLimit>} limit - Limit fields to set, a session limit without reset time by default
 * @param {Partial<WorkerResult>} fields - Further result fields to set
 * @returns {ReturnType<typeof recordResult>} - Answer
 */
export const limited = (
  fixture: CheckFixture,
  claim: WorkerClaim,
  limit: Partial<ReportedLimit> = {},
  fields: Partial<WorkerResult> = {},
): ReturnType<typeof recordResult> =>
  finish(fixture, claim, {
    ...fields,
    status: 'limited',
    limit: { kind: 'session', resetsAt: null, ...limit },
  })

/**
 * Returns the time some milliseconds from now.
 * @param {CheckFixture} fixture - Fixture
 * @param {number} ms - Milliseconds
 * @returns {string} - ISO time
 */
export const ahead = ({ context }: CheckFixture, ms: number): string =>
  new Date(context.clock().getTime() + ms).toISOString()

/**
 * Reads the recorded limits.
 * @param {CheckFixture} fixture - Fixture
 * @returns {RecordedHit[]} - Rows, oldest first
 */
export const recordedHits = ({ db }: CheckFixture): RecordedHit[] =>
  db
    .prepare(
      `SELECT check_id, echo, streak, paused_until, resumed_by FROM check_limit_hits ORDER BY id`,
    )
    .all() as unknown as RecordedHit[]

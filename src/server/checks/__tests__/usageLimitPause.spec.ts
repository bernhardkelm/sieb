// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { WorkerClaim, WorkerResult, WorkerResultParts } from '#core/workerProtocol.ts'
import { WORKER_ONLINE_MS } from '#core/checkLimits.ts'
import { DAY_MS, HOUR_MS, MINUTE_MS } from '#core/timeUnits.ts'
import { MIN_PAUSE_MS, RESET_MARGIN_MS, type ReportedLimit } from '#core/usageLimit.ts'
import {
  checkFixture,
  insertTokenProposal,
  START,
  type CheckFixture,
} from '#server/checks/__tests__/checkFixtures.ts'
import { readChecks, readDetail } from '#server/checks/readChecks.ts'
import { recordResult } from '#server/checks/recordResult.ts'
import { createCheckContext } from '#server/checks/checkContext.ts'
import { cancelForUser, queueForUser, resumeForUser } from '#server/checks/userCommands.ts'
import { claimForWorker, pausedSeconds, recordHeartbeat } from '#server/checks/workerCommands.ts'
import { getCheck } from '#server/db/checkRepository.ts'

const RESET = new Date(START.getTime() + HOUR_MS).toISOString()
const USAGE = {
  inputTokens: 1,
  outputTokens: 2,
  cacheReadTokens: 3,
  cacheCreationTokens: 4,
  costUsd: 0.5,
  turns: 6,
}

/**
 * Builds a limited result of a claimed run.
 * @param {WorkerClaim} claim - Claim
 * @param {Partial<ReportedLimit>} limit - Limit fields to set
 * @returns {WorkerResult} - Result, a session limit without reset time by default
 */
const limited = ({ attempt }: WorkerClaim, limit: Partial<ReportedLimit> = {}): WorkerResult => ({
  status: 'limited',
  error: "You've hit your session limit",
  durationMs: 5000,
  usage: USAGE,
  reply: null,
  limit: { kind: 'session', resetsAt: null, ...limit },
  attempt,
})

const DONE = {
  status: 'done',
  error: null,
  durationMs: 1,
  usage: null,
  reply: null,
} as const satisfies WorkerResultParts & { durationMs: number }

/**
 * Queues the public findings and claims the first one.
 * @param {CheckFixture} fixture - Fixture
 * @returns {WorkerClaim} - Claim
 */
const start = ({ context, findings }: CheckFixture): WorkerClaim => {
  queueForUser(context, 'alice', [findings.nginx, findings.redis])

  return claimForWorker(context)!
}

describe('limited result', () => {
  it('queues the check again at its position, without its token and run', () => {
    const fixture = checkFixture()
    const { context, db, advance, logs } = fixture
    const claim = start(fixture)

    expect(claim.attempt).toBe(1)
    expect(recordResult(context, claim.checkId, limited(claim, { resetsAt: RESET }))).toBe('ok')
    expect(getCheck(db, claim.checkId)).toMatchObject({
      state: 'queued',
      phase: null,
      startedAt: null,
      heartbeatAt: null,
      finishedAt: null,
      tokenId: null,
      error: null,
      settings: null,
      limitReturns: 1,
    })
    expect(db.prepare('SELECT COUNT(*) AS n FROM api_tokens').get()).toEqual({ n: 0 })
    expect(readDetail(context, claim.checkId)).toMatchObject({ position: 1, limitReturns: 1 })
    expect(logs.some((line) => line.includes('returned to the queue'))).toBe(true)
    expect(logs.some((line) => line.includes('token') && line.includes('deleted'))).toBe(true)

    expect(claimForWorker(context)).toBeNull()
    expect(pausedSeconds(context)).toBe((HOUR_MS + RESET_MARGIN_MS) / 1000)
    expect(readChecks(context).pause).toEqual({
      since: START.toISOString(),
      until: new Date(Date.parse(RESET) + RESET_MARGIN_MS).toISOString(),
      estimated: false,
      limit: 'session',
    })

    advance(HOUR_MS + RESET_MARGIN_MS - 1)
    expect(claimForWorker(context)).toBeNull()
    advance(1)
    const again = claimForWorker(context)

    expect(again).toMatchObject({ checkId: claim.checkId, attempt: 2 })
    expect(again?.token).not.toBe(claim.token)
    expect(pausedSeconds(context)).toBeNull()
    expect(readChecks(context).pause).toBeNull()
  })

  it('stores the hit with what the stopped run used', () => {
    const fixture = checkFixture()
    const claim = start(fixture)

    recordResult(fixture.context, claim.checkId, limited(claim, { resetsAt: RESET }))
    expect(fixture.db.prepare('SELECT * FROM check_limit_hits').all()).toEqual([
      {
        id: 1,
        echo: 0,
        hit_at: START.toISOString(),
        check_id: claim.checkId,
        limit_kind: 'session',
        resets_at: RESET,
        paused_until: new Date(Date.parse(RESET) + RESET_MARGIN_MS).toISOString(),
        streak: 0,
        requeued: 1,
        started_at: START.toISOString(),
        token_id: 1,
        duration_ms: 5000,
        usage: JSON.stringify(USAGE),
        resumed_at: null,
        resumed_by: null,
        run_settings: JSON.stringify({
          confirmed: false,
          model: { value: 'opus', source: 'sieb' },
          effort: { value: 'high', source: 'sieb' },
          hostsSource: 'worker',
        }),
        tier: 'high',
        escalated_from: null,
      },
    ])
  })

  it.each([
    ['past', -MINUTE_MS],
    ['too distant', 9 * DAY_MS],
  ])('takes a %s reset time for none', (_, offset) => {
    const fixture = checkFixture()
    const claim = start(fixture)
    const resetsAt = new Date(START.getTime() + offset).toISOString()

    recordResult(fixture.context, claim.checkId, limited(claim, { resetsAt }))
    expect(pausedSeconds(fixture.context)).toBe(1800)
    expect(readChecks(fixture.context).pause?.estimated).toBe(true)
  })

  it('waits longer every time without a reset time, until a check gets through', () => {
    const fixture = checkFixture()
    const { context, advance } = fixture
    const waits: (number | null)[] = []
    let claim = start(fixture)

    for (let run = 0; run < 4; run += 1) {
      recordResult(context, claim.checkId, limited(claim))
      waits.push(pausedSeconds(context))
      advance((pausedSeconds(context) ?? 0) * 1000)
      claim = claimForWorker(context)!
    }

    expect(waits).toEqual([1800, 3600, 7200, 7200])
    // the first check went behind the second after its third return
    expect(claim.attempt).toBe(2)

    advance(1000)
    recordResult(context, claim.checkId, { ...DONE, attempt: claim.attempt })
    claim = claimForWorker(context)!
    advance(1000)
    recordResult(context, claim.checkId, limited(claim))
    expect(pausedSeconds(context)).toBe(1800)
  })

  it('does not reset the wait for a failed check', () => {
    const fixture = checkFixture()
    const { context, advance } = fixture
    const claim = start(fixture)

    recordResult(context, claim.checkId, limited(claim))
    advance(1800_000)
    const failing = claimForWorker(context)!

    recordResult(context, failing.checkId, {
      ...DONE,
      attempt: failing.attempt,
      status: 'failed',
      error: 'no image',
    })
    const next = claimForWorker(context)!

    recordResult(context, next.checkId, limited(next))
    expect(pausedSeconds(context)).toBe(3600)
  })

  it('ends a check done that filed its proposal before the limit', () => {
    const fixture = checkFixture()
    const { context, db, advance } = fixture
    const claim = start(fixture)
    const tokenId = getCheck(db, claim.checkId)!.tokenId!
    const proposal = insertTokenProposal(db, { tokenId, proposedBy: 'alice' })

    advance(1000)
    recordResult(context, claim.checkId, limited(claim))
    expect(getCheck(db, claim.checkId)).toMatchObject({
      state: 'done',
      proposalId: proposal,
      error: null,
      limitReturns: 0,
      usage: USAGE,
    })
    expect(db.prepare('SELECT requeued FROM check_limit_hits').get()).toEqual({ requeued: 0 })
    expect(pausedSeconds(context)).toBe(1800)

    // that check did not get through the limit, so the wait goes on growing
    advance(1800_000)
    const next = claimForWorker(context)!

    expect(next.checkId).not.toBe(claim.checkId)
    recordResult(context, next.checkId, limited(next))
    expect(pausedSeconds(context)).toBe(3600)
  })

  it('keeps a check cancelled during its run, without a pause', () => {
    const fixture = checkFixture()
    const { context, db } = fixture
    const claim = start(fixture)

    cancelForUser(context, 'bob', claim.checkId)
    expect(recordResult(context, claim.checkId, limited(claim))).toBe('not_running')
    expect(getCheck(db, claim.checkId)).toMatchObject({ state: 'cancelled', limitReturns: 0 })
    expect(pausedSeconds(context)).toBeNull()
  })

  it('can be cancelled while it waits', () => {
    const fixture = checkFixture()
    const { context, db } = fixture
    const claim = start(fixture)

    recordResult(context, claim.checkId, limited(claim))
    expect(cancelForUser(context, 'bob', claim.checkId)).toBe('cancelled')
    expect(getCheck(db, claim.checkId)?.state).toBe('cancelled')
  })

  it('ignores a repeated result and one of an earlier run', () => {
    const fixture = checkFixture()
    const { context, db } = fixture
    const claim = start(fixture)
    const result = limited(claim)

    recordResult(context, claim.checkId, result)
    expect(recordResult(context, claim.checkId, result)).toBe('not_running')
    expect(
      recordHeartbeat(context, claim.checkId, { phase: 'reporting', attempt: claim.attempt }),
    ).toBe('not_running')
    resumeForUser(context, 'alice')
    expect(claimForWorker(context)?.checkId).toBe(claim.checkId)
    expect(recordResult(context, claim.checkId, result)).toBe('not_running')
    expect(getCheck(db, claim.checkId)).toMatchObject({ state: 'running', limitReturns: 1 })
  })
})

describe('pause', () => {
  it('lasts at least ten minutes, however soon the reset is reported', () => {
    const fixture = checkFixture()
    const { context, advance } = fixture
    const claim = start(fixture)
    const resetsAt = new Date(START.getTime() + 1).toISOString()

    recordResult(context, claim.checkId, limited(claim, { resetsAt }))
    expect(pausedSeconds(context)).toBe(MIN_PAUSE_MS / 1000)
    expect(readChecks(context).pause).toMatchObject({ estimated: false })
    advance(MIN_PAUSE_MS - 1)
    expect(claimForWorker(context)).toBeNull()
    resumeForUser(context, 'bob')
    expect(claimForWorker(context)?.checkId).toBe(claim.checkId)
  })

  it('holds for every worker and after a restart', () => {
    const fixture = checkFixture()
    const { context, db, advance } = fixture
    const claim = start(fixture)

    recordResult(context, claim.checkId, limited(claim))
    const restarted = createCheckContext({
      db,
      clock: context.clock,
      log: () => {},
      publicRegistries: context.publicRegistries,
      publicUrl: 'https://sieb.example.com',
      config: { timeoutSeconds: 1200, maxTurns: 60, concurrency: 1 },
    })

    expect(claimForWorker(restarted)).toBeNull()
    expect(pausedSeconds(restarted)).toBe(1800)
    advance(1800_000)

    // two workers poll at the end of the pause, one gets the check
    expect(claimForWorker(restarted)?.checkId).toBe(claim.checkId)
    expect(claimForWorker(context)).toBeNull()
  })

  it('lasts past the check timeout without failing the waiting check', () => {
    const fixture = checkFixture({ timeoutSeconds: 60 })
    const { context, db, advance } = fixture
    const claim = start(fixture)
    const resetsAt = new Date(START.getTime() + 5 * DAY_MS).toISOString()

    recordResult(context, claim.checkId, limited(claim, { kind: 'weekly', resetsAt }))
    advance(4 * DAY_MS)
    expect(readChecks(context).queued).toHaveLength(2)
    expect(getCheck(db, claim.checkId)?.state).toBe('queued')
  })

  it('counts a worker that polls during the pause as online', () => {
    const fixture = checkFixture()
    const { context, advance } = fixture

    const claim = start(fixture)

    recordResult(context, claim.checkId, limited(claim))
    advance(WORKER_ONLINE_MS + 60_000)
    expect(readChecks(context).workerOnline).toBe(false)
    context.presence.seen(context.clock())
    advance(60_000)
    expect(readChecks(context)).toMatchObject({ workerOnline: true, pause: { limit: 'session' } })
  })

  it('ends at once when a user resumes, logged with who did it', () => {
    const fixture = checkFixture()
    const { context, db, logs } = fixture
    const claim = start(fixture)

    recordResult(context, claim.checkId, limited(claim, { resetsAt: RESET }))
    resumeForUser(context, 'bob')
    expect(logs.at(-1)).toContain('checks resumed: by="bob"')
    expect(db.prepare('SELECT resumed_at, resumed_by FROM check_limit_hits').get()).toEqual({
      resumed_at: START.toISOString(),
      resumed_by: 'bob',
    })
    expect(claimForWorker(context)?.checkId).toBe(claim.checkId)

    const lines = logs.length

    resumeForUser(context, 'bob')
    expect(logs).toHaveLength(lines)
  })
})

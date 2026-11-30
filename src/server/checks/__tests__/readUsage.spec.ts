// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { CheckUsageOverview } from '#core/checkUsage/overview.ts'
import type { CheckUsage } from '#core/checkUsage.ts'
import type { ReportedRunSettings } from '#core/checkRunSettings.ts'
import { DAY_MS, HOUR_MS, MINUTE_MS } from '#core/timeUnits.ts'
import type { WorkerResult } from '#core/workerProtocol.ts'
import {
  checkFixture,
  insertTokenProposal,
  START,
  type CheckFixture,
} from '#server/checks/__tests__/checkFixtures.ts'
import { leaveModelsOpen } from '#server/checks/__tests__/leaveModelsOpen.ts'
import { readUsage } from '#server/checks/readUsage.ts'
import { recordResult } from '#server/checks/recordResult.ts'
import { cancelForUser, queueForUser, resumeForUser } from '#server/checks/userCommands.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'
import { getCheck } from '#server/db/checkRepository.ts'

const USAGE: CheckUsage = {
  inputTokens: 100,
  outputTokens: 20,
  cacheReadTokens: 3,
  cacheCreationTokens: 4,
  costUsd: 0.5,
  turns: 6,
  models: ['claude-opus', 'claude-haiku'],
}
const SETTINGS: ReportedRunSettings = {
  model: { value: null, source: 'worker' },
  effort: { value: 'high', source: 'worker' },
  webHosts: { hosts: [], source: 'worker' },
}
const RESET = new Date(START.getTime() + 2 * HOUR_MS).toISOString()

/**
 * Builds a result with usage and settings.
 * @param {Partial<WorkerResult>} fields - Fields to set
 * @returns {WorkerResult} - Result, done by default
 */
const result = (fields: Partial<WorkerResult> = {}): WorkerResult => ({
  status: 'done',
  error: null,
  durationMs: 60_000,
  usage: USAGE,
  reply: null,
  settings: SETTINGS,
  attempt: 1,
  ...fields,
})

const LIMITED = result({
  status: 'limited',
  durationMs: 10_000,
  limit: { kind: 'session', resetsAt: RESET },
})

/**
 * Claims the next check and ends its run as the claimed attempt.
 * @param {CheckFixture} fixture - Fixture
 * @param {WorkerResult} outcome - Result
 * @returns {number} - Check id
 */
const runNext = ({ context, advance }: CheckFixture, outcome: WorkerResult): number => {
  const { checkId, attempt } = claimForWorker(context)!

  advance(MINUTE_MS)
  recordResult(context, checkId, { ...outcome, attempt })
  return checkId
}

/**
 * Reads the overview in UTC.
 * @param {CheckFixture} fixture - Fixture
 * @returns {CheckUsageOverview} - Overview
 */
const usageOf = ({ context }: CheckFixture): CheckUsageOverview => readUsage(context, 'UTC')

describe('readUsage counting', () => {
  it('counts a stopped run and the final run of the same check, the check once', () => {
    const fixture = checkFixture()

    queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    runNext(fixture, LIMITED)

    const waiting = usageOf(fixture).windows.last5Hours

    expect(waiting).toMatchObject({
      checks: 0,
      stoppedRuns: 1,
      withUsage: 1,
      outputTokens: 20,
      costUsd: 0.5,
      runtimeMs: 10_000,
      averageDurationMs: null,
    })

    fixture.advance(2 * HOUR_MS + 2 * MINUTE_MS)
    runNext(fixture, result())
    expect(usageOf(fixture).windows.last5Hours).toEqual({
      checks: 1,
      stoppedRuns: 1,
      withUsage: 2,
      inputTokens: 200,
      outputTokens: 40,
      cacheTokens: 14,
      costUsd: 1,
      runtimeMs: 70_000,
      averageDurationMs: 60_000,
    })
  })

  it('counts a hit that ended its check done with its proposal once', () => {
    const fixture = checkFixture()
    const { context, db, findings, advance } = fixture

    queueForUser(context, 'alice', [findings.nginx])
    const id = claimForWorker(context)?.checkId ?? 0

    insertTokenProposal(db, { tokenId: getCheck(db, id)!.tokenId!, proposedBy: 'alice' })
    advance(MINUTE_MS)
    recordResult(context, id, LIMITED)

    const { windows, days, splits } = usageOf(fixture)

    expect(windows.last5Hours).toMatchObject({
      checks: 1,
      stoppedRuns: 0,
      withUsage: 1,
      costUsd: 0.5,
      runtimeMs: 10_000,
    })
    expect(days.at(-1)).toMatchObject({ checks: 1, limitHits: 1 })
    expect(splits.last5Hours.model[0]?.outcomes.proposal).toBe(1)
  })

  it('keeps the usage of a stopped run whose check was cancelled in the queue', () => {
    const fixture = checkFixture()

    queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    cancelForUser(fixture.context, 'bob', runNext(fixture, LIMITED))
    expect(usageOf(fixture).windows.last5Hours).toMatchObject({
      checks: 0,
      stoppedRuns: 1,
      withUsage: 1,
      costUsd: 0.5,
    })
  })

  it('puts the stopped run into the window of its hit, not of the final run', () => {
    const fixture = checkFixture()

    queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    runNext(fixture, LIMITED)
    fixture.advance(6 * HOUR_MS)
    runNext(fixture, result())

    const { windows } = usageOf(fixture)

    expect(windows.last5Hours).toMatchObject({ checks: 1, stoppedRuns: 0, costUsd: 0.5 })
    expect(windows.last7Days).toMatchObject({ checks: 1, stoppedRuns: 1, costUsd: 1 })
  })
})

describe('readUsage splits', () => {
  it('splits by the main model and the effort, stopped runs included', () => {
    const fixture = checkFixture()
    const { context, findings } = fixture

    leaveModelsOpen(context)
    queueForUser(context, 'alice', [findings.nginx, findings.redis])
    runNext(fixture, LIMITED)
    resumeForUser(context, 'alice')
    runNext(fixture, result())
    runNext(
      fixture,
      result({
        status: 'failed',
        error: 'boom',
        usage: { ...USAGE, models: [] },
        settings: { ...SETTINGS, effort: { value: null, source: 'worker' } },
      }),
    )

    const { model, effort } = usageOf(fixture).splits.last7Days

    expect(model.map(({ key, checks, stoppedRuns }) => [key, checks, stoppedRuns])).toEqual([
      ['claude-opus', 1, 1],
      [null, 1, 0],
    ])
    expect(effort.map(({ key, checks, stoppedRuns }) => [key, checks, stoppedRuns])).toEqual([
      ['default', 1, 0],
      ['high', 1, 1],
    ])
  })

  it('calls settings not recorded when the worker never confirmed an open value', () => {
    const fixture = checkFixture()

    leaveModelsOpen(fixture.context)
    queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    runNext(fixture, result({ settings: null, usage: null }))
    expect(usageOf(fixture).splits.last7Days).toMatchObject({
      model: [{ key: null, checks: 1 }],
      effort: [{ key: null, checks: 1 }],
    })
  })

  it('counts low confidence as unsure', () => {
    const fixture = checkFixture()
    const { context, db, findings } = fixture

    leaveModelsOpen(context)
    queueForUser(context, 'alice', [findings.nginx])
    const id = claimForWorker(context)?.checkId ?? 0
    const proposal = insertTokenProposal(db, {
      tokenId: getCheck(db, id)!.tokenId!,
      proposedBy: 'alice',
    })

    db.prepare(`UPDATE decision_proposals SET confidence = 'low' WHERE id = ?`).run(proposal)
    recordResult(context, id, result())
    expect(usageOf(fixture).splits.last7Days.effort[0]).toMatchObject({
      key: 'high',
      outcomes: { proposal: 0, unsure: 1 },
    })
  })
})

describe('readUsage limit signal', () => {
  it('names the hit, who resumed early and the measured window', () => {
    const fixture = checkFixture()
    const { context, findings, advance } = fixture

    queueForUser(context, 'alice', [findings.nginx, findings.redis])
    runNext(fixture, result())
    runNext(fixture, LIMITED)

    const { limits } = usageOf(fixture)

    expect(limits).toEqual({
      last: {
        limit: 'session',
        hitAt: new Date(START.getTime() + 2 * MINUTE_MS).toISOString(),
        resetsAt: RESET,
        pausedUntil: new Date(Date.parse(RESET) + 2 * MINUTE_MS).toISOString(),
        resumedAt: null,
        resumedBy: null,
      },
      counts: [{ limit: 'session', hits: 1 }],
      capacity: { checksPerWindow: 1, windows: 1 },
      reset: { at: RESET, checksSince: 0 },
    })

    advance(MINUTE_MS)
    resumeForUser(context, 'bob')
    expect(usageOf(fixture).limits.last).toMatchObject({
      resumedBy: 'bob',
      resumedAt: new Date(START.getTime() + 3 * MINUTE_MS).toISOString(),
    })
  })

  it('reads nothing older than its windows', () => {
    const fixture = checkFixture()

    queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    runNext(fixture, LIMITED)
    fixture.advance(31 * DAY_MS)

    const overview = usageOf(fixture)

    expect(overview.limits).toEqual({ last: null, counts: [], capacity: null, reset: null })
    expect(overview.windows.last30Days.stoppedRuns).toBe(0)
  })
})

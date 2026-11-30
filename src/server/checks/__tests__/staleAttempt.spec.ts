// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { HEARTBEAT_INTERVAL_MS } from '#core/checkLimits.ts'
import type { WorkerClaim, WorkerResult } from '#core/workerProtocol.ts'
import { checkFixture, type CheckFixture } from '#server/checks/__tests__/checkFixtures.ts'
import { finish } from '#server/checks/__tests__/escalationFixture.ts'
import { loseWorkers, startFirst } from '#server/checks/__tests__/workerReturnFixture.ts'
import { claimForWorker, pausedSeconds, recordHeartbeat } from '#server/checks/workerCommands.ts'
import { getCheck } from '#server/db/checkRepository.ts'

/** Every result a lost but alive worker may still send */
const LATE_RESULTS: [string, Partial<WorkerResult>][] = [
  ['done', { status: 'done', reply: 'Late' }],
  ['failed', { status: 'failed', error: 'Late' }],
  ['limited', { status: 'limited', limit: { kind: 'session', resetsAt: null } }],
  ['released', { status: 'released' }],
]

/**
 * Loses the worker of a check whose next run then starts.
 * @param {CheckFixture} fixture - Fixture
 * @returns {{ old: WorkerClaim; current: WorkerClaim }} - Claims of both runs
 */
const runTwice = (fixture: CheckFixture): { old: WorkerClaim; current: WorkerClaim } => {
  const old = startFirst(fixture)

  loseWorkers(fixture)
  fixture.advance(HEARTBEAT_INTERVAL_MS)
  const current = claimForWorker(fixture.context)!

  expect(current).toMatchObject({ checkId: old.checkId, attempt: old.attempt + 1 })
  return { old, current }
}

describe('a worker whose run was taken back', () => {
  it('gets no heartbeat through while the check waits', () => {
    const fixture = checkFixture()
    const old = startFirst(fixture)

    loseWorkers(fixture)
    expect(
      recordHeartbeat(fixture.context, old.checkId, { phase: 'reporting', attempt: old.attempt }),
    ).toBe('not_running')
    expect(getCheck(fixture.db, old.checkId)).toMatchObject({ state: 'queued', heartbeatAt: null })
  })

  it('keeps no later run alive with its heartbeats, nor does a made up attempt', () => {
    const fixture = checkFixture()
    const { old, current } = runTwice(fixture)
    const { checkId } = current
    const before = getCheck(fixture.db, checkId)

    fixture.advance(HEARTBEAT_INTERVAL_MS)

    for (const attempt of [0, old.attempt, current.attempt + 1]) {
      expect(recordHeartbeat(fixture.context, checkId, { phase: 'reporting', attempt })).toBe(
        'not_running',
      )
    }

    expect(getCheck(fixture.db, checkId)).toEqual(before)
    expect(
      recordHeartbeat(fixture.context, checkId, { phase: 'reporting', attempt: current.attempt }),
    ).toBe('ok')
    expect(getCheck(fixture.db, checkId)).toMatchObject({
      phase: 'reporting',
      heartbeatAt: fixture.context.clock().toISOString(),
    })
  })

  it.each(LATE_RESULTS)('changes nothing with a late %s result while it waits', (_, late) => {
    const fixture = checkFixture()
    const old = startFirst(fixture)

    loseWorkers(fixture)
    const before = getCheck(fixture.db, old.checkId)

    expect(finish(fixture, old, late)).toBe('not_running')
    expect(getCheck(fixture.db, old.checkId)).toEqual(before)
    expect(pausedSeconds(fixture.context)).toBeNull()
  })

  it.each(LATE_RESULTS)('changes nothing with a late %s result of an earlier run', (_, late) => {
    const fixture = checkFixture()
    const { old, current } = runTwice(fixture)
    const before = getCheck(fixture.db, current.checkId)

    expect(finish(fixture, old, late)).toBe('not_running')
    expect(getCheck(fixture.db, current.checkId)).toEqual(before)
    expect(pausedSeconds(fixture.context)).toBeNull()
    expect(finish(fixture, current)).toBe('ok')
    expect(finish(fixture, old, late)).toBe('not_running')
    expect(getCheck(fixture.db, current.checkId)).toMatchObject({ state: 'done', reply: null })
  })
})

// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

import { HEARTBEAT_STALE_MS } from '#core/checkLimits.ts'
import { MINUTE_MS } from '#core/timeUnits.ts'
import { checkFixture, type CheckFixture } from '#server/checks/__tests__/checkFixtures.ts'
import { startFirst } from '#server/checks/__tests__/workerReturnFixture.ts'
import { readChecks } from '#server/checks/readChecks.ts'
import { startChecks, type RunningChecks } from '#server/checks/startChecks.ts'
import { claimForWorker, recordHeartbeat } from '#server/checks/workerCommands.ts'
import { readConfig } from '#server/config.ts'

const CONFIG = readConfig(
  {
    SIEB_CHECKS_ENABLED: 'true',
    SIEB_MCP_ENABLED: 'true',
    SIEB_PUBLIC_URL: 'http://localhost:5173',
    SIEB_WORKER_PORT: '9300',
    SIEB_WORKER_SECRET: 'a'.repeat(32),
    SIEB_CHECK_CONCURRENCY: '2',
  },
  '/srv/sieb',
)
const ANY_PORT = 0

let running: RunningChecks | null = null

/**
 * Starts Auto-check over the database of a fixture as a restarted sieb does.
 * @param {CheckFixture} fixture - Fixture
 * @returns {RunningChecks} - Running checks on a free port
 */
const restart = ({ db, context }: CheckFixture): RunningChecks => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  running = startChecks({
    config: { ...CONFIG, checks: { ...CONFIG.checks!, workerPort: ANY_PORT } },
    db,
    clock: context.clock,
    vault: null,
  })

  return running!
}

afterEach(() => {
  running?.stop()
  running = null
  vi.restoreAllMocks()
})

describe('startChecks', () => {
  it('takes the concurrency from the configuration', () => {
    expect(readChecks(restart(checkFixture()).context).concurrency).toBe(2)
  })

  it('leaves running checks to their workers after an outage of sieb', () => {
    const fixture = checkFixture({ concurrency: 2 })
    const claims = [startFirst(fixture), claimForWorker(fixture.context)!]
    const ids = claims.map(({ checkId }) => checkId)

    fixture.advance(10 * MINUTE_MS)
    const { context } = restart(fixture)

    expect(readChecks(context).running.map(({ id }) => id)).toEqual(ids)
    fixture.advance(HEARTBEAT_STALE_MS)
    expect(recordHeartbeat(context, ids[0]!, { phase: 'investigating', attempt: 1 })).toBe('ok')

    // the worker of the second one did not survive the outage
    fixture.advance(1)
    expect(readChecks(context)).toMatchObject({
      running: [{ id: ids[0] }],
      queued: [{ id: ids[1], workerReturns: 1 }],
    })
  })

  it('returns a check whose total time passed meanwhile to the queue', () => {
    const fixture = checkFixture()
    const { checkId } = startFirst(fixture)

    fixture.advance(30 * MINUTE_MS)

    const { running: stillRunning, queued, recent } = readChecks(restart(fixture).context)

    expect(stillRunning).toEqual([])
    expect(queued[0]).toMatchObject({ id: checkId, workerReturns: 1 })
    expect(recent).toEqual([])
  })
})

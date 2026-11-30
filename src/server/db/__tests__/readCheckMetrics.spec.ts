// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { DAY_MS } from '#core/timeUnits.ts'
import { USAGE_LIMITS } from '#core/usageLimit.ts'
import { checkFixture } from '#server/checks/__tests__/checkFixtures.ts'
import { cancelForUser, queueForUser } from '#server/checks/userCommands.ts'
import { recordResult } from '#server/checks/recordResult.ts'
import { release, startFirst } from '#server/checks/__tests__/workerReturnFixture.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'
import { deleteOldChecks } from '#server/db/deleteOldChecks.ts'
import { readCheckMetrics } from '#server/db/readCheckMetrics.ts'

const NO_HITS = Object.fromEntries(USAGE_LIMITS.map((limit) => [limit, 0]))

describe('readCheckMetrics', () => {
  it('counts the checks per state and sums the done and failed durations', () => {
    const { context, db, findings, advance } = checkFixture()

    expect(readCheckMetrics(db, null, context.clock())).toEqual({
      open: { queued: 0, running: 0 },
      finished: { done: 0, failed: 0, cancelled: 0 },
      durationSecondsSum: 0,
      durationCount: 0,
      limitHits: NO_HITS,
      workerReturns: 0,
      paused: false,
      workerOnline: null,
    })

    queueForUser(context, 'alice', [findings.nginx])
    const first = claimForWorker(context)?.checkId ?? 0

    advance(5000)
    recordResult(context, first, {
      status: 'done',
      error: null,
      durationMs: 4500,
      attempt: 1,
      usage: null,
      reply: null,
    })
    queueForUser(context, 'alice', [findings.nginx])
    const second = claimForWorker(context)?.checkId ?? 0

    advance(20_000)
    recordResult(context, second, {
      status: 'failed',
      error: 'boom',
      durationMs: 20_000,
      attempt: 1,
      usage: null,
      reply: null,
    })
    const [cancelled] = queueForUser(context, 'bob', [findings.redis]).queued

    cancelForUser(context, 'bob', cancelled?.id ?? 0)
    queueForUser(context, 'alice', [findings.nginx, findings.redis])
    claimForWorker(context)

    expect(readCheckMetrics(db, true, context.clock())).toEqual({
      open: { queued: 1, running: 1 },
      finished: { done: 1, failed: 1, cancelled: 1 },
      durationSecondsSum: 24.5,
      durationCount: 2,
      limitHits: NO_HITS,
      workerReturns: 0,
      paused: false,
      workerOnline: true,
    })
  })

  it('counts every worker return, also of queued checks and of checks the retention deleted', () => {
    const fixture = checkFixture()
    const { context, db, findings, advance } = fixture

    release(fixture, startFirst(fixture))
    expect(readCheckMetrics(db, true, context.clock())).toMatchObject({
      open: { queued: 2, running: 0 },
      workerReturns: 1,
    })

    release(fixture, claimForWorker(context)!)
    cancelForUser(context, 'alice', claimForWorker(context)?.checkId ?? 0)
    advance(DAY_MS)
    queueForUser(context, 'alice', [findings.nginx])
    release(fixture, claimForWorker(context)!)

    expect(deleteOldChecks(db, context.clock())).toBe(1)
    expect(readCheckMetrics(db, true, context.clock())).toMatchObject({
      finished: { cancelled: 1 },
      workerReturns: 3,
    })
  })
})

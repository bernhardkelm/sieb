// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { MAX_CHECK_CONCURRENCY } from '#core/checkLimits.ts'
import { DAY_MS } from '#core/timeUnits.ts'
import { MAX_READ_LIMIT_HITS, MIN_PAUSE_MS } from '#core/usageLimit.ts'
import { checkFixture, START } from '#server/checks/__tests__/checkFixtures.ts'
import { readUsage } from '#server/checks/readUsage.ts'
import { listLimitHits } from '#server/db/limitHitViews.ts'
import { deleteOldLimitHits } from '#server/db/limitTotals.ts'
import { readCheckMetrics } from '#server/db/readCheckMetrics.ts'

const COUNT = MAX_READ_LIMIT_HITS + 1000
const STEP_MS = 10_000

/**
 * Stores one session hit per STEP_MS up to START.
 * @param {number} echo - 1 for hits that all repeat an earlier one
 * @returns {ReturnType<typeof checkFixture>} - Fixture
 */
const flooded = (echo = 0): ReturnType<typeof checkFixture> => {
  const fixture = checkFixture()
  const insert = fixture.db.prepare(
    `INSERT INTO check_limit_hits (hit_at, check_id, limit_kind, resets_at, paused_until, streak,
       requeued, duration_ms, echo) VALUES (?, 1, 'session', ?, ?, 0, 1, 1, ?)`,
  )

  for (let index = COUNT; index > 0; index -= 1) {
    const at = START.getTime() - index * STEP_MS
    const reset = new Date(at + 1).toISOString()

    insert.run(new Date(at).toISOString(), reset, reset, echo)
  }

  return fixture
}

describe('stored limit hits', () => {
  it('are read up to a cap, the newest ones, oldest first', () => {
    const { db } = flooded()
    const hits = listLimitHits(db, new Date(START.getTime() - 30 * DAY_MS))

    expect(hits).toHaveLength(MAX_READ_LIMIT_HITS)
    expect(hits.at(-1)?.hitAt).toBe(new Date(START.getTime() - STEP_MS).toISOString())
    expect(Date.parse(hits[0]!.hitAt)).toBeLessThan(Date.parse(hits[1]!.hitAt))
  })

  it('are counted without the cap, also after the retention', () => {
    const { db } = flooded()

    expect(readCheckMetrics(db, true, START).limitHits.session).toBe(COUNT)
    deleteOldLimitHits(db, new Date(START.getTime() - 100 * STEP_MS))
    expect(readCheckMetrics(db, true, START).limitHits.session).toBe(COUNT)
  })

  it('leave the usage overview working', () => {
    const { context } = flooded()
    const { limits, windows } = readUsage(context, 'UTC')

    expect(limits.counts).toEqual([{ limit: 'session', hits: MAX_READ_LIMIT_HITS }])
    expect(windows.last30Days.stoppedRuns).toBe(MAX_READ_LIMIT_HITS)
  })

  it('are read as stopped runs up to the cap when they repeat a limit, and count as no limit', () => {
    const { context } = flooded(1)
    const { limits, windows } = readUsage(context, 'UTC')

    expect(limits.counts).toEqual([])
    expect(windows.last30Days.stoppedRuns).toBe(MAX_READ_LIMIT_HITS)
  })

  it('fit the cap for 30 days without anybody resuming, one per run and pause', () => {
    expect(((30 * DAY_MS) / MIN_PAUSE_MS) * MAX_CHECK_CONCURRENCY).toBeLessThanOrEqual(
      MAX_READ_LIMIT_HITS,
    )
  })
})

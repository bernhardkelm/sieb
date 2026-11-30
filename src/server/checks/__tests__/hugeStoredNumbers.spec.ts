// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

import {
  MAX_CHECK_DURATION_MS,
  MAX_RUN_COST_USD,
  MAX_RUN_TOKENS,
  MAX_RUN_TURNS,
} from '#core/checkLimits.ts'
import { DAY_MS } from '#core/timeUnits.ts'
import { checkFixture, insertEndedCheck, START } from '#server/checks/__tests__/checkFixtures.ts'
import { startCheckRetention } from '#server/checks/checkRetention.ts'
import { readDetail } from '#server/checks/readChecks.ts'
import { readUsage } from '#server/checks/readUsage.ts'
import { deleteOldChecks } from '#server/db/deleteOldChecks.ts'
import { readCheckMetrics } from '#server/db/readCheckMetrics.ts'

const HUGE = Number.MAX_SAFE_INTEGER
const HUGE_USAGE = JSON.stringify({
  inputTokens: HUGE,
  outputTokens: HUGE,
  cacheReadTokens: HUGE,
  cacheCreationTokens: HUGE,
  costUsd: Number.MAX_VALUE,
  turns: HUGE,
})

/**
 * Stores checks with the largest run time and usage a row can hold, as if stored without the caps.
 * @param {ReturnType<typeof checkFixture>['db']} db - Database
 * @param {number} count - Checks
 * @returns {void}
 */
const insertHuge = (db: ReturnType<typeof checkFixture>['db'], count: number): void => {
  for (let index = 0; index < count; index += 1) {
    insertEndedCheck(db, { durationMs: HUGE })
  }

  db.prepare('UPDATE checks SET usage = ?').run(HUGE_USAGE)
}

/**
 * Stores a limit hit that stopped a run with the same numbers.
 * @param {ReturnType<typeof checkFixture>['db']} db - Database
 * @returns {void}
 */
const insertHugeHit = (db: ReturnType<typeof checkFixture>['db']): void => {
  const at = START.toISOString()

  db.prepare(
    `INSERT INTO check_limit_hits (hit_at, check_id, limit_kind, paused_until, streak, requeued,
       started_at, duration_ms, usage) VALUES (?, 1, 'session', ?, 1, 1, ?, ?, ?)`,
  ).run(at, at, at, HUGE, HUGE_USAGE)
}

describe('stored run times and usage beyond any real run', () => {
  it('never make the metrics fail, before and after the retention', () => {
    const { db } = checkFixture()

    insertHuge(db, 2)
    expect(readCheckMetrics(db, true, START)).toMatchObject({
      durationSecondsSum: (2 * MAX_CHECK_DURATION_MS) / 1000,
      durationCount: 2,
    })
    expect(deleteOldChecks(db, new Date(START.getTime() + DAY_MS))).toBe(2)
    expect(readCheckMetrics(db, true, START)).toMatchObject({
      finished: { done: 2 },
      durationSecondsSum: (2 * MAX_CHECK_DURATION_MS) / 1000,
      durationCount: 2,
    })
  })

  it('are deleted batch by batch', () => {
    const { db } = checkFixture()
    const cutoff = new Date(START.getTime() + DAY_MS)

    insertHuge(db, 2000)
    expect([deleteOldChecks(db, cutoff), deleteOldChecks(db, cutoff)]).toEqual([1000, 1000])
    expect(deleteOldChecks(db, cutoff)).toBe(0)
  })

  it('survive a total that is already at the end of its range', () => {
    const { db } = checkFixture()

    db.exec(
      `INSERT INTO deleted_check_totals (state, checks, duration_ms, timed_checks)
       VALUES ('done', 1, 9223372036854775807, 1)`,
    )
    expect(readCheckMetrics(db, true, START).durationCount).toBe(1)
    insertHuge(db, 1)
    expect(deleteOldChecks(db, new Date(START.getTime() + DAY_MS))).toBe(1)
    expect(readCheckMetrics(db, true, START).durationSecondsSum).toBe(HUGE / 1000)
  })

  it('are capped in the usage overview, stopped runs included, and in the detail', () => {
    const { db, context } = checkFixture()

    insertHuge(db, 2)
    insertHugeHit(db)
    expect(readUsage(context, 'UTC').windows.last30Days).toMatchObject({
      checks: 2,
      stoppedRuns: 1,
      inputTokens: 3 * MAX_RUN_TOKENS,
      outputTokens: 3 * MAX_RUN_TOKENS,
      cacheTokens: 6 * MAX_RUN_TOKENS,
      costUsd: 3 * MAX_RUN_COST_USD,
      runtimeMs: 3 * MAX_CHECK_DURATION_MS,
      averageDurationMs: MAX_CHECK_DURATION_MS,
    })
    expect(readDetail(context, 1)).toMatchObject({
      durationMs: MAX_CHECK_DURATION_MS,
      usage: { turns: MAX_RUN_TURNS, costUsd: MAX_RUN_COST_USD },
    })
  })
})

describe('startCheckRetention', () => {
  it('runs every step although one fails', () => {
    const { db, context } = checkFixture()
    const log = vi.fn<(message: string) => void>()

    insertEndedCheck(db)
    insertHugeHit(db)
    db.exec(`INSERT INTO check_host_lists (hash, list) VALUES ('${'a'.repeat(64)}', '{}')`)
    db.exec(
      `CREATE TRIGGER broken BEFORE DELETE ON checks BEGIN SELECT RAISE(ABORT, 'broken'); END`,
    )
    startCheckRetention({
      db,
      clock: () => new Date(context.clock().getTime() + 400 * DAY_MS),
      retentionDays: 180,
      log,
    }).stop()

    expect(log.mock.calls).toEqual([['[sieb] check cleanup failed: broken']])
    expect(db.prepare('SELECT COUNT(*) AS n FROM checks').get()).toEqual({ n: 1 })
    expect(db.prepare('SELECT COUNT(*) AS n FROM check_limit_hits').get()).toEqual({ n: 0 })
    expect(db.prepare('SELECT COUNT(*) AS n FROM check_host_lists').get()).toEqual({ n: 0 })
  })
})

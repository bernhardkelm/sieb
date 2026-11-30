// @vitest-environment node
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'

import { USAGE_LIMITS } from '#core/usageLimit.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import { readPause } from '#server/db/limitHits.ts'
import { deleteOldLimitHits, readLimitTotals } from '#server/db/limitTotals.ts'
import { MIGRATIONS, runMigrations, schemaVersion } from '#server/db/migrations.ts'
import { MIGRATION_24 } from '#server/db/migrations/migration24.ts'
import { MIGRATION_25 } from '#server/db/migrations/migration25.ts'
import { MEMORY_DB, openDatabase } from '#server/db/openDatabase.ts'

describe('migration 24', () => {
  it('keeps every check and starts without a pause', () => {
    const db = new DatabaseSync(MEMORY_DB)

    runMigrations(db, MIGRATIONS.slice(0, 23))
    db.exec(
      `INSERT INTO checks (id, finding_id, vuln_id, image_ref, requested_by, created_at)
       VALUES (9, 5, 'CVE-5', 'img/a', 'bob', 't')`,
    )
    expect(MIGRATIONS.indexOf(MIGRATION_24)).toBe(23)
    runMigrations(db)

    expect(schemaVersion(db)).toBe(MIGRATIONS.length)
    expect(getCheck(db, 9)).toMatchObject({ state: 'queued', limitReturns: 0 })
    expect(readPause(db, new Date())).toBeNull()
    expect(readLimitTotals(db)).toEqual(Object.fromEntries(USAGE_LIMITS.map((l) => [l, 0])))
  })
})

describe('migration 25', () => {
  it('keeps every hit, without settings', () => {
    const db = new DatabaseSync(MEMORY_DB)

    runMigrations(db, MIGRATIONS.slice(0, 24))
    db.exec(
      `INSERT INTO check_limit_hits (hit_at, check_id, limit_kind, paused_until, streak, requeued)
       VALUES ('t', 1, 'session', 't', 1, 1)`,
    )
    expect(MIGRATIONS.indexOf(MIGRATION_25)).toBe(24)
    runMigrations(db)

    expect(db.prepare('SELECT hit_at, run_settings FROM check_limit_hits').all()).toEqual([
      { hit_at: 't', run_settings: null },
    ])
  })
})

describe('deleteOldLimitHits', () => {
  it('deletes hits before the cutoff and keeps counting them', () => {
    const db = openDatabase(MEMORY_DB)

    for (const [at, limit] of [
      ['2026-01-01T00:00:00.000Z', 'session'],
      ['2026-01-02T00:00:00.000Z', 'weekly'],
      ['2026-05-01T00:00:00.000Z', 'session'],
    ] as const) {
      db.prepare(
        `INSERT INTO check_limit_hits (hit_at, check_id, limit_kind, paused_until, streak, requeued)
         VALUES (?, 1, ?, ?, 1, 1)`,
      ).run(at, limit, at)
    }

    const before = readLimitTotals(db)

    deleteOldLimitHits(db, new Date('2026-03-01T00:00:00.000Z'))
    deleteOldLimitHits(db, new Date('2026-03-01T00:00:00.000Z'))
    expect(db.prepare('SELECT COUNT(*) AS n FROM check_limit_hits').get()).toEqual({ n: 1 })
    expect(readLimitTotals(db)).toEqual(before)
    expect(before).toMatchObject({ session: 2, weekly: 1, opus: 0 })
  })
})

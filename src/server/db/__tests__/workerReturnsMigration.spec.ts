// @vitest-environment node
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'

import { getCheck } from '#server/db/checkRepository.ts'
import { getCheckView } from '#server/db/checkViews.ts'
import { deleteOldChecks } from '#server/db/deleteOldChecks.ts'
import { MIGRATIONS, runMigrations, schemaVersion } from '#server/db/migrations.ts'
import { MIGRATION_28 } from '#server/db/migrations/migration28.ts'
import { MEMORY_DB } from '#server/db/openDatabase.ts'

const AT = '2026-06-01T12:00:00.000Z'

/** A running check in its third run, a queued, a returned and a done one, a hit and deleted checks */
const FILLED = `
  INSERT INTO checks (id, finding_id, vuln_id, image_ref, requested_by, state, phase, created_at,
    started_at, finished_at, heartbeat_at, token_id, limit_returns)
  VALUES (3, 1, 'CVE-1', 'img/a', 'alice', 'running', 'investigating', '${AT}', '${AT}', NULL, '${AT}', 9, 2),
         (4, 2, 'CVE-2', 'img/a', 'alice', 'queued', NULL, '${AT}', NULL, NULL, NULL, NULL, 0),
         (5, 3, 'CVE-3', 'img/a', 'bob', 'queued', NULL, '${AT}', NULL, NULL, NULL, NULL, 1),
         (6, 4, 'CVE-4', 'img/a', 'bob', 'done', NULL, '${AT}', '${AT}', '${AT}', '${AT}', 8, 0);
  INSERT INTO check_limit_hits (hit_at, check_id, limit_kind, paused_until, streak, requeued)
  VALUES ('${AT}', 3, 'session', '${AT}', 1, 1);
  INSERT INTO deleted_check_totals VALUES ('failed', 5, 100, 5);
`

/**
 * Opens a filled database as it stands after schema step 27, with foreign keys on.
 * @returns {DatabaseSync} - Database
 */
const openVersion27 = (): DatabaseSync => {
  const db = new DatabaseSync(MEMORY_DB)

  db.exec('PRAGMA foreign_keys = ON')
  runMigrations(db, MIGRATIONS.slice(0, 27))
  db.exec(FILLED)
  return db
}

/**
 * Reads the rows of a table.
 * @param {DatabaseSync} db - Database
 * @param {string} table - Table name
 * @returns {Record<string, unknown>[]} - Rows in storage order
 */
const rowsOf = (db: DatabaseSync, table: string): Record<string, unknown>[] =>
  db.prepare(`SELECT * FROM ${table}`).all()

describe('migration 28', () => {
  it('keeps every row and counts the runs before it as limit returns', () => {
    const db = openVersion27()
    const before = {
      checks: rowsOf(db, 'checks'),
      hits: rowsOf(db, 'check_limit_hits'),
      totals: rowsOf(db, 'deleted_check_totals'),
      sequence: rowsOf(db, 'sqlite_sequence'),
    }

    expect(MIGRATIONS.indexOf(MIGRATION_28)).toBe(27)
    runMigrations(db)

    expect(schemaVersion(db)).toBe(MIGRATIONS.length)
    expect(rowsOf(db, 'checks')).toEqual(
      before.checks.map((row) => ({
        ...row,
        attempt: row.limit_returns,
        worker_returns: 0,
        returned_token_id: null,
      })),
    )
    expect(rowsOf(db, 'check_limit_hits')).toEqual(before.hits.map((row) => ({ ...row, echo: 0 })))
    expect(rowsOf(db, 'deleted_check_totals')).toEqual(
      before.totals.map((row) => ({ ...row, worker_returns: 0 })),
    )
    expect(rowsOf(db, 'sqlite_sequence')).toEqual(before.sequence)
    expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
    expect([3, 4, 5, 6].map((id) => getCheck(db, id)?.attempt)).toEqual([2, 0, 1, 0])
    expect(getCheck(db, 3)).toMatchObject({ workerReturns: 0, returnedTokenId: null })
    expect(getCheckView(db, 5)).toMatchObject({ limitReturns: 1, workerReturns: 0 })
  })

  it('allows several running checks, still one open check per finding', () => {
    const db = openVersion27()
    const start = (): void => {
      db.exec(
        `UPDATE checks SET state = 'running', started_at = '${AT}', heartbeat_at = '${AT}'
         WHERE id = 4`,
      )
    }

    expect(start).toThrow(/UNIQUE/)
    runMigrations(db)
    expect(start).not.toThrow()
    expect(() =>
      db.exec(
        `INSERT INTO checks (finding_id, vuln_id, image_ref, requested_by, created_at)
         VALUES (2, 'CVE-2', 'img/a', 'bob', '${AT}')`,
      ),
    ).toThrow(/UNIQUE/)
  })

  it('refuses malformed values of the new columns', () => {
    const db = openVersion27()

    runMigrations(db)

    for (const sql of [
      'UPDATE checks SET attempt = -1',
      'UPDATE checks SET worker_returns = -1',
      'UPDATE check_limit_hits SET echo = 2',
      'UPDATE deleted_check_totals SET worker_returns = -1',
    ]) {
      expect(() => db.exec(sql)).toThrow(/CHECK/)
    }

    for (const sql of [
      'UPDATE checks SET attempt = NULL',
      'UPDATE checks SET worker_returns = NULL',
      'UPDATE check_limit_hits SET echo = NULL',
      'UPDATE deleted_check_totals SET worker_returns = NULL',
    ]) {
      expect(() => db.exec(sql)).toThrow(/NOT NULL/)
    }

    expect(() => db.exec('UPDATE checks SET returned_token_id = 7 WHERE id = 4')).not.toThrow()
  })

  it('lets the retention add to totals stored before it', () => {
    const db = openVersion27()

    runMigrations(db)
    expect(deleteOldChecks(db, new Date(Date.parse(AT) + 1))).toBe(1)
    expect(
      db.prepare('SELECT state, checks, worker_returns FROM deleted_check_totals').all(),
    ).toEqual([
      { state: 'failed', checks: 5, worker_returns: 0 },
      { state: 'done', checks: 1, worker_returns: 0 },
    ])
  })
})

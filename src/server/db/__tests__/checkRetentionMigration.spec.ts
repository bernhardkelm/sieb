// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { DatabaseSync } from 'node:sqlite'

import { accessColumn } from '#server/db/__tests__/proposalAccessColumn.ts'
import { MIGRATIONS, runMigrations, schemaVersion } from '#server/db/migrations.ts'
import { MIGRATION_21 } from '#server/db/migrations/migration21.ts'
import { MIGRATION_22 } from '#server/db/migrations/migration22.ts'
import { MEMORY_DB } from '#server/db/openDatabase.ts'

const USAGE = JSON.stringify({ inputTokens: 1, outputTokens: 2, costUsd: 0.1, turns: 3 })

/**
 * Opens a database at schema step 21 with foreign keys on, as production holds it.
 * @returns {DatabaseSync} - Database before migration 22
 */
const openVersion21 = (): DatabaseSync => {
  const db = new DatabaseSync(MEMORY_DB)

  db.exec('PRAGMA foreign_keys = ON')
  runMigrations(db, MIGRATIONS.slice(0, MIGRATIONS.indexOf(MIGRATION_21) + 1))
  return db
}

/**
 * Applies migration 22 and nothing after it.
 * @param {DatabaseSync} db - Database at schema step 21
 * @returns {void}
 */
const migrate = (db: DatabaseSync): void => {
  runMigrations(db, MIGRATIONS.slice(0, MIGRATIONS.indexOf(MIGRATION_22) + 1))
}

/**
 * Inserts a proposal filed by a check.
 * @param {DatabaseSync} db - Database
 * @param {number} checkId - Check id
 * @returns {void}
 */
const insertCheckProposal = (db: DatabaseSync, checkId: number): void => {
  db.prepare(
    `INSERT INTO decision_proposals (vuln_id, scope, image_refs, target_key, verdict, summary,
       confidence, evidence, unknowns, refs, evidence_basis, ${accessColumn(db)}, proposed_by,
       proposed_via, token_id, client_label, basis_decisions, created_at, check_id)
     VALUES ('CVE-1', 'image', '["img/a"]', '["img/a"]', 'needs_patch', 'Reachable.', 'high',
       '[]', '[]', '[]', '["image"]', '[]', 'alice', 'token', ?, ?, '[]', 't', ?)`,
  ).run(checkId, `Auto-check #${checkId}`, checkId)
}

/**
 * Inserts checks in every state, with all columns of a finished one.
 * @param {DatabaseSync} db - Database at schema step 21
 * @returns {void}
 */
const insertChecks = (db: DatabaseSync): void => {
  db.prepare(
    `INSERT INTO checks (id, finding_id, vuln_id, image_ref, requested_by, state, phase, created_at,
       started_at, finished_at, heartbeat_at, token_id, proposal_id, error, duration_ms, usage,
       reply, pulled_digest, pulled_images, source)
     VALUES (3, 1, 'CVE-1', 'img/a', 'alice', 'failed', 'reporting', 't', 't', 't', 't', 8, 1,
       'boom', 4500, ?, 'reply', 'sha256:a', '[{"digest":"sha256:a","tag":null}]', '{"ref":"x"}')`,
  ).run(USAGE)
  db.exec(
    `INSERT INTO checks (id, finding_id, vuln_id, image_ref, requested_by, state, created_at,
       started_at, finished_at)
     VALUES (4, 2, 'CVE-2', 'img/a', 'bob', 'cancelled', 't', NULL, 't'),
            (6, 3, 'CVE-3', 'img/a', 'bob', 'done', 't', 't', 't');
     INSERT INTO checks (id, finding_id, vuln_id, image_ref, requested_by, state, phase, created_at,
       started_at, heartbeat_at, token_id)
     VALUES (7, 4, 'CVE-4', 'img/a', 'bob', 'running', 'preparing', 't', 't', 't', 9);
     INSERT INTO checks (id, finding_id, vuln_id, image_ref, requested_by, created_at)
     VALUES (9, 5, 'CVE-5', 'img/a', 'bob', 't');`,
  )
}

/**
 * Reads every check.
 * @param {DatabaseSync} db - Database
 * @returns {unknown[]} - Rows by id
 */
const allChecks = (db: DatabaseSync): unknown[] =>
  db.prepare('SELECT * FROM checks ORDER BY id').all()

/**
 * Lists the indexes of the checks table.
 * @param {DatabaseSync} db - Database
 * @returns {unknown[]} - Name and SQL
 */
const indexesOf = (db: DatabaseSync): unknown[] =>
  db
    .prepare(
      "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'checks' ORDER BY name",
    )
    .all()

describe('migration 22', () => {
  it('follows migration 21 as the twenty-second step', () => {
    expect(MIGRATIONS.indexOf(MIGRATION_22)).toBe(21)
  })

  it('keeps every check, the indexes and the references to checks', () => {
    const db = openVersion21()

    insertChecks(db)
    insertCheckProposal(db, 3)
    const before = { checks: allChecks(db), indexes: indexesOf(db) }

    migrate(db)

    expect(schemaVersion(db)).toBe(22)
    expect(allChecks(db)).toEqual(before.checks)
    expect(indexesOf(db)).toEqual(before.indexes)
    expect(before.indexes).toHaveLength(4)
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
    expect(db.prepare('SELECT check_id, client_label FROM decision_proposals').get()).toEqual({
      check_id: 3,
      client_label: 'Auto-check #3',
    })
    expect(
      db.prepare("SELECT name FROM sqlite_master WHERE name = 'checks_next'").get(),
    ).toBeUndefined()
  })

  it('keeps the constraints of the checks table', () => {
    const db = openVersion21()

    insertChecks(db)
    migrate(db)

    expect(() => db.exec(`UPDATE checks SET state = 'paused' WHERE id = 3`)).toThrow(/CHECK/)
    expect(() => db.exec(`UPDATE checks SET pulled_images = 'x' WHERE id = 3`)).toThrow(/CHECK/)
    expect(() => db.exec(`UPDATE checks SET source = '[]' WHERE id = 3`)).toThrow(/CHECK/)
    expect(() => db.exec(`UPDATE checks SET finding_id = 'x' WHERE id = 3`)).toThrow(/cannot store/)
    expect(() =>
      db.exec(
        `INSERT INTO checks (finding_id, vuln_id, image_ref, requested_by, created_at)
         VALUES (5, 'CVE-5', 'img/a', 'bob', 't')`,
      ),
    ).toThrow(/UNIQUE/)
  })

  it('never hands out the id of a deleted check again', () => {
    const db = openVersion21()

    insertChecks(db)
    migrate(db)
    db.exec('DELETE FROM checks')
    db.exec(
      `INSERT INTO checks (finding_id, vuln_id, image_ref, requested_by, created_at)
       VALUES (1, 'CVE-1', 'img/a', 'alice', 't')`,
    )

    expect(db.prepare('SELECT id FROM checks').get()).toEqual({ id: 10 })
  })

  it('starts above the check ids that proposals name, also without any check', () => {
    const db = openVersion21()

    insertCheckProposal(db, 41)
    migrate(db)
    db.exec(
      `INSERT INTO checks (finding_id, vuln_id, image_ref, requested_by, created_at)
       VALUES (1, 'CVE-1', 'img/a', 'alice', 't')`,
    )

    expect(db.prepare('SELECT id FROM checks').get()).toEqual({ id: 42 })
    expect(db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'checks'").all()).toEqual([
      { seq: 42 },
    ])
  })
})

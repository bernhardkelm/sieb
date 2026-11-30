// @vitest-environment node
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'

import { getCheck } from '#server/db/checkRepository.ts'
import { readCheckDetail } from '#server/db/checkDetail.ts'
import { readCheckSettings } from '#server/db/checkSettingsRepository.ts'
import { readClaimSettings } from '#server/db/claimSettings.ts'
import { buildModelInput } from '#core/__tests__/modelInput.ts'
import { MIGRATIONS, runMigrations, schemaVersion } from '#server/db/migrations.ts'
import { MIGRATION_23 } from '#server/db/migrations/migration23.ts'
import { MEMORY_DB } from '#server/db/openDatabase.ts'

const PLAIN = { escalated: false, privateAccess: false }
const HASH = 'a'.repeat(64)

/**
 * Opens a database that ran migrations 1 to 22 and holds a check in every state.
 * @returns {DatabaseSync} - Database before migration 23
 */
const openVersion22 = (): DatabaseSync => {
  const db = new DatabaseSync(MEMORY_DB)

  db.exec('PRAGMA foreign_keys = ON')
  runMigrations(db, MIGRATIONS.slice(0, 22))
  db.exec(
    `INSERT INTO checks (id, finding_id, vuln_id, image_ref, requested_by, state, phase, created_at,
       started_at, finished_at, heartbeat_at, token_id, error, duration_ms, usage, reply, source)
     VALUES (3, 1, 'CVE-1', 'img/a', 'alice', 'failed', 'reporting', 't', 't', 't', 't', 8, 'boom',
       4500, '{"turns":3}', 'reply', '{"ref":"x"}');
     INSERT INTO checks (id, finding_id, vuln_id, image_ref, requested_by, state, created_at,
       started_at, finished_at)
     VALUES (4, 2, 'CVE-2', 'img/a', 'bob', 'cancelled', 't', NULL, 't'),
            (6, 3, 'CVE-3', 'img/a', 'bob', 'done', 't', 't', 't');
     INSERT INTO checks (id, finding_id, vuln_id, image_ref, requested_by, state, phase, created_at,
       started_at, heartbeat_at, token_id)
     VALUES (7, 4, 'CVE-4', 'img/a', 'bob', 'running', 'preparing', 't', 't', 't', 9);
     INSERT INTO checks (id, finding_id, vuln_id, image_ref, requested_by, created_at)
     VALUES (9, 5, 'CVE-5', 'img/a', 'bob', 't');
     INSERT INTO deleted_check_totals VALUES ('done', 5, 100, 5);`,
  )

  return db
}

describe('migration 23', () => {
  it('follows migration 22 and keeps every check, the sequence and the integrity', () => {
    const db = openVersion22()
    const before = db.prepare('SELECT * FROM checks ORDER BY id').all()
    const sequence = db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'checks'").get()

    expect(MIGRATIONS.indexOf(MIGRATION_23)).toBe(22)
    runMigrations(db)

    expect(schemaVersion(db)).toBe(MIGRATIONS.length)
    expect(db.prepare('SELECT * FROM checks ORDER BY id').all()).toEqual(
      before.map((row) => ({
        ...row,
        run_settings: null,
        host_list_hash: null,
        limit_returns: 0,
        attempt: 0,
        worker_returns: 0,
        returned_token_id: null,
        tier: null,
        escalated_from: null,
        escalated_proposal_id: null,
        cancel_reason: null,
      })),
    )
    expect(db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'checks'").get()).toEqual(
      sequence,
    )
    expect(db.prepare('SELECT checks FROM deleted_check_totals').get()).toEqual({ checks: 5 })
    expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
  })

  it('leaves the worker in charge and older checks without settings', () => {
    const db = openVersion22()

    runMigrations(db, MIGRATIONS.slice(0, 26))

    expect(readCheckSettings(db)).toEqual({
      models: buildModelInput({ version: 0 }),
      webHosts: { version: 0, source: 'worker', disabled: [], own: [] },
    })
    expect(
      readClaimSettings(db, { kev: true, severity: 'Critical', exposure: 'public' }, PLAIN)
        .settings,
    ).toEqual({ model: null, effort: null, webHosts: null })

    runMigrations(db)
    expect(getCheck(db, 7)).toMatchObject({ settings: null, hostListHash: null })
    expect(readCheckDetail(db, 6)?.settings).toBeNull()
  })

  it('refuses changes to the log, a second settings row and malformed columns', () => {
    const db = openVersion22()

    runMigrations(db, MIGRATIONS.slice(0, 26))
    db.exec(
      `INSERT INTO check_settings_changes (changed_at, changed_by, kind) VALUES ('t', 'a', 'model')`,
    )

    expect(() => db.exec(`UPDATE check_settings_changes SET changed_by = 'b'`)).toThrow(
      /append-only/,
    )
    expect(() => db.exec('DELETE FROM check_settings_changes')).toThrow(/append-only/)
    const replace = db.prepare(
      `INSERT OR REPLACE INTO check_settings_changes (id, changed_at, changed_by, kind)
       VALUES (?, 't', 'mallory', 'model')`,
    )

    expect(() => replace.run(1)).toThrow(/append-only/)
    expect(() => replace.run(-1)).toThrow(/CHECK/)
    replace.run(2)
    expect(() =>
      db.exec(
        `INSERT INTO check_settings_changes (id, changed_at, changed_by, kind)
         VALUES (1, 't', 'mallory', 'model') ON CONFLICT (id) DO UPDATE SET changed_by = 'mallory'`,
      ),
    ).toThrow(/append-only/)
    db.exec(
      `INSERT INTO check_settings_changes (changed_at, changed_by, kind) VALUES ('t', 'b', 'model')`,
    )
    expect(
      db.prepare('SELECT id, changed_by AS by FROM check_settings_changes ORDER BY id').all(),
    ).toEqual([
      { id: 1, by: 'a' },
      { id: 2, by: 'mallory' },
      { id: 3, by: 'b' },
    ])
    expect(() => db.exec('INSERT INTO check_settings (id) VALUES (2)')).toThrow(/CHECK/)
    expect(() => db.exec(`UPDATE checks SET run_settings = '[]'`)).toThrow(/CHECK/)
    expect(() => db.exec(`UPDATE checks SET host_list_hash = 'short'`)).toThrow(/CHECK/)
    expect(() => db.exec(`INSERT INTO check_host_lists VALUES ('${HASH}', '[]')`)).toThrow(/CHECK/)
    expect(() =>
      db.exec(`INSERT INTO check_web_hosts VALUES ('allowed', 'a.org', 'alice', 't', 0)`),
    ).toThrow(/CHECK/)
  })
})

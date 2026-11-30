// @vitest-environment node
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'

import { buildInitialModels, buildModelInput } from '#core/__tests__/modelInput.ts'
import { SYSTEM_ACTOR } from '#core/decisionEvent.ts'
import { readSettingsChanges } from '#server/db/checkSettingsChanges.ts'
import { readCheckSettings } from '#server/db/checkSettingsRepository.ts'
import { MIGRATIONS, runMigrations, schemaVersion } from '#server/db/migrations.ts'
import { MIGRATION_27 } from '#server/db/migrations/migration27.ts'
import { MEMORY_DB, openDatabase } from '#server/db/openDatabase.ts'
import { saveModelSettings } from '#server/db/saveModelSettings.ts'
import { saveWebHostSettings } from '#server/db/saveWebHostSettings.ts'

const AT = new Date('2026-06-01T12:00:00.000Z')
const INITIAL = buildInitialModels()

/**
 * Opens a database as it stands after schema step 26, with foreign keys on.
 * @returns {DatabaseSync} - Database nobody saved model settings in
 */
const openVersion26 = (): DatabaseSync => {
  const db = new DatabaseSync(MEMORY_DB)

  db.exec('PRAGMA foreign_keys = ON')
  runMigrations(db, MIGRATIONS.slice(0, 26))
  return db
}

/**
 * Reads everything the migration may touch.
 * @param {DatabaseSync} db - Database
 * @returns {unknown[]} - Rows per table
 */
const settingsRows = (db: DatabaseSync): unknown[] =>
  ['check_settings', 'check_model_choices', 'check_settings_changes'].map((table) =>
    db.prepare(`SELECT * FROM ${table}`).all(),
  )

describe('migration 27', () => {
  it('stores and logs the initial choices on a fresh database', () => {
    const db = openDatabase(MEMORY_DB)
    const { changes } = readSettingsChanges(db)

    expect(MIGRATIONS.indexOf(MIGRATION_27)).toBe(26)
    expect(readCheckSettings(db).models).toEqual(INITIAL)
    expect(db.prepare('SELECT * FROM check_model_choices').all()).toEqual([
      { tier: 'default', model: 'opus', effort: 'high' },
      { tier: 'kev', model: null, effort: 'xhigh' },
      { tier: 'rest', model: null, effort: 'medium' },
    ])
    expect(changes).toHaveLength(4)
    expect(changes).toMatchObject([
      { by: SYSTEM_ACTOR, kind: 'effort', subject: 'rest', before: null, after: 'medium' },
      { by: SYSTEM_ACTOR, kind: 'effort', subject: 'kev', before: null, after: 'xhigh' },
      { by: SYSTEM_ACTOR, kind: 'effort', subject: 'default', before: null, after: 'high' },
      { by: SYSTEM_ACTOR, kind: 'model', subject: 'default', before: null, after: 'opus' },
    ])

    for (const { at } of changes) {
      expect(new Date(at).toISOString()).toBe(at)
      expect(Math.abs(Date.now() - Date.parse(at))).toBeLessThan(60_000)
    }
  })

  it('stores the initial choices next to saved web hosts and keeps the log', () => {
    const db = openVersion26()

    saveWebHostSettings(
      db,
      { version: 0, source: 'sieb', disabled: [], own: ['docs.vendor.org'] },
      { actor: 'alice', privateAccess: false, now: AT },
    )
    const { webHosts } = readCheckSettings(db)
    const before = readSettingsChanges(db).changes

    runMigrations(db)

    const { changes } = readSettingsChanges(db)

    expect(schemaVersion(db)).toBe(MIGRATIONS.length)
    expect(readCheckSettings(db)).toEqual({ models: INITIAL, webHosts })
    expect(changes.slice(0, 4).map(({ by }) => by)).toEqual(
      Array.from({ length: 4 }, () => SYSTEM_ACTOR),
    )
    expect(changes.slice(4)).toEqual(before)
  })

  it.each([
    ['values', [{ model: 'sonnet', effort: 'low' }]],
    ['one value', [{ model: null, effort: 'max' }]],
    ['an empty default', [{ model: 'opus' }, {}]],
  ] as const)('changes nothing where somebody saved %s', (_name, saves) => {
    const db = openVersion26()

    for (const [version, choice] of saves.entries()) {
      saveModelSettings(db, buildModelInput({ version, choices: { default: choice } }), 'alice', AT)
    }

    const before = settingsRows(db)

    runMigrations(db)
    expect(schemaVersion(db)).toBe(MIGRATIONS.length)
    expect(settingsRows(db)).toEqual(before)
  })

  it.each([
    ['only the version is raised', 'UPDATE check_settings SET models_version = 3'],
    ['only a choice is stored', `INSERT INTO check_model_choices VALUES ('rest', 'haiku', NULL)`],
  ])('changes nothing where %s', (_name, sql) => {
    const db = openVersion26()

    db.exec(sql)
    const before = settingsRows(db)

    runMigrations(db)
    expect(settingsRows(db)).toEqual(before)
  })

  it('refuses a save based on the settings before it and keeps cleared choices', () => {
    const db = openVersion26()
    const stale = readCheckSettings(db).models

    runMigrations(db)
    expect(saveModelSettings(db, stale, 'alice', AT)).toEqual({
      ok: false,
      error: 'settings_changed',
    })
    expect(saveModelSettings(db, buildModelInput(), 'alice', AT)).toMatchObject({
      ok: true,
      changes: [
        { kind: 'model', before: 'opus', after: null },
        { kind: 'effort', before: 'high', after: null },
        { kind: 'effort', subject: 'kev', before: 'xhigh', after: null },
        { kind: 'effort', subject: 'rest', before: 'medium', after: null },
      ],
    })

    runMigrations(db)
    expect(readCheckSettings(db).models).toEqual(buildModelInput({ version: 2 }))
  })
})

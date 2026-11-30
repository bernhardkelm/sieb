// @vitest-environment node
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'

import { buildModelInput } from '#core/__tests__/modelInput.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import { readCheckSettings } from '#server/db/checkSettingsRepository.ts'
import { getCheckView } from '#server/db/checkViews.ts'
import { MIGRATIONS, runMigrations, schemaVersion } from '#server/db/migrations.ts'
import { MIGRATION_26 } from '#server/db/migrations/migration26.ts'
import { MEMORY_DB } from '#server/db/openDatabase.ts'
import { getProposal } from '#server/db/proposalRepository.ts'
import { readUsageRuns } from '#server/db/usageRuns.ts'

const AT = '2026-06-01T12:00:00.000Z'
const RUN_SETTINGS = JSON.stringify({
  confirmed: true,
  model: { value: 'sonnet', source: 'sieb' },
  effort: { value: 'high', source: 'sieb' },
  hostsSource: 'worker',
})

/** Rows every schema step up to 25 keeps, filled at the step that created their table */
const FILLED = `
  INSERT INTO checks (id, finding_id, vuln_id, image_ref, requested_by, state, created_at,
    started_at, finished_at, error, run_settings, limit_returns)
  VALUES (3, 1, 'CVE-1', 'img/a', 'alice', 'failed', '${AT}', '${AT}', '${AT}', 'boom', NULL, 0),
         (4, 1, 'CVE-1', 'img/a', 'alice', 'done', '${AT}', '${AT}', '${AT}', NULL, '${RUN_SETTINGS}', 1),
         (5, 2, 'CVE-2', 'img/a', 'bob', 'cancelled', '${AT}', NULL, '${AT}', NULL, NULL, 0);
  INSERT INTO checks (id, finding_id, vuln_id, image_ref, requested_by, created_at)
  VALUES (6, 2, 'CVE-2', 'img/a', 'bob', '${AT}');
  INSERT INTO decision_proposals (id, vuln_id, scope, image_refs, target_key, verdict, summary,
    confidence, evidence, unknowns, refs, evidence_basis, image_access, proposed_by, proposed_via,
    token_id, client_label, basis_decisions, created_at, check_id)
  VALUES (7, 'CVE-1', 'image', '["img/a"]', '["img/a"]', 'needs_patch', 'Reachable.', 'low', '[]',
    '[]', '[]', '["image"]', '[]', 'alice', 'token', 8, 'Auto-check #4', '[]', '${AT}', 4);
  UPDATE checks SET proposal_id = 7 WHERE id = 4;
  INSERT INTO check_limit_hits (hit_at, check_id, limit_kind, paused_until, streak, requeued)
  VALUES ('${AT}', 4, 'session', '${AT}', 1, 1);
  INSERT INTO check_model_choices VALUES ('default', 'opus', 'high');
  UPDATE check_settings SET models_version = 4;
  INSERT INTO check_settings_changes (changed_at, changed_by, kind, subject, new_value)
  VALUES ('${AT}', 'alice', 'model', 'default', 'opus');
`

/**
 * Opens a filled database as it stands after schema step 25, with foreign keys on.
 * @returns {DatabaseSync} - Database
 */
const openVersion25 = (): DatabaseSync => {
  const db = new DatabaseSync(MEMORY_DB)

  db.exec('PRAGMA foreign_keys = ON')
  runMigrations(db, MIGRATIONS.slice(0, 25))
  db.exec(FILLED)
  return db
}

describe('migration 26', () => {
  it('keeps every row of a filled database and its integrity', () => {
    const db = openVersion25()
    const tables = ['checks', 'decision_proposals', 'check_limit_hits', 'check_settings_changes']
    const read = () => tables.map((table) => db.prepare(`SELECT * FROM ${table}`).all())
    const before = read()

    expect(MIGRATIONS.indexOf(MIGRATION_26)).toBe(25)
    runMigrations(db)

    expect(schemaVersion(db)).toBe(MIGRATIONS.length)
    expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
    read().forEach((rows, index) => {
      expect(rows).toMatchObject(before[index]!)
    })
  })

  it('leaves older checks without a tier and an escalation', () => {
    const db = openVersion25()

    runMigrations(db)

    for (const id of [3, 4, 5, 6]) {
      expect(getCheck(db, id)).toMatchObject({ tier: null, escalates: null, cancelReason: null })
      expect(getCheckView(db, id)).toMatchObject({ escalatedTo: null })
    }

    expect(getProposal(db, 7)?.check).toEqual({
      id: 4,
      stored: true,
      run: { tier: null, model: 'sonnet', effort: 'high' },
      escalatedFrom: null,
      escalatedTo: null,
    })
    expect(readUsageRuns(db, new Date(AT)).map(({ tier, escalated }) => [tier, escalated])).toEqual(
      Array.from({ length: 4 }, () => [null, false]),
    )
  })

  it('leaves every tier unset and keeps the saved default', () => {
    const db = openVersion25()

    runMigrations(db)
    expect(readCheckSettings(db).models).toEqual(
      buildModelInput({ version: 4, choices: { default: { model: 'opus', effort: 'high' } } }),
    )
  })

  it('refuses malformed escalations and reasons', () => {
    const db = openVersion25()

    runMigrations(db)

    for (const set of [
      'escalated_from = 3',
      'escalated_proposal_id = 7',
      'escalated_from = 6, escalated_proposal_id = 7',
      `cancel_reason = 'x'`,
      `tier = ''`,
    ]) {
      expect(() => db.exec(`UPDATE checks SET ${set} WHERE id = 6`)).toThrow(/CHECK/)
    }

    db.exec('UPDATE checks SET escalated_from = 4, escalated_proposal_id = 7 WHERE id = 6')
    expect(() =>
      db.exec('UPDATE checks SET escalated_from = 4, escalated_proposal_id = 7 WHERE id = 5'),
    ).toThrow(/UNIQUE/)
    expect(() => db.exec('UPDATE check_settings SET escalation_enabled = 2')).toThrow(/CHECK/)
  })
})

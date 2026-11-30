import type { DatabaseSync } from 'node:sqlite'

import {
  CHECK_SETTINGS_CHANGES_PAGE,
  type CheckSettingsChange,
  type CheckSettingsChangeKind,
  type CheckSettingsChangesResponse,
} from '#core/checkSettings.ts'

/** A change before it is logged */
export type SettingsChange = Pick<CheckSettingsChange, 'kind' | 'subject' | 'before' | 'after'>

interface ChangeRow {
  id: number
  changed_at: string
  changed_by: string
  kind: string
  subject: string | null
  old_value: string | null
  new_value: string | null
}

/**
 * Appends changes to the log.
 * @param {DatabaseSync} db - Open database
 * @param {readonly SettingsChange[]} changes - Changes of one save
 * @param {string} actor - Who saved them
 * @param {Date} now - When
 * @returns {void}
 */
export const appendSettingsChanges = (
  db: DatabaseSync,
  changes: readonly SettingsChange[],
  actor: string,
  now: Date,
): void => {
  const insert = db.prepare(
    `INSERT INTO check_settings_changes (changed_at, changed_by, kind, subject, old_value, new_value)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )

  for (const { kind, subject, before, after } of changes) {
    insert.run(now.toISOString(), actor, kind, subject, before, after)
  }
}

/**
 * Reads one page of the change log, newest first.
 * @param {DatabaseSync} db - Open database
 * @param {number | null} before - Id of the last change of the previous page, null starts at the newest
 * @param {number} size - Changes per page
 * @returns {CheckSettingsChangesResponse} - Changes and the start of the next page
 */
export const readSettingsChanges = (
  db: DatabaseSync,
  before: number | null = null,
  size: number = CHECK_SETTINGS_CHANGES_PAGE,
): CheckSettingsChangesResponse => {
  const rows = db
    .prepare(
      `SELECT * FROM check_settings_changes WHERE ? IS NULL OR id < ? ORDER BY id DESC LIMIT ?`,
    )
    .all(before, before, size + 1) as unknown as ChangeRow[]
  const changes = rows.slice(0, size).map((row) => ({
    id: row.id,
    at: row.changed_at,
    by: row.changed_by,
    kind: row.kind as CheckSettingsChangeKind,
    subject: row.subject,
    before: row.old_value,
    after: row.new_value,
  }))

  return { changes, next: rows.length > size ? (changes.at(-1)?.id ?? null) : null }
}

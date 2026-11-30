import type { DatabaseSync } from 'node:sqlite'

import type { WebHostSettingsInput } from '#core/checkSettings.ts'
import { isGrowth, webHostGrowth } from '#core/webHosts/webHostGrowth.ts'
import { appendSettingsChanges, type SettingsChange } from '#server/db/checkSettingsChanges.ts'
import { readCheckSettings } from '#server/db/checkSettingsRepository.ts'
import { inTransaction } from '#server/db/inTransaction.ts'
import type { SettingsSaveResult } from '#server/db/saveModelSettings.ts'
import { confirmationsOf, webHostChanges } from '#server/db/webHostChanges.ts'

export type WebHostSaveError = 'settings_changed' | 'private_access_confirm_required'

/** Who saves and what the server's configuration asks of the save */
export interface WebHostSave {
  actor: string
  privateAccess: boolean // growth of the reachable hosts needs a confirmation
  now: Date
}

/**
 * Replaces the hosts of a kind; a host that stays keeps who added it.
 * @param {DatabaseSync} db - Open database
 * @param {'own' | 'disabled'} kind - Kind
 * @param {readonly string[]} hosts - Hosts to store
 * @param {WebHostSave} save - Who saves and when
 * @returns {void}
 */
const replaceHosts = (
  db: DatabaseSync,
  kind: 'own' | 'disabled',
  hosts: readonly string[],
  save: WebHostSave,
): void => {
  db.prepare(
    `DELETE FROM check_web_hosts WHERE kind = ? AND host NOT IN (SELECT value FROM json_each(?))`,
  ).run(kind, JSON.stringify(hosts))

  const insert = db.prepare(
    `INSERT INTO check_web_hosts (kind, host, added_by, added_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (kind, host) DO NOTHING`,
  )

  for (const host of hosts) {
    insert.run(kind, host, save.actor, save.now.toISOString())
  }
}

/**
 * Marks own hosts confirmed.
 * @param {DatabaseSync} db - Open database
 * @param {readonly SettingsChange[]} confirmations - Changes of kind host_confirmed, others are skipped
 * @returns {void}
 */
const markConfirmed = (db: DatabaseSync, confirmations: readonly SettingsChange[]): void => {
  const mark = db.prepare(
    `UPDATE check_web_hosts SET private_confirmed = 1 WHERE kind = 'own' AND host = ?`,
  )

  for (const { kind, subject } of confirmations) {
    if (kind === 'host_confirmed') {
      mark.run(subject)
    }
  }
}

/**
 * Stores who decides the hosts, the disabled built-in and the own hosts, and logs what changed.
 * Refused when someone saved them since the version the save is based on, and when the reachable
 * hosts can grow without the confirmation private access asks for. A confirmed save confirms every
 * own host it puts in force.
 * @param {DatabaseSync} db - Open database
 * @param {WebHostSettingsInput} input - Validated hosts and the version they are based on
 * @param {WebHostSave} save - Who saves, when and whether private access is on
 * @returns {SettingsSaveResult<WebHostSaveError>} - Changes, or why the save was refused
 */
export const saveWebHostSettings = (
  db: DatabaseSync,
  input: WebHostSettingsInput,
  save: WebHostSave,
): SettingsSaveResult<WebHostSaveError> =>
  inTransaction(db, () => {
    const { webHosts } = readCheckSettings(db)

    if (webHosts.version !== input.version) {
      return { ok: false, error: 'settings_changed' }
    }

    const stored = { ...webHosts, own: webHosts.own.map(({ host }) => host) }
    const growth = webHostGrowth(stored, input)
    const confirmed = save.privateAccess && input.confirmPrivate === true

    if (save.privateAccess && !confirmed && isGrowth(growth)) {
      return { ok: false, error: 'private_access_confirm_required' }
    }

    const confirmations = confirmed ? confirmationsOf(webHosts, input, growth) : []
    const changes = [...webHostChanges(webHosts, input), ...confirmations]

    if (changes.length > 0) {
      replaceHosts(db, 'own', input.own, save)
      replaceHosts(db, 'disabled', input.disabled, save)
      markConfirmed(db, confirmations)
      db.prepare(
        `UPDATE check_settings SET hosts_version = hosts_version + 1, hosts_source = ? WHERE id = 1`,
      ).run(input.source)
      appendSettingsChanges(db, changes, save.actor, save.now)
    }

    return { ok: true, changes }
  })

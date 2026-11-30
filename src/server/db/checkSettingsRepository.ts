import type { DatabaseSync } from 'node:sqlite'

import {
  MODEL_TIERS,
  type CheckSettings,
  type ModelChoices,
  type OwnWebHost,
  type SettingSource,
} from '#core/checkSettings.ts'
import type { ClaudeEffort } from '#core/claudeModel.ts'
import { DEFAULT_WEB_HOSTS } from '#core/webHosts/defaultWebHosts.ts'

/** Stored settings without what depends on the server's configuration */
export type StoredCheckSettings = Omit<CheckSettings, 'privateAccess'>

interface SettingsRow {
  models_version: number
  hosts_version: number
  hosts_source: string
  escalation_enabled: number
  escalation_model: string
  escalation_effort: string
}

interface HostRow {
  kind: string
  host: string
  added_by: string
  added_at: string
  private_confirmed: number
}

/**
 * Reads the model and effort per tier, inherited for a tier without a row.
 * @param {DatabaseSync} db - Open database
 * @returns {ModelChoices} - Choice of every known tier
 */
const readModelChoices = (db: DatabaseSync): ModelChoices => {
  const rows = db
    .prepare('SELECT tier, model, effort FROM check_model_choices')
    .all() as unknown as {
    tier: string
    model: string | null
    effort: string | null
  }[]

  return Object.fromEntries(
    MODEL_TIERS.map((tier) => {
      const row = rows.find((candidate) => candidate.tier === tier)

      return [
        tier,
        { model: row?.model ?? null, effort: (row?.effort ?? null) as ClaudeEffort | null },
      ]
    }),
  ) as ModelChoices
}

/**
 * Maps the row of an own host.
 * @param {HostRow} row - Row
 * @returns {OwnWebHost} - Host with who added it, when, and whether it is confirmed
 */
const toOwnHost = (row: HostRow): OwnWebHost => ({
  host: row.host,
  addedBy: row.added_by,
  addedAt: row.added_at,
  confirmed: row.private_confirmed === 1,
})

/**
 * Reads the Auto-check settings. Disabled hosts that are no longer built in are left out.
 * @param {DatabaseSync} db - Open database
 * @returns {StoredCheckSettings} - Settings
 */
export const readCheckSettings = (db: DatabaseSync): StoredCheckSettings => {
  const row = db
    .prepare('SELECT * FROM check_settings WHERE id = 1')
    .get() as unknown as SettingsRow
  const hosts = db
    .prepare(
      `SELECT kind, host, added_by, added_at, private_confirmed FROM check_web_hosts
       ORDER BY added_at, host`,
    )
    .all() as unknown as HostRow[]
  const disabled = new Set(hosts.filter((host) => host.kind === 'disabled').map(({ host }) => host))

  return {
    models: {
      version: row.models_version,
      choices: readModelChoices(db),
      escalation: {
        enabled: row.escalation_enabled === 1,
        model: row.escalation_model,
        effort: row.escalation_effort as ClaudeEffort,
      },
    },
    webHosts: {
      version: row.hosts_version,
      source: row.hosts_source as SettingSource,
      disabled: DEFAULT_WEB_HOSTS.filter((host) => disabled.has(host)),
      own: hosts.filter((host) => host.kind === 'own').map(toOwnHost),
    },
  }
}

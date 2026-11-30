import type { DatabaseSync } from 'node:sqlite'

import type {
  CheckRunSettings,
  ClaimSettings,
  ReportedRunSettings,
  RunSetting,
} from '#core/checkRunSettings.ts'
import type { SettingSource } from '#core/checkSettings.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { readHostList, storeHostList } from '#server/db/hostListRepository.ts'

/** The run_settings column, the hosts live in check_host_lists */
export interface StoredRunSettings extends Pick<
  CheckRunSettings,
  'confirmed' | 'model' | 'effort'
> {
  hostsSource: SettingSource
}

/** Column values of what a check ran with */
export interface RunSettingsColumns {
  settings: StoredRunSettings
  hostListHash: string | null
}

/**
 * Returns a value of a claim, attributed to the worker when sieb left it open.
 * @param {T | null} value - Value of the claim
 * @returns {RunSetting<T>} - Value with its source
 */
const sentSetting = <T>(value: T | null): RunSetting<T> => ({
  value,
  source: value === null ? 'worker' : 'sieb',
})

/**
 * Returns the columns of a started check: what sieb sent, not yet confirmed by the worker.
 * @param {DatabaseSync} db - Open database
 * @param {ClaimSettings} sent - Settings of the claim
 * @returns {RunSettingsColumns} - Columns, the host list is stored
 */
export const sentColumns = (db: DatabaseSync, sent: ClaimSettings): RunSettingsColumns => ({
  settings: {
    confirmed: false,
    model: sentSetting(sent.model),
    effort: sentSetting(sent.effort),
    hostsSource: sent.webHosts === null ? 'worker' : 'sieb',
  },
  hostListHash: sent.webHosts === null ? null : storeHostList(db, sent.webHosts),
})

/**
 * Returns the columns of a check whose worker reported what it ran with.
 * @param {DatabaseSync} db - Open database
 * @param {ReportedRunSettings} reported - Validated report that agrees with the claim
 * @returns {RunSettingsColumns} - Columns, the host list is stored
 */
export const reportedColumns = (
  db: DatabaseSync,
  { model, effort, webHosts }: ReportedRunSettings,
): RunSettingsColumns => ({
  settings: { confirmed: true, model, effort, hostsSource: webHosts.source },
  hostListHash: storeHostList(db, webHosts.hosts),
})

/**
 * Returns what sieb sent with the claim of a running check.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Running check, not yet reported on
 * @returns {ClaimSettings | null} - Sent settings, null for a check claimed before they were stored
 */
export const sentSettingsOf = (db: DatabaseSync, check: StoredCheck): ClaimSettings | null => {
  if (check.settings === null) {
    return null
  }

  const list = check.hostListHash === null ? null : readHostList(db, check.hostListHash)

  return {
    model: check.settings.model.value,
    effort: check.settings.effort.value,
    webHosts: list?.hosts ?? null,
  }
}

/**
 * Reads what a check ran with.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Check
 * @returns {CheckRunSettings | null} - Settings, null before the check started and for older checks
 */
export const readRunSettingsOf = (
  db: DatabaseSync,
  { settings, hostListHash }: StoredCheck,
): CheckRunSettings | null => {
  if (settings === null) {
    return null
  }

  const list = hostListHash === null ? null : readHostList(db, hostListHash)
  const { hostsSource, ...values } = settings

  return { ...values, webHosts: list === null ? null : { source: hostsSource, ...list } }
}

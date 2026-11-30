import type { SettingSource } from '#core/checkSettings.ts'
import type { ClaudeEffort } from '#core/claudeModel.ts'

/** Settings a claim carries, null or absent leaves the worker's environment value in force */
export interface ClaimSettings {
  model: string | null
  effort: ClaudeEffort | null
  webHosts: string[] | null // hosts WebFetch may reach, an empty list allows none
}

/** A value a check ran with and who decided it, null is the default of the account or Claude Code */
export interface RunSetting<T> {
  value: T | null
  source: SettingSource
}

/** What the worker reports a check ran with */
export interface ReportedRunSettings {
  model: RunSetting<string>
  effort: RunSetting<ClaudeEffort>
  webHosts: { hosts: string[]; source: SettingSource }
}

/** Hosts a check could reach, compared with the built-in list of the time */
export interface RunWebHosts {
  source: SettingSource
  hosts: string[]
  added: string[] // of hosts, the ones beyond the built-in list
  disabled: string[] // built-in hosts that are not in hosts
}

/** What a check ran with, as its detail shows it */
export interface CheckRunSettings {
  confirmed: boolean // reported by the worker, else only what sieb sent with the claim
  model: RunSetting<string>
  effort: RunSetting<ClaudeEffort>
  webHosts: RunWebHosts | null // null while only the worker knows its list
}

/** A claim sieb sent no settings with */
const NOTHING_SENT: ClaimSettings = { model: null, effort: null, webHosts: null }

/**
 * Returns whether a report agrees with what sieb sent: a value sieb set is used as sent and
 * attributed to sieb, every other value is attributed to the worker.
 * @param {ClaimSettings | null} claim - Settings of the claim, null when sieb sent none
 * @param {ReportedRunSettings} reported - Validated report
 * @returns {boolean} - False for a report that contradicts the claim
 */
export const reportMatchesClaim = (
  claim: ClaimSettings | null,
  reported: ReportedRunSettings,
): boolean => {
  const sent = claim ?? NOTHING_SENT
  const { model, effort, webHosts } = reported
  const hosts = sent.webHosts

  return (
    (sent.model === null
      ? model.source === 'worker'
      : model.source === 'sieb' && model.value === sent.model) &&
    (sent.effort === null
      ? effort.source === 'worker'
      : effort.source === 'sieb' && effort.value === sent.effort) &&
    (hosts === null
      ? webHosts.source === 'worker'
      : webHosts.source === 'sieb' &&
        webHosts.hosts.length === hosts.length &&
        hosts.every((host, index) => webHosts.hosts[index] === host))
  )
}

import type { RunSetting, RunWebHosts } from '#core/checkRunSettings.ts'
import type { SettingSource } from '#core/checkSettings.ts'
import { countOf } from '@/format/count'

const SOURCE_TEXT: Record<SettingSource, string> = {
  sieb: 'sieb settings',
  worker: 'worker environment',
}

/**
 * Returns who decided a value.
 * @param {SettingSource} source - Source
 * @returns {string} - Text such as "sieb settings"
 */
export const settingSourceText = (source: SettingSource): string => SOURCE_TEXT[source]

/**
 * Describes a requested value.
 * @param {RunSetting<string>} setting - Value with its source
 * @param {boolean} confirmed - Whether the worker reported it
 * @param {string} fallback - What applies without a value, such as "account default"
 * @returns {string} - Value, the fallback, or that only the worker knows it
 */
export const runSettingText = (
  { value }: RunSetting<string>,
  confirmed: boolean,
  fallback: string,
): string => value ?? (confirmed ? fallback : 'not reported')

/**
 * Summarises a host list against the built-in one; a list of the worker's own is counted instead.
 * @param {RunWebHosts} hosts - Hosts of a check
 * @returns {string} - Text such as "built-in", "built-in + 2, 1 disabled" or "5 hosts"
 */
export const webHostsSummary = ({ source, hosts, added, disabled }: RunWebHosts): string => {
  if (hosts.length === 0) {
    return 'none'
  }

  if (added.length === 0 && disabled.length === 0) {
    return 'built-in'
  }

  if (source === 'worker') {
    return countOf(hosts.length, 'host')
  }

  const plus = added.length > 0 ? ` + ${added.length}` : ''

  return `built-in${plus}${disabled.length > 0 ? `, ${disabled.length} disabled` : ''}`
}

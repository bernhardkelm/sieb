import type { SettingsChange } from '#server/db/checkSettingsChanges.ts'
import { logSafe } from '#server/logSafe.ts'

/**
 * Describes one change for the log line.
 * @param {SettingsChange} change - Change
 * @returns {string} - For example "host_added=docs.example.org", "model=opus" or "model[kev]=inherits"
 */
const changeText = ({ kind, subject, after }: SettingsChange): string => {
  if (kind.startsWith('host_')) {
    return `${kind}=${subject}`
  }

  return subject === null || subject === 'default'
    ? `${kind}=${after ?? 'worker'}`
    : `${kind}[${subject}]=${after ?? 'inherits'}`
}

/**
 * Formats the log line of a saved settings change.
 * @param {string} actor - Who saved
 * @param {readonly SettingsChange[]} changes - Changes, at least one
 * @returns {string} - Log line
 */
export const checkSettingsLogLine = (actor: string, changes: readonly SettingsChange[]): string =>
  `[sieb] auto-check settings changed: by=${JSON.stringify(logSafe(actor))} ` +
  changes.map(changeText).join(' ')

import type { WebHostSettingsInput } from '#core/checkSettings.ts'
import type { WebHostGrowth } from '#core/webHosts/webHostGrowth.ts'
import type { SettingsChange } from '#server/db/checkSettingsChanges.ts'
import type { StoredCheckSettings } from '#server/db/checkSettingsRepository.ts'

type StoredHosts = StoredCheckSettings['webHosts']

/**
 * Returns the hosts of a list that another list does not hold.
 * @param {readonly string[]} hosts - Hosts
 * @param {readonly string[]} other - Other list
 * @returns {string[]} - Missing hosts
 */
const missingIn = (hosts: readonly string[], other: readonly string[]): string[] =>
  hosts.filter((host) => !other.includes(host))

/**
 * Returns one change per host.
 * @param {SettingsChange['kind']} kind - What happened
 * @param {readonly string[]} hosts - Hosts it happened to
 * @returns {SettingsChange[]} - Changes
 */
const each = (kind: SettingsChange['kind'], hosts: readonly string[]): SettingsChange[] =>
  hosts.map((subject) => ({ kind, subject, before: null, after: null }))

/**
 * Lists the changes between the stored hosts and a save.
 * @param {StoredHosts} stored - Stored hosts
 * @param {WebHostSettingsInput} input - Hosts to store
 * @returns {SettingsChange[]} - Changes, empty when nothing differs
 */
export const webHostChanges = (
  stored: StoredHosts,
  input: WebHostSettingsInput,
): SettingsChange[] => {
  const own = stored.own.map(({ host }) => host)

  return [
    ...(stored.source === input.source
      ? []
      : [
          {
            kind: 'hosts_source' as const,
            subject: null,
            before: stored.source,
            after: input.source,
          },
        ]),
    ...each('host_added', missingIn(input.own, own)),
    ...each('host_removed', missingIn(own, input.own)),
    ...each('host_disabled', missingIn(input.disabled, stored.disabled)),
    ...each('host_enabled', missingIn(stored.disabled, input.disabled)),
  ]
}

/**
 * Lists what a confirmed save confirms: each own host that takes effect and nobody confirmed yet, and
 * once any other growth.
 * @param {StoredHosts} stored - Stored hosts
 * @param {WebHostSettingsInput} input - Hosts to store
 * @param {WebHostGrowth} growth - Growth of the save
 * @returns {SettingsChange[]} - Changes
 */
export const confirmationsOf = (
  stored: StoredHosts,
  input: WebHostSettingsInput,
  { source, builtIn }: WebHostGrowth,
): SettingsChange[] => {
  const confirmed = stored.own.filter((own) => own.confirmed).map(({ host }) => host)
  const other: SettingsChange = {
    kind: 'private_access',
    subject: null,
    before: null,
    after: 'confirmed',
  }

  return [
    ...(source !== null || builtIn.length > 0 ? [other] : []),
    ...each('host_confirmed', input.source === 'sieb' ? missingIn(input.own, confirmed) : []),
  ]
}

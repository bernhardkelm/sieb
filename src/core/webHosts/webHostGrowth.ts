import type { SettingSource } from '#core/checkSettings.ts'

/** Who decides the hosts and how the list differs from the built-in one */
export interface DecidedWebHosts {
  source: SettingSource
  disabled: readonly string[]
  own: readonly string[]
}

/** What a change of the hosts lets a check reach that it may not have reached before */
export interface WebHostGrowth {
  source: SettingSource | null // who decides from now on, null when that stays
  own: string[] // own hosts that take effect
  builtIn: string[] // built-in hosts switched on again
}

/**
 * Returns how the reachable hosts can grow through a change. Nobody but the worker knows its list,
 * so a switch in either direction always counts.
 * @param {DecidedWebHosts} before - Stored hosts
 * @param {DecidedWebHosts} after - Hosts to store
 * @returns {WebHostGrowth} - Growth, see isGrowth
 */
export const webHostGrowth = (before: DecidedWebHosts, after: DecidedWebHosts): WebHostGrowth => {
  const inForce = after.source === 'sieb'

  if (before.source !== after.source) {
    return { source: after.source, own: inForce ? [...after.own] : [], builtIn: [] }
  }

  return {
    source: null,
    own: inForce ? after.own.filter((host) => !before.own.includes(host)) : [],
    builtIn: inForce ? before.disabled.filter((host) => !after.disabled.includes(host)) : [],
  }
}

/**
 * Returns whether a change can let a check reach another host.
 * @param {WebHostGrowth} growth - Growth of the change
 * @returns {boolean} - True when private access asks for a confirmation
 */
export const isGrowth = ({ source, own, builtIn }: WebHostGrowth): boolean =>
  source !== null || own.length > 0 || builtIn.length > 0

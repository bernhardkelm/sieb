import { DEFAULT_WEB_HOSTS } from '#core/webHosts/defaultWebHosts.ts'
import { webHostProblem } from '#core/webHosts/webHostProblem.ts'
import { coversWebHost, isWildcardHost } from '#core/webHosts/webHostSyntax.ts'

/** The host list as sieb stores it: changes against the built-in list */
export interface WebHostChoice {
  disabled: readonly string[] // built-in hosts switched off
  own: readonly string[] // hosts added to the built-in ones
}

/** How a list of hosts differs from the built-in one */
export interface WebHostDifference {
  added: string[]
  disabled: string[]
}

/**
 * Returns the disabled built-in host a wildcard would allow again.
 * @param {string} host - Own host
 * @param {readonly string[]} disabled - Disabled built-in hosts
 * @returns {string | null} - Covered host, null when there is none
 */
export const reenabledHost = (host: string, disabled: readonly string[]): string | null =>
  isWildcardHost(host) ? (disabled.find((name) => coversWebHost(host, name)) ?? null) : null

/**
 * Returns the hosts WebFetch may reach: the built-in ones without the disabled ones, then the own
 * ones. An own host the current rules refuse is left out, so a stored list only ever gets narrower.
 * @param {WebHostChoice} choice - Stored choice
 * @returns {string[]} - Distinct hosts, empty when nothing may be reached
 */
export const effectiveWebHosts = ({ disabled, own }: WebHostChoice): string[] => {
  const off = new Set(disabled)
  const added = own.filter(
    (host) =>
      webHostProblem(host) === null &&
      reenabledHost(host, disabled) === null &&
      !DEFAULT_WEB_HOSTS.includes(host),
  )

  return [...DEFAULT_WEB_HOSTS.filter((host) => !off.has(host)), ...new Set(added)]
}

/**
 * Compares a list with the built-in one.
 * @param {readonly string[]} hosts - Hosts
 * @returns {WebHostDifference} - Hosts beyond the built-in list and built-in hosts not in it
 */
export const webHostDifference = (hosts: readonly string[]): WebHostDifference => {
  const listed = new Set(hosts)

  return {
    added: hosts.filter((host) => !DEFAULT_WEB_HOSTS.includes(host)),
    disabled: DEFAULT_WEB_HOSTS.filter((host) => !listed.has(host)),
  }
}

import { DEFAULT_WEB_HOSTS } from '#core/webHosts/defaultWebHosts.ts'
import { isWebHostSyntax, MAX_WEB_HOSTS } from '#core/webHosts/webHostSyntax.ts'

/**
 * Parses SIEB_CHECKER_WEB_DOMAINS, a comma or whitespace separated list of host names. The operator
 * owns this list, so only its syntax is checked, not the rules for hosts added in sieb.
 * @param {string | undefined} value - Raw variable
 * @returns {string[]} - Lower-case host names, the defaults when unset or blank
 * @throws {Error} - When an entry is no host name or a "*." pattern of one, or the list is too long
 */
export const parseWebDomains = (value: string | undefined): string[] => {
  const entries = (value ?? '')
    .split(/[\s,]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry !== '')

  if (entries.length === 0) {
    return [...DEFAULT_WEB_HOSTS]
  }

  const invalid = entries.find((entry) => !isWebHostSyntax(entry))

  if (invalid !== undefined) {
    throw new Error(`SIEB_CHECKER_WEB_DOMAINS: "${invalid}" is no host name`)
  }

  const hosts = [...new Set(entries)]

  if (hosts.length > MAX_WEB_HOSTS) {
    throw new Error(`SIEB_CHECKER_WEB_DOMAINS: at most ${MAX_WEB_HOSTS} hosts`)
  }

  return hosts
}

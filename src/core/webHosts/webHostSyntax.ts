/** Hosts an own list in sieb may hold */
export const MAX_OWN_WEB_HOSTS = 50

/** Hosts of any list, also the worker's own, a claim and a report carry */
export const MAX_WEB_HOSTS = 200

/** Longest host, with a leading "*." */
export const MAX_WEB_HOST_LENGTH = 253

export const WILDCARD_PREFIX = '*.'

const HOST_PATTERN = /^(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

/**
 * Returns whether a value has the shape of a WebFetch host rule: a lower-case DNS name with at
 * least one dot and an alphabetic top level, optionally below "*.".
 * @param {unknown} value - Value
 * @returns {boolean} - True for a host such as nvd.nist.gov or *.example.org
 */
export const isWebHostSyntax = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_WEB_HOST_LENGTH && HOST_PATTERN.test(value)

/**
 * Returns whether a host is a wildcard, which matches every subdomain but not the domain itself.
 * @param {string} host - Host rule
 * @returns {boolean} - True for a leading "*."
 */
export const isWildcardHost = (host: string): boolean => host.startsWith(WILDCARD_PREFIX)

/**
 * Returns the domain below a wildcard, the host itself for any other rule.
 * @param {string} host - Host rule
 * @returns {string} - Name without a leading "*."
 */
export const webHostName = (host: string): string =>
  isWildcardHost(host) ? host.slice(WILDCARD_PREFIX.length) : host

/**
 * Returns whether a host rule lets WebFetch reach a name.
 * @param {string} rule - Host rule
 * @param {string} name - Host name
 * @returns {boolean} - True for the same host, or a subdomain of a wildcard
 */
export const coversWebHost = (rule: string, name: string): boolean =>
  isWildcardHost(rule) ? name.endsWith(`.${webHostName(rule)}`) : rule === name

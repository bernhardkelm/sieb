import { isRefusedHostName, isSharedDomain } from '#core/webHosts/refusedHostSuffixes.ts'
import {
  isWebHostSyntax,
  isWildcardHost,
  MAX_WEB_HOST_LENGTH,
  webHostName,
} from '#core/webHosts/webHostSyntax.ts'

/** Why a host may not be added to the WebFetch list */
export type WebHostProblem =
  | 'required'
  | 'too_long'
  | 'not_ascii' // also internationalised names, they cannot be told apart by eye
  | 'not_lower_case'
  | 'scheme'
  | 'userinfo'
  | 'path'
  | 'ip_address'
  | 'port'
  | 'trailing_dot'
  | 'wildcard' // more than one leading "*." or a wildcard inside a name
  | 'wildcard_too_broad' // fewer than two labels behind it, or a domain where anyone gets a name
  | 'single_label'
  | 'punycode' // xn-- and every other label with hyphens in the third and fourth place
  | 'internal_name'
  | 'invalid'

const RESERVED_LABEL = /^..--/u
const NUMERIC_LABEL = /^(\d+|0x[0-9a-f]*)$/u

/**
 * Returns the problem of the characters of a value that make it no bare host, the most telling
 * first, such as the scheme of a pasted URL.
 * @param {string} value - Host as entered
 * @returns {WebHostProblem | null} - Problem, null when the value holds host characters only
 */
const characterProblem = (value: string): WebHostProblem | null => {
  // ASCII is checked before any case mapping, some other letters map to ASCII ones
  if (!/^[\x21-\x7e]*$/u.test(value)) {
    return 'not_ascii'
  }

  if (value.includes('://')) {
    return 'scheme'
  }

  if (value.includes('@')) {
    return 'userinfo'
  }

  if (/[/\\?#%]/u.test(value)) {
    return 'path'
  }

  if (/[[\]]/u.test(value) || value.split(':').length > 2) {
    return 'ip_address'
  }

  if (value.includes(':')) {
    return /:\d*$/u.test(value) ? 'port' : 'scheme'
  }

  return /[A-Z]/u.test(value) ? 'not_lower_case' : null
}

/**
 * Returns the problem of the wildcard of a rule.
 * @param {string} rule - Host rule of host characters
 * @returns {WebHostProblem | null} - Problem, null without a wildcard or with a narrow one
 */
const wildcardProblem = (rule: string): WebHostProblem | null => {
  if (webHostName(rule).includes('*')) {
    return 'wildcard'
  }

  if (!isWildcardHost(rule)) {
    return null
  }

  const domain = webHostName(rule)

  return !domain.includes('.') || isSharedDomain(domain) ? 'wildcard_too_broad' : null
}

/**
 * Returns why a host may not be added to the hosts WebFetch reaches: only public DNS names in
 * lower case pass, optionally below one leading "*." with at least two labels behind it. IP
 * addresses in every notation, single labels, internal and special-use names, punycode and
 * internationalised names are refused.
 * @param {unknown} value - Host exactly as it would be stored
 * @returns {WebHostProblem | null} - Problem, null for a host that may be added
 */
export const webHostProblem = (value: unknown): WebHostProblem | null => {
  if (typeof value !== 'string') {
    return 'invalid'
  }

  if (value === '') {
    return 'required'
  }

  if (value.length > MAX_WEB_HOST_LENGTH) {
    return 'too_long'
  }

  const name = webHostName(value)
  const labels = name.split('.')
  const character = characterProblem(value)

  if (character !== null) {
    return character
  }

  if (value.endsWith('.')) {
    return 'trailing_dot'
  }

  // WHATWG URL parsing reads a host whose last label is a number as an IPv4 address
  if (NUMERIC_LABEL.test(labels.at(-1) ?? '')) {
    return 'ip_address'
  }

  const wildcard = wildcardProblem(value)

  if (wildcard === 'wildcard') {
    return wildcard
  }

  if (isRefusedHostName(name)) {
    return 'internal_name'
  }

  if (wildcard !== null) {
    return wildcard
  }

  if (labels.length < 2) {
    return 'single_label'
  }

  if (labels.some((label) => RESERVED_LABEL.test(label))) {
    return 'punycode'
  }

  return isWebHostSyntax(value) ? null : 'invalid'
}

/**
 * Returns an entered host as it would be stored: trimmed, and in lower case when it is ASCII.
 * @param {string} value - Host as typed
 * @returns {string} - Host to validate
 */
export const normalizeWebHost = (value: string): string => {
  const host = value.trim()

  return /^[\x20-\x7e]*$/u.test(host) ? host.toLowerCase() : host
}

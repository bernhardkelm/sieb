import { DEFAULT_WEB_HOSTS } from '#core/webHosts/defaultWebHosts.ts'
import { reenabledHost } from '#core/webHosts/webHostList.ts'
import { webHostProblem, type WebHostProblem } from '#core/webHosts/webHostProblem.ts'
import { MAX_OWN_WEB_HOSTS } from '#core/webHosts/webHostSyntax.ts'

export type OwnHostProblemCode =
  | WebHostProblem
  | 'duplicate'
  | 'built_in' // part of the built-in list, switched on and off there
  | 'reenables_disabled' // a wildcard over a built-in host that is switched off
  | 'too_many'

/** Problem of one own host, index null for the whole list */
export interface OwnHostProblem {
  index: number | null
  code: OwnHostProblemCode
}

/**
 * Returns the problem of one own host within its list.
 * @param {readonly unknown[]} own - Own hosts
 * @param {number} index - Entry
 * @param {readonly string[]} disabled - Disabled built-in hosts
 * @returns {OwnHostProblemCode | null} - Problem, null when the host may be stored
 */
const problemAt = (
  own: readonly unknown[],
  index: number,
  disabled: readonly string[],
): OwnHostProblemCode | null => {
  const host = own[index]
  const problem = webHostProblem(host)

  if (problem !== null || typeof host !== 'string') {
    return problem
  }

  if (own.indexOf(host) < index) {
    return 'duplicate'
  }

  if (DEFAULT_WEB_HOSTS.includes(host)) {
    return 'built_in'
  }

  return reenabledHost(host, disabled) === null ? null : 'reenables_disabled'
}

/**
 * Checks the own hosts of a list.
 * @param {readonly unknown[]} own - Own hosts
 * @param {readonly string[]} disabled - Disabled built-in hosts
 * @returns {OwnHostProblem[]} - Problems, only too_many for an overlong list
 */
export const ownHostProblems = (
  own: readonly unknown[],
  disabled: readonly string[],
): OwnHostProblem[] => {
  if (own.length > MAX_OWN_WEB_HOSTS) {
    return [{ index: null, code: 'too_many' }]
  }

  return own.flatMap((_, index) => {
    const code = problemAt(own, index, disabled)

    return code === null ? [] : [{ index, code }]
  })
}

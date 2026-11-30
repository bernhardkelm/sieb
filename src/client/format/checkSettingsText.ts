import type { CheckSettingsChange, ModelChoice, SettingSource } from '#core/checkSettings.ts'
import { MAX_MODEL_LENGTH } from '#core/claudeModel.ts'
import { SYSTEM_ACTOR } from '#core/decisionEvent.ts'
import type { OwnHostProblemCode } from '#core/webHosts/ownHostProblems.ts'
import { MAX_OWN_WEB_HOSTS } from '#core/webHosts/webHostSyntax.ts'
import { MODEL_TIER_LABELS } from '@/format/checkTierText'

export const WORKER_DEFAULT = 'Worker default'

export const INHERITS = 'Inherits'

export const SOURCE_LABELS: Record<SettingSource, string> = {
  worker: 'Worker decides',
  sieb: 'List below',
}

const HOST_MESSAGES: Record<OwnHostProblemCode, string> = {
  required: 'Enter a host.',
  too_long: 'Too long for a host name.',
  not_ascii: 'Only plain host names, without spaces, accents or other scripts.',
  not_lower_case: 'Use lower case.',
  scheme: 'Only the host, without https:// or another scheme.',
  userinfo: 'Only the host, without a user name.',
  path: 'Only the host, without a path or query.',
  ip_address: 'IP addresses are not allowed, enter a DNS name.',
  port: 'Only the host, without a port.',
  trailing_dot: 'Remove the dot at the end.',
  wildcard: 'A wildcard is only allowed once, as a leading *. before the domain.',
  wildcard_too_broad:
    'Too broad: anyone can get a name below this domain. Enter the exact host instead.',
  single_label: 'Enter a full public name, such as docs.vendor.org.',
  punycode: 'Internationalised names (xn--) are not allowed, they are easy to confuse.',
  internal_name: 'Internal, reserved and loopback names are not allowed.',
  invalid: 'Not a host name.',
  duplicate: 'Already in the list.',
  built_in: 'Part of the built-in list, switch it on or off there.',
  reenables_disabled: 'Would allow a built-in host that is switched off.',
  too_many: `At most ${MAX_OWN_WEB_HOSTS} own hosts.`,
}

const MODEL_MESSAGES: Record<string, string> = {
  required: 'Required.',
  too_long: `At most ${MAX_MODEL_LENGTH} characters.`,
  invalid:
    'Not a model alias or id: lower-case letters, digits, dots, hyphens and brackets, such as opus.',
}

/**
 * Returns the message of a refused host.
 * @param {string} code - Problem code
 * @returns {string} - Message
 */
export const hostProblemText = (code: string): string =>
  (HOST_MESSAGES as Record<string, string>)[code] ?? HOST_MESSAGES.invalid

/**
 * Returns the message of a refused model.
 * @param {string} code - Problem code
 * @returns {string} - Message
 */
export const modelProblemText = (code: string): string =>
  MODEL_MESSAGES[code] ?? 'Not a valid model.'

const SOURCE_CHANGE_TEXTS: Record<SettingSource, string> = {
  worker: ' The worker then decides, sieb does not know its hosts.',
  sieb: " The list of this page then replaces the worker's hosts, which sieb does not know.",
}

/**
 * Explains why a change of the hosts needs a confirmation.
 * @param {SettingSource | null} source - Who decides from now on, null when that stays
 * @returns {string} - Sentences
 */
export const privateAccessText = (source: SettingSource | null): string =>
  'Private access is on: a check can read your private images and source code. A steered Claude ' +
  'can send what it read to every host a check may reach.' +
  (source === null ? '' : SOURCE_CHANGE_TEXTS[source])

/**
 * Describes the model and effort a tier runs with.
 * @param {ModelChoice} choice - Resolved choice
 * @returns {string} - Text such as "opus, high effort" or "Worker default"
 */
export const modelChoiceText = ({ model, effort }: ModelChoice): string => {
  if (model === null && effort === null) {
    return WORKER_DEFAULT
  }

  return `${model ?? 'worker default'}, ${effort ?? 'worker default'} effort`
}

/**
 * Describes a changed model or effort of a tier.
 * @param {CheckSettingsChange} change - Change of kind model or effort
 * @returns {string} - Text such as "Model set to opus, was worker default" or "KEV: effort set to high, was inherited"
 */
const tierChangeText = ({ kind, subject, before, after }: CheckSettingsChange): string => {
  const isDefault = subject === null || subject === 'default'
  const open = isDefault ? WORKER_DEFAULT.toLowerCase() : 'inherited'
  const name = kind === 'model' ? 'model' : 'effort'
  const [from, to] = [before ?? open, after ?? open]

  if (isDefault) {
    return `${name[0]?.toUpperCase()}${name.slice(1)} set to ${to}, was ${from}`
  }

  const tier = (MODEL_TIER_LABELS as Partial<Record<string, string>>)[subject] ?? subject

  return `${tier}: ${name} set to ${to}, was ${from}`
}

/**
 * Describes one entry of the change log.
 * @param {CheckSettingsChange} change - Change
 * @returns {string} - Text such as "Model set to opus, was worker default"
 */
export const settingsChangeText = (change: CheckSettingsChange): string => {
  const { kind, subject, before, after } = change

  switch (kind) {
    case 'model':
    case 'effort':
      return tierChangeText(change)
    case 'escalation':
      return `Escalation switched ${after}`
    case 'escalation_model':
      return `Escalation: model set to ${after}, was ${before}`
    case 'escalation_effort':
      return `Escalation: effort set to ${after}, was ${before}`
    case 'hosts_source':
      return after === 'sieb'
        ? 'Web hosts: the list of this page decides'
        : 'Web hosts: the worker decides'
    case 'host_added':
      return `Host added: ${subject}`
    case 'host_removed':
      return `Host removed: ${subject}`
    case 'host_disabled':
      return `Built-in host switched off: ${subject}`
    case 'host_enabled':
      return `Built-in host switched on: ${subject}`
    case 'host_confirmed':
      return `Own host confirmed with private access on: ${subject}`
    case 'private_access':
      return 'Wider web hosts confirmed with private access on'
  }
}

/**
 * Names who made a change.
 * @param {CheckSettingsChange} change - Change
 * @returns {string} - User name, or that sieb made it by itself
 */
export const settingsChangeActor = ({ by }: Pick<CheckSettingsChange, 'by'>): string =>
  by === SYSTEM_ACTOR ? `${SYSTEM_ACTOR} (automatic)` : by

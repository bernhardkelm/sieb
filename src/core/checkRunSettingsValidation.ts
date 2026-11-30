import type { ClaimSettings, ReportedRunSettings, RunSetting } from '#core/checkRunSettings.ts'
import { SETTING_SOURCES, type SettingSource } from '#core/checkSettings.ts'
import { isClaudeEffort, isClaudeModel } from '#core/claudeModel.ts'
import type { ValidationIssue } from '#core/errorApiTypes.ts'
import { isPlainObject } from '#core/isPlainObject.ts'
import { webHostProblem } from '#core/webHosts/webHostProblem.ts'
import { isWebHostSyntax, MAX_WEB_HOSTS } from '#core/webHosts/webHostSyntax.ts'

/**
 * Returns whether a value is a list of distinct hosts that pass a check.
 * @param {unknown} value - Value
 * @param {(host: unknown) => boolean} allowed - Check of one host
 * @returns {boolean} - True for at most MAX_WEB_HOSTS passing hosts, also for none
 */
const isHostList = (value: unknown, allowed: (host: unknown) => boolean): value is string[] =>
  Array.isArray(value) &&
  value.length <= MAX_WEB_HOSTS &&
  value.every(allowed) &&
  new Set(value).size === value.length

const CLAIM_KEYS: readonly string[] = [
  'model',
  'effort',
  'webHosts',
] satisfies (keyof ClaimSettings)[]

/**
 * Returns whether the settings of a claim may be used. A missing or unknown key, an unsafe model or
 * a single refused host makes the whole claim invalid, so no check runs with another list than the
 * one somebody saved.
 * @param {unknown} value - Raw settings, absent or null for a claim without settings
 * @returns {boolean} - True when absent or valid
 */
export const isClaimSettings = (value: unknown): value is ClaimSettings | null | undefined => {
  if (value === undefined || value === null) {
    return true
  }

  if (!isPlainObject(value)) {
    return false
  }

  const keys = Object.keys(value)
  const { model, effort, webHosts } = value

  return (
    keys.length === CLAIM_KEYS.length &&
    CLAIM_KEYS.every((key) => keys.includes(key)) &&
    (model === null || isClaudeModel(model)) &&
    (effort === null || isClaudeEffort(effort)) &&
    (webHosts === null || isHostList(webHosts, (host) => webHostProblem(host) === null))
  )
}

/**
 * Reads the source of a reported value.
 * @param {unknown} value - Raw source
 * @returns {SettingSource | null} - Source, null when unknown
 */
const sourceOf = (value: unknown): SettingSource | null =>
  SETTING_SOURCES.find((source) => source === value) ?? null

/**
 * Reads a reported value with its source; a value sieb decided is never null.
 * @param {unknown} raw - Raw value and source
 * @param {(value: unknown) => value is T} isValue - Check of the value
 * @returns {RunSetting<T> | null} - Value, null when invalid
 */
const readSetting = <T>(
  raw: unknown,
  isValue: (value: unknown) => value is T,
): RunSetting<T> | null => {
  if (!isPlainObject(raw)) {
    return null
  }

  const source = sourceOf(raw.source)
  const value = raw.value ?? null

  if (source === null || (value === null ? source === 'sieb' : !isValue(value))) {
    return null
  }

  return { value: value as T | null, source }
}

/**
 * Reads the reported hosts. Hosts of the worker's environment only need the syntax of a host, the
 * operator may list names sieb's settings refuse.
 * @param {unknown} raw - Raw hosts and source
 * @returns {ReportedRunSettings['webHosts'] | null} - Hosts, null when invalid
 */
const readHosts = (raw: unknown): ReportedRunSettings['webHosts'] | null => {
  if (!isPlainObject(raw)) {
    return null
  }

  const source = sourceOf(raw.source)

  return source !== null && isHostList(raw.hosts, isWebHostSyntax)
    ? { hosts: raw.hosts, source }
    : null
}

/**
 * Reads the optional settings report of a worker result.
 * @param {unknown} value - Raw report
 * @param {ValidationIssue[]} errors - Collected errors, appended to
 * @returns {ReportedRunSettings | null | undefined} - Report, null or undefined without one
 */
export const readRunSettings = (
  value: unknown,
  errors: ValidationIssue[],
): ReportedRunSettings | null | undefined => {
  if (value === undefined || value === null) {
    return value
  }

  const raw = isPlainObject(value) ? value : {}
  const model = readSetting(raw.model, isClaudeModel)
  const effort = readSetting(raw.effort, isClaudeEffort)
  const webHosts = readHosts(raw.webHosts)

  for (const [field, read] of Object.entries({ model, effort, webHosts })) {
    if (read === null) {
      errors.push({ field: `settings.${field}`, code: 'invalid' })
    }
  }

  return model === null || effort === null || webHosts === null
    ? undefined
    : { model, effort, webHosts }
}

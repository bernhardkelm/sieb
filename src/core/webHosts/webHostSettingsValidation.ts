import { SETTING_SOURCES, type WebHostSettingsInput } from '#core/checkSettings.ts'
import type { ValidationIssue } from '#core/errorApiTypes.ts'
import { readSettingsVersion } from '#core/settingsVersion.ts'
import type { Validation } from '#core/validation.ts'
import { DEFAULT_WEB_HOSTS } from '#core/webHosts/defaultWebHosts.ts'
import { ownHostProblems, type OwnHostProblem } from '#core/webHosts/ownHostProblems.ts'

/**
 * Reads the disabled built-in hosts; the same host twice counts once.
 * @param {unknown} value - Raw list
 * @param {ValidationIssue[]} errors - Collected errors, appended to
 * @returns {string[]} - Hosts
 */
const readDisabled = (value: unknown, errors: ValidationIssue[]): string[] => {
  if (!Array.isArray(value)) {
    errors.push({ field: 'disabled', code: value === undefined ? 'required' : 'invalid' })
    return []
  }

  value.forEach((host, index) => {
    if (!DEFAULT_WEB_HOSTS.includes(host)) {
      errors.push({ field: `disabled.${index}`, code: 'unknown_host' })
    }
  })

  return [...new Set(value as string[])]
}

/**
 * Maps a problem of the own hosts to a validation issue.
 * @param {OwnHostProblem} problem - Problem, index null for the whole list
 * @returns {ValidationIssue} - Issue of the list or of one entry
 */
const ownHostIssue = ({ index, code }: OwnHostProblem): ValidationIssue => ({
  field: index === null ? 'own' : `own.${index}`,
  code,
})

/**
 * Validates the body of PUT /api/check-settings/web-hosts. Hosts are taken exactly as sent, nothing
 * is trimmed or lower-cased on the way to the store.
 * @param {Record<string, unknown>} raw - Parsed request body
 * @returns {Validation<WebHostSettingsInput>} - Input, or the errors per field and list entry
 */
export const validateWebHostSettings = (
  raw: Record<string, unknown>,
): Validation<WebHostSettingsInput> => {
  const errors: ValidationIssue[] = []
  const version = readSettingsVersion(raw.version, errors)
  const source = SETTING_SOURCES.find((known) => known === raw.source)
  const disabled = readDisabled(raw.disabled, errors)
  const own: unknown = raw.own
  const confirm = raw.confirmPrivate

  if (source === undefined) {
    errors.push({ field: 'source', code: raw.source === undefined ? 'required' : 'invalid' })
  }

  if (confirm !== undefined && typeof confirm !== 'boolean') {
    errors.push({ field: 'confirmPrivate', code: 'invalid' })
  }

  if (!Array.isArray(own)) {
    errors.push({ field: 'own', code: own === undefined ? 'required' : 'invalid' })
  } else {
    errors.push(...ownHostProblems(own, disabled).map(ownHostIssue))
  }

  if (errors.length > 0 || source === undefined) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    value: { version, source, disabled, own: own as string[], confirmPrivate: confirm === true },
  }
}

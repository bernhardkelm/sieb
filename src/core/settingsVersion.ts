import type { ValidationIssue } from '#core/errorApiTypes.ts'

/**
 * Reads the version a save is based on.
 * @param {unknown} value - Raw version
 * @param {ValidationIssue[]} errors - Collected errors, appended to
 * @returns {number} - Version, -1 when invalid
 */
export const readSettingsVersion = (value: unknown, errors: ValidationIssue[]): number => {
  if (Number.isSafeInteger(value) && (value as number) >= 0) {
    return value as number
  }

  errors.push({ field: 'version', code: value === undefined ? 'required' : 'invalid' })
  return -1
}

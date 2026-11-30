import type { ValidationIssue } from '#core/errorApiTypes.ts'

/**
 * Returns whether a value is the number of a run of a check.
 * @param {unknown} value - Value
 * @returns {boolean} - Whether it is an integer from 0
 */
export const isCheckAttempt = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0

/**
 * Reads the required attempt of a worker request.
 * @param {unknown} value - Raw value
 * @param {ValidationIssue[]} errors - Collected errors, appended to
 * @returns {number} - Attempt, 0 when missing or invalid
 */
export const readAttempt = (value: unknown, errors: ValidationIssue[]): number => {
  if (isCheckAttempt(value)) {
    return value
  }

  errors.push({ field: 'attempt', code: value === undefined ? 'required' : 'invalid' })
  return 0
}

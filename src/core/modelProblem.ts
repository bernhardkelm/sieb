import { isClaudeModel, MAX_MODEL_LENGTH } from '#core/claudeModel.ts'

/**
 * Returns the problem of a model as entered.
 * @param {unknown} value - Model, null for an inherited one
 * @returns {string | null} - Error code, null when valid
 */
export const modelProblem = (value: unknown): string | null => {
  if (value === null || isClaudeModel(value)) {
    return null
  }

  return typeof value === 'string' && value.length > MAX_MODEL_LENGTH ? 'too_long' : 'invalid'
}

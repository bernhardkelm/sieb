import type { EscalationSetting } from '#core/checkEscalation.ts'
import { isClaudeEffort } from '#core/claudeModel.ts'
import type { ValidationIssue } from '#core/errorApiTypes.ts'
import { isPlainObject } from '#core/isPlainObject.ts'
import { modelProblem } from '#core/modelProblem.ts'

/**
 * Reads the escalation of PUT /api/check-settings/models, every field required and the pair never
 * inherited.
 * @param {unknown} raw - Raw setting
 * @param {ValidationIssue[]} errors - Collected errors, appended to
 * @returns {EscalationSetting} - Setting, meaningless once errors were added
 */
export const readEscalation = (raw: unknown, errors: ValidationIssue[]): EscalationSetting => {
  const { enabled, model, effort } = isPlainObject(raw) ? raw : {}
  const modelError = model === undefined || model === null ? 'required' : modelProblem(model)

  if (typeof enabled !== 'boolean') {
    errors.push({
      field: 'escalation.enabled',
      code: enabled === undefined ? 'required' : 'invalid',
    })
  }

  if (modelError !== null) {
    errors.push({ field: 'escalation.model', code: modelError })
  }

  if (!isClaudeEffort(effort)) {
    errors.push({
      field: 'escalation.effort',
      code: effort === undefined || effort === null ? 'required' : 'invalid',
    })
  }

  return { enabled, model, effort } as EscalationSetting
}

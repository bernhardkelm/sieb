import {
  MODEL_TIERS,
  type ModelChoice,
  type ModelChoices,
  type ModelSettingsInput,
  type ModelTier,
} from '#core/checkSettings.ts'
import { isClaudeEffort } from '#core/claudeModel.ts'
import type { ValidationIssue } from '#core/errorApiTypes.ts'
import { readEscalation } from '#core/escalationValidation.ts'
import { isPlainObject } from '#core/isPlainObject.ts'
import { modelProblem } from '#core/modelProblem.ts'
import { readSettingsVersion } from '#core/settingsVersion.ts'
import type { Validation } from '#core/validation.ts'

/**
 * Reads the model and effort of a tier, both required and null for an inherited one.
 * @param {ModelTier} tier - Tier, part of the error fields
 * @param {unknown} raw - Raw choice
 * @param {ValidationIssue[]} errors - Collected errors, appended to
 * @returns {ModelChoice} - Choice, meaningless once errors were added
 */
const readChoice = (tier: ModelTier, raw: unknown, errors: ValidationIssue[]): ModelChoice => {
  const choice = isPlainObject(raw) ? raw : {}
  const model = choice.model === undefined ? 'required' : modelProblem(choice.model)
  const effort =
    choice.effort === null || isClaudeEffort(choice.effort)
      ? null
      : choice.effort === undefined
        ? 'required'
        : 'invalid'

  if (model !== null) {
    errors.push({ field: `choices.${tier}.model`, code: model })
  }

  if (effort !== null) {
    errors.push({ field: `choices.${tier}.effort`, code: effort })
  }

  return choice as unknown as ModelChoice
}

/**
 * Validates the body of PUT /api/check-settings/models: the version, a choice for every tier
 * and the escalation.
 * @param {Record<string, unknown>} raw - Parsed request body
 * @returns {Validation<ModelSettingsInput>} - Input, or the errors
 */
export const validateModelSettings = (
  raw: Record<string, unknown>,
): Validation<ModelSettingsInput> => {
  const errors: ValidationIssue[] = []
  const version = readSettingsVersion(raw.version, errors)
  const given = isPlainObject(raw.choices) ? raw.choices : {}
  const unknown = Object.keys(given).find((tier) => !MODEL_TIERS.some((known) => known === tier))

  if (unknown !== undefined) {
    errors.push({ field: 'choices', code: 'invalid' })
  }

  const choices = Object.fromEntries(
    MODEL_TIERS.map((tier) => {
      const { model, effort } = readChoice(tier, given[tier], errors)

      return [tier, { model, effort }]
    }),
  ) as ModelChoices
  const escalation = readEscalation(raw.escalation, errors)

  return errors.length > 0
    ? { ok: false, errors }
    : { ok: true, value: { version, choices, escalation } }
}

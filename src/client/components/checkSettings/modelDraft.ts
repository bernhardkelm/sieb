import {
  MODEL_TIERS,
  type CheckSettings,
  type ModelChoice,
  type ModelChoices,
  type ModelSettingsInput,
  type ModelTier,
} from '#core/checkSettings.ts'
import type { ClaudeEffort } from '#core/claudeModel.ts'
import type { ValidationIssue } from '#core/errorApiTypes.ts'
import { modelProblem } from '#core/modelProblem.ts'

/** Effort of a tier in the form, inherit leaves it open */
export type EffortOption = ClaudeEffort | 'inherit'

/** Model and effort of a tier as entered, an empty model inherits */
export interface ModelRow {
  model: string
  effort: EffortOption
}

/** The form as entered */
export interface ModelDraft {
  rows: Record<ModelTier, ModelRow>
  escalation: { enabled: boolean; model: string; effort: ClaudeEffort }
}

/**
 * Fills the form from stored settings.
 * @param {CheckSettings['models']} models - Stored settings
 * @returns {ModelDraft} - Form
 */
export const draftOf = ({ choices, escalation }: CheckSettings['models']): ModelDraft => ({
  rows: Object.fromEntries(
    MODEL_TIERS.map((tier) => [
      tier,
      { model: choices[tier].model ?? '', effort: choices[tier].effort ?? 'inherit' },
    ]),
  ) as ModelDraft['rows'],
  escalation: { ...escalation },
})

/**
 * Returns the choice of a row.
 * @param {ModelRow} row - Row as entered
 * @returns {ModelChoice} - Choice
 */
const choiceOf = ({ model, effort }: ModelRow): ModelChoice => ({
  model: model.trim() === '' ? null : model.trim(),
  effort: effort === 'inherit' ? null : effort,
})

/**
 * Returns what a save of the form sends besides the version.
 * @param {ModelDraft} draft - Form as entered
 * @returns {Omit<ModelSettingsInput, 'version'>} - Choices and escalation
 */
export const inputOf = ({ rows, escalation }: ModelDraft): Omit<ModelSettingsInput, 'version'> => ({
  choices: Object.fromEntries(
    MODEL_TIERS.map((tier) => [tier, choiceOf(rows[tier])]),
  ) as ModelChoices,
  escalation: { ...escalation, model: escalation.model.trim() },
})

/**
 * Returns whether a form holds something else than the stored settings.
 * @param {ModelDraft} draft - Form as entered
 * @param {CheckSettings['models']} stored - Settings it was filled from
 * @returns {boolean} - True with unsaved input
 */
export const isDraftDirty = (draft: ModelDraft, stored: CheckSettings['models']): boolean => {
  const { choices, escalation } = inputOf(draft)
  const before = stored.escalation

  return (
    MODEL_TIERS.some(
      (tier) =>
        choices[tier].model !== stored.choices[tier].model ||
        choices[tier].effort !== stored.choices[tier].effort,
    ) ||
    escalation.enabled !== before.enabled ||
    escalation.model !== before.model ||
    escalation.effort !== before.effort
  )
}

/**
 * Lists the models of a form that are no valid ones.
 * @param {ModelDraft} draft - Form as entered
 * @returns {ValidationIssue[]} - Problems by API field
 */
export const modelProblems = (draft: ModelDraft): ValidationIssue[] => {
  const { choices, escalation } = inputOf(draft)
  const models: [string, string | null][] = [
    ...MODEL_TIERS.map((tier): [string, string | null] => [
      `choices.${tier}.model`,
      choices[tier].model,
    ]),
    ['escalation.model', escalation.model],
  ]

  return models.flatMap(([field, model]) => {
    const code = model === '' ? 'required' : modelProblem(model)

    return code === null ? [] : [{ field, code }]
  })
}

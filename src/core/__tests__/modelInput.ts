import {
  MODEL_TIERS,
  type ModelChoice,
  type ModelChoices,
  type ModelSettingsInput,
  type ModelTier,
} from '#core/checkSettings.ts'

/** Fields of a model settings save that differ from the stored initial ones */
export interface ModelInputFields {
  version?: number
  choices?: Partial<Record<ModelTier, Partial<ModelChoice>>>
  escalation?: Partial<ModelSettingsInput['escalation']>
}

/**
 * Builds the choices of every tier, inherited by default.
 * @param {ModelInputFields['choices']} choices - Set values
 * @returns {ModelChoices} - Choices
 */
export const buildModelChoices = (choices: ModelInputFields['choices'] = {}): ModelChoices =>
  Object.fromEntries(
    MODEL_TIERS.map((tier) => [tier, { model: null, effort: null, ...choices[tier] }]),
  ) as ModelChoices

/**
 * Builds a model settings save, the initial settings by default.
 * @param {ModelInputFields} fields - Fields to set
 * @returns {ModelSettingsInput} - Save
 */
export const buildModelInput = (fields: ModelInputFields = {}): ModelSettingsInput => ({
  version: fields.version ?? 0,
  choices: buildModelChoices(fields.choices),
  escalation: { enabled: true, model: 'opus', effort: 'high', ...fields.escalation },
})

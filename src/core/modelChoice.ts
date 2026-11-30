import type { ModelChoice, ModelChoices } from '#core/checkSettings.ts'
import type { CheckTier } from '#core/checkTier.ts'

/**
 * Returns the model and effort of a tier, each one inherited from default when the tier leaves it
 * open.
 * @param {ModelChoices} choices - Choices of every tier
 * @param {CheckTier} tier - Tier
 * @returns {ModelChoice} - Choice, null for a value the worker decides
 */
export const resolveModelChoice = (choices: ModelChoices, tier: CheckTier): ModelChoice => ({
  model: choices[tier].model ?? choices.default.model,
  effort: choices[tier].effort ?? choices.default.effort,
})

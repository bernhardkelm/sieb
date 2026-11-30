import { buildModelInput } from '#core/__tests__/modelInput.ts'
import type { CheckContext } from '#server/checks/checkContext.ts'
import { saveModels } from '#server/checks/checkSettingsCommands.ts'

/**
 * Clears the initial default, so the worker decides model and effort of every tier.
 * @param {CheckContext} context - Check context of a fresh database
 * @returns {void}
 */
export const leaveModelsOpen = (context: CheckContext): void => {
  saveModels(context, 'alice', buildModelInput())
}

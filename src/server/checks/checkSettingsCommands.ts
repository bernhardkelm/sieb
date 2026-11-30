import type {
  CheckSettings,
  ModelSettingsInput,
  WebHostSettingsInput,
} from '#core/checkSettings.ts'
import type { CheckContext } from '#server/checks/checkContext.ts'
import { checkSettingsLogLine } from '#server/checks/checkSettingsLogLine.ts'
import { readCheckSettings } from '#server/db/checkSettingsRepository.ts'
import { saveModelSettings, type SettingsSaveResult } from '#server/db/saveModelSettings.ts'
import { saveWebHostSettings, type WebHostSaveError } from '#server/db/saveWebHostSettings.ts'

/** Outcome of a save: the settings as stored, or why nothing was stored */
export type SettingsCommandResult =
  | { ok: true; settings: CheckSettings }
  | { ok: false; error: WebHostSaveError }

/**
 * Reads the Auto-check settings.
 * @param {CheckContext} context - Check context
 * @returns {CheckSettings} - Settings and whether private access is on
 */
export const readSettings = (context: CheckContext): CheckSettings => ({
  ...readCheckSettings(context.db),
  privateAccess: context.privateVault !== null,
})

/**
 * Logs the changes of a save and answers the stored settings.
 * @param {CheckContext} context - Check context
 * @param {string} actor - Who saved
 * @param {SettingsSaveResult<WebHostSaveError>} result - Outcome of the save
 * @returns {SettingsCommandResult} - Settings, or why nothing was stored
 */
const answer = (
  context: CheckContext,
  actor: string,
  result: SettingsSaveResult<WebHostSaveError>,
): SettingsCommandResult => {
  if (!result.ok) {
    return result
  }

  if (result.changes.length > 0) {
    context.log(checkSettingsLogLine(actor, result.changes))
  }

  return { ok: true, settings: readSettings(context) }
}

/**
 * Saves the model and effort per tier.
 * @param {CheckContext} context - Check context
 * @param {string} actor - Who saves
 * @param {ModelSettingsInput} input - Validated input
 * @returns {SettingsCommandResult} - Settings, or settings_changed
 */
export const saveModels = (
  context: CheckContext,
  actor: string,
  input: ModelSettingsInput,
): SettingsCommandResult =>
  answer(context, actor, saveModelSettings(context.db, input, actor, context.clock()))

/**
 * Saves the hosts WebFetch may reach.
 * @param {CheckContext} context - Check context
 * @param {string} actor - Who saves
 * @param {WebHostSettingsInput} input - Validated input
 * @returns {SettingsCommandResult} - Settings, settings_changed or private_access_confirm_required
 */
export const saveWebHosts = (
  context: CheckContext,
  actor: string,
  input: WebHostSettingsInput,
): SettingsCommandResult =>
  answer(
    context,
    actor,
    saveWebHostSettings(context.db, input, {
      actor,
      privateAccess: context.privateVault !== null,
      now: context.clock(),
    }),
  )

import type {
  CheckSettings,
  CheckSettingsChangesResponse,
  ModelSettingsInput,
  WebHostSettingsInput,
} from '#core/checkSettings.ts'
import { apiRequest } from '@/api/apiRequest'
import { queryString } from '@/api/queryString'

export const CHECK_SETTINGS_URL = '/api/check-settings'

/**
 * Fetches the Auto-check settings.
 * @returns {Promise<CheckSettings>} - Settings
 * @throws {ApiError} - 404 checks_disabled while Auto-check is off
 */
export const fetchCheckSettings = (): Promise<CheckSettings> => apiRequest(CHECK_SETTINGS_URL)

/**
 * Saves the model and effort per tier.
 * @param {ModelSettingsInput} input - Choices and the version they are based on
 * @returns {Promise<CheckSettings>} - Settings as stored
 * @throws {ApiError} - 400 with validation errors, 409 settings_changed
 */
export const saveModelSettings = (input: ModelSettingsInput): Promise<CheckSettings> =>
  apiRequest(`${CHECK_SETTINGS_URL}/models`, 'PUT', input)

/**
 * Saves the hosts WebFetch may reach.
 * @param {WebHostSettingsInput} input - Hosts and the version they are based on
 * @returns {Promise<CheckSettings>} - Settings as stored
 * @throws {ApiError} - 400 with validation errors, 409 settings_changed or private_access_confirm_required
 */
export const saveWebHostSettings = (input: WebHostSettingsInput): Promise<CheckSettings> =>
  apiRequest(`${CHECK_SETTINGS_URL}/web-hosts`, 'PUT', input)

/**
 * Fetches one page of the change log, newest first.
 * @param {number | null} before - Last change of the previous page, null for the first page
 * @returns {Promise<CheckSettingsChangesResponse>} - Changes and the start of the next page
 */
export const fetchCheckSettingsChanges = (
  before: number | null = null,
): Promise<CheckSettingsChangesResponse> =>
  apiRequest(`${CHECK_SETTINGS_URL}/changes${queryString({ before })}`)

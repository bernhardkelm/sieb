import { buildModelInput, type ModelInputFields } from '#core/__tests__/modelInput.ts'
import type { CheckSettings, CheckSettingsChange } from '#core/checkSettings.ts'

/**
 * Builds settings that leave everything to the worker.
 * @param {{ models?: ModelInputFields; webHosts?: Partial<CheckSettings['webHosts']>; privateAccess?: boolean }} overrides - Fields to set
 * @returns {CheckSettings} - Settings
 */
export const buildCheckSettings = (
  overrides: {
    models?: ModelInputFields
    webHosts?: Partial<CheckSettings['webHosts']>
    privateAccess?: boolean
  } = {},
): CheckSettings => ({
  models: buildModelInput(overrides.models),
  webHosts: { version: 0, source: 'worker', disabled: [], own: [], ...overrides.webHosts },
  privateAccess: overrides.privateAccess ?? false,
})

/**
 * Builds a change log entry, a model set by alice by default.
 * @param {Partial<CheckSettingsChange>} overrides - Fields to set
 * @returns {CheckSettingsChange} - Change
 */
export const buildSettingsChange = (
  overrides: Partial<CheckSettingsChange> = {},
): CheckSettingsChange => ({
  id: 1,
  at: '2026-06-01T11:00:00.000Z',
  by: 'alice',
  kind: 'model',
  subject: 'default',
  before: null,
  after: 'opus',
  ...overrides,
})

/** A list sieb decides, with one own host and one disabled built-in one */
export const SIEB_HOSTS: CheckSettings['webHosts'] = {
  version: 3,
  source: 'sieb',
  disabled: ['quay.io'],
  own: [
    {
      host: 'docs.vendor.org',
      addedBy: 'bob',
      addedAt: '2026-06-01T10:00:00.000Z',
      confirmed: true,
    },
  ],
}

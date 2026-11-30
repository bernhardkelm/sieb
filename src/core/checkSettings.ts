import type { EscalationSetting } from '#core/checkEscalation.ts'
import { CHECK_TIERS } from '#core/checkTier.ts'
import type { ClaudeEffort } from '#core/claudeModel.ts'

/** Groups of checks with their own model and effort, default covers what a tier leaves open */
export const MODEL_TIERS = ['default', ...CHECK_TIERS] as const

export type ModelTier = (typeof MODEL_TIERS)[number]

/** Model and effort set in sieb, null inherits: a tier from default, default from the worker */
export interface ModelChoice {
  model: string | null
  effort: ClaudeEffort | null
}

/** Model and effort of every tier */
export type ModelChoices = Record<ModelTier, ModelChoice>

/** Who decides a value: sieb's settings or the worker's environment */
export const SETTING_SOURCES = ['worker', 'sieb'] as const

export type SettingSource = (typeof SETTING_SOURCES)[number]

/** A host someone added to the built-in list */
export interface OwnWebHost {
  host: string
  addedBy: string
  addedAt: string
  confirmed: boolean // allowed while private access was on, else left out of the claims while it is
}

/** GET /api/check-settings, also the answer to a saved change */
export interface CheckSettings {
  models: {
    version: number // sent back with a save, another number means someone saved in between
    choices: ModelChoices
    escalation: EscalationSetting
  }
  webHosts: {
    version: number
    source: SettingSource // worker keeps the list in the worker's environment in force
    disabled: string[] // built-in hosts switched off
    own: OwnWebHost[]
  }
  privateAccess: boolean // private images and source are reachable, more hosts need a confirmation
}

/** PUT /api/check-settings/models body */
export interface ModelSettingsInput {
  version: number
  choices: ModelChoices
  escalation: EscalationSetting
}

/** PUT /api/check-settings/web-hosts body */
export interface WebHostSettingsInput {
  version: number
  source: SettingSource
  disabled: string[]
  own: string[]
  confirmPrivate?: boolean // required while private access is on and the reachable hosts can grow
}

export const CHECK_SETTINGS_CHANGE_KINDS = [
  'model',
  'effort',
  'escalation', // on or off
  'escalation_model',
  'escalation_effort',
  'hosts_source',
  'host_added',
  'host_removed',
  'host_disabled',
  'host_enabled',
  'host_confirmed', // own host, while private access is on
  'private_access', // other growth of the hosts confirmed while private access is on
] as const

export type CheckSettingsChangeKind = (typeof CHECK_SETTINGS_CHANGE_KINDS)[number]

/** One entry of the append-only change log */
export interface CheckSettingsChange {
  id: number
  at: string
  by: string
  kind: CheckSettingsChangeKind
  subject: string | null // host, or tier of a model or effort change
  before: string | null // value before, null for an inherited one
  after: string | null
}

/** GET /api/check-settings/changes, newest first */
export interface CheckSettingsChangesResponse {
  changes: CheckSettingsChange[] // at most CHECK_SETTINGS_CHANGES_PAGE
  next: number | null // value of `before` for the next page, null on the last one
}

export const CHECK_SETTINGS_CHANGES_PAGE = 50

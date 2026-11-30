import type { DatabaseSync } from 'node:sqlite'

import type { EscalationSetting } from '#core/checkEscalation.ts'
import {
  MODEL_TIERS,
  type ModelChoices,
  type ModelSettingsInput,
  type ModelTier,
} from '#core/checkSettings.ts'
import { appendSettingsChanges, type SettingsChange } from '#server/db/checkSettingsChanges.ts'
import { readCheckSettings } from '#server/db/checkSettingsRepository.ts'
import { inTransaction } from '#server/db/inTransaction.ts'

/** Outcome of a save: the logged changes, none when nothing differed, or why it was refused */
export type SettingsSaveResult<E extends string> =
  | { ok: true; changes: SettingsChange[] }
  | { ok: false; error: E }

/**
 * Lists what a save changes in a tier.
 * @param {ModelTier} tier - Tier
 * @param {ModelChoices} before - Stored choices
 * @param {ModelChoices} after - Choices to store
 * @returns {SettingsChange[]} - Changes
 */
const tierChanges = (
  tier: ModelTier,
  before: ModelChoices,
  after: ModelChoices,
): SettingsChange[] =>
  (['model', 'effort'] as const)
    .map((kind) => ({ kind, subject: tier, before: before[tier][kind], after: after[tier][kind] }))
    .filter((change) => change.before !== change.after)

/**
 * Names whether the escalation is on.
 * @param {EscalationSetting} escalation - Escalation
 * @returns {string} - on or off
 */
const switchText = ({ enabled }: EscalationSetting): string => (enabled ? 'on' : 'off')

/**
 * Lists what a save changes in the escalation.
 * @param {EscalationSetting} before - Stored escalation
 * @param {EscalationSetting} after - Escalation to store
 * @returns {SettingsChange[]} - Changes
 */
const escalationChanges = (
  before: EscalationSetting,
  after: EscalationSetting,
): SettingsChange[] => {
  const changes: SettingsChange[] = [
    { kind: 'escalation', subject: null, before: switchText(before), after: switchText(after) },
    { kind: 'escalation_model', subject: null, before: before.model, after: after.model },
    { kind: 'escalation_effort', subject: null, before: before.effort, after: after.effort },
  ]

  return changes.filter((change) => change.before !== change.after)
}

/**
 * Stores the model and effort per tier and the escalation and logs what changed, unless someone
 * saved them since the version the save is based on.
 * @param {DatabaseSync} db - Open database
 * @param {ModelSettingsInput} input - Validated choices and the version they are based on
 * @param {string} actor - Who saves
 * @param {Date} now - When
 * @returns {SettingsSaveResult<'settings_changed'>} - Changes, or settings_changed
 */
export const saveModelSettings = (
  db: DatabaseSync,
  input: ModelSettingsInput,
  actor: string,
  now: Date,
): SettingsSaveResult<'settings_changed'> =>
  inTransaction(db, () => {
    const { models } = readCheckSettings(db)

    if (models.version !== input.version) {
      return { ok: false, error: 'settings_changed' }
    }

    const { choices, escalation } = input
    const changes = [
      ...MODEL_TIERS.flatMap((tier) => tierChanges(tier, models.choices, choices)),
      ...escalationChanges(models.escalation, escalation),
    ]

    if (changes.length === 0) {
      return { ok: true, changes }
    }

    const upsert = db.prepare(
      `INSERT INTO check_model_choices (tier, model, effort) VALUES (?, ?, ?)
       ON CONFLICT (tier) DO UPDATE SET model = excluded.model, effort = excluded.effort`,
    )

    for (const tier of MODEL_TIERS) {
      upsert.run(tier, choices[tier].model, choices[tier].effort)
    }

    db.prepare(
      `UPDATE check_settings SET models_version = models_version + 1, escalation_enabled = ?,
         escalation_model = ?, escalation_effort = ? WHERE id = 1`,
    ).run(escalation.enabled ? 1 : 0, escalation.model, escalation.effort)
    appendSettingsChanges(db, changes, actor, now)

    return { ok: true, changes }
  })

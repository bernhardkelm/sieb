import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'

import {
  MODEL_TIERS,
  type CheckSettings,
  type ModelChoice,
  type ModelTier,
} from '#core/checkSettings.ts'
import { resolveModelChoice } from '#core/modelChoice.ts'
import {
  draftOf,
  inputOf,
  isDraftDirty,
  modelProblems,
  type ModelDraft,
} from '@/components/checkSettings/modelDraft'
import { useSettingsSave, type SettingsSave } from '@/composables/useSettingsSave'
import { modelProblemText } from '@/format/checkSettingsText'
import { useCheckSettingsStore } from '@/stores/checkSettingsStore'
import { notifySuccess } from '@/toast/toastManager'

export interface ModelSettingsForm extends Pick<SettingsSave, 'saving' | 'conflict' | 'failure'> {
  /** Input, null until the settings are loaded */
  draft: Ref<ModelDraft | null>
  dirty: ComputedRef<boolean>
  /** What each tier runs with under the current input */
  resolved: ComputedRef<Record<ModelTier, ModelChoice> | null>
  /** Messages of a field by its API name, such as "choices.kev.model" */
  errorsOf: (field: string) => string[]
  /** Drops the input and shows the stored settings */
  discard: () => void
  /** Saves the input, resolves whether it was saved */
  save: () => Promise<boolean>
}

/**
 * Holds the form of model and effort per tier and the escalation. The input is based on the version
 * it was filled from, a newer one from the server replaces it only while nothing is unsaved.
 * @returns {ModelSettingsForm} - Form state and actions
 */
export const useModelSettings = (): ModelSettingsForm => {
  const store = useCheckSettingsStore()
  const { saving, conflict, failure, issues, reset, run } = useSettingsSave()
  const base = ref<CheckSettings['models'] | null>(null)
  const draft = ref<ModelDraft | null>(null)
  const submitted = ref(false)

  const dirty = computed(
    () => draft.value !== null && base.value !== null && isDraftDirty(draft.value, base.value),
  )
  const problems = computed(() => (draft.value === null ? [] : modelProblems(draft.value)))
  const resolved = computed(() => {
    if (draft.value === null) {
      return null
    }

    const { choices } = inputOf(draft.value)

    return Object.fromEntries(
      MODEL_TIERS.map((tier) => [
        tier,
        tier === 'default' ? choices.default : resolveModelChoice(choices, tier),
      ]),
    ) as Record<ModelTier, ModelChoice>
  })

  /**
   * Returns the messages of a field, the local ones once a save was tried, else the server's.
   * @param {string} field - API field
   * @returns {string[]} - Messages
   */
  const errorsOf = (field: string): string[] => {
    const local = submitted.value && problems.value.length > 0 ? problems.value : issues.value

    return local
      .filter((issue) => issue.field === field)
      .map(({ code }) => (field.endsWith('.model') ? modelProblemText(code) : 'Not valid.'))
  }

  /**
   * Bases the input on the stored settings without changing it.
   * @returns {void}
   */
  const rebase = (): void => {
    base.value = store.settings?.models ?? null
    submitted.value = false
    reset()
  }

  /**
   * Fills the form from the stored settings.
   * @returns {void}
   */
  const discard = (): void => {
    rebase()
    draft.value = base.value === null ? null : draftOf(base.value)
  }

  /**
   * Saves the input unless a model is no valid one.
   * @returns {Promise<boolean>} - Whether it was saved
   */
  const save = async (): Promise<boolean> => {
    submitted.value = true

    if (draft.value === null || base.value === null || problems.value.length > 0) {
      return false
    }

    const input = { version: base.value.version, ...inputOf(draft.value) }
    const error = await run(() => store.saveModels(input))

    if (error !== null) {
      return false
    }

    rebase()
    notifySuccess('Model and effort saved', 'They apply from the next check on.')
    return true
  }

  watch(
    () => store.settings?.models,
    () => {
      if (!dirty.value) {
        discard()
      }
    },
    { immediate: true },
  )

  return {
    draft,
    dirty,
    resolved,
    saving,
    conflict,
    failure,
    errorsOf,
    discard,
    save,
  }
}

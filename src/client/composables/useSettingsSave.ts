import { ref, type Ref } from 'vue'

import type { ValidationIssue } from '#core/errorApiTypes.ts'
import { ApiError } from '@/api/ApiError'
import { errorMessage } from '@/api/apiRequest'

export interface SettingsSave {
  saving: Ref<boolean>
  /** Whether somebody else saved these settings since the form was filled */
  conflict: Ref<boolean>
  /** Validation errors of the last save, per API field */
  issues: Ref<ValidationIssue[]>
  /** Message of a save that failed for another reason */
  failure: Ref<string | null>
  /** Forgets the outcome of the last save */
  reset: () => void
  /** Runs a save, one at a time, resolves the error code or null once saved */
  run: (save: () => Promise<void>) => Promise<string | null>
}

/**
 * Holds the state of saving one group of Auto-check settings: the request in flight, the conflict
 * with a newer save, the validation errors and any other failure.
 * @returns {SettingsSave} - State and the guarded save
 */
export const useSettingsSave = (): SettingsSave => {
  const saving = ref(false)
  const conflict = ref(false)
  const issues = ref<ValidationIssue[]>([])
  const failure = ref<string | null>(null)

  /**
   * Forgets the outcome of the last save.
   * @returns {void}
   */
  const reset = (): void => {
    conflict.value = false
    issues.value = []
    failure.value = null
  }

  /**
   * Records why a save failed.
   * @param {unknown} error - Thrown value
   * @returns {string} - Error code
   */
  const record = (error: unknown): string => {
    const code = error instanceof ApiError ? error.code : 'unknown'

    if (code === 'settings_changed') {
      conflict.value = true
    } else if (error instanceof ApiError && error.isValidation) {
      issues.value = error.errors
    } else if (code !== 'private_access_confirm_required') {
      failure.value = errorMessage(error)
    }

    return code
  }

  /**
   * Runs a save unless one is in flight.
   * @param {() => Promise<void>} save - Save, rejects with the server error
   * @returns {Promise<string | null>} - Error code, null once saved
   */
  const run = async (save: () => Promise<void>): Promise<string | null> => {
    if (saving.value) {
      return 'busy'
    }

    saving.value = true
    reset()

    try {
      await save()
      return null
    } catch (error) {
      return record(error)
    } finally {
      saving.value = false
    }
  }

  return { saving, conflict, issues, failure, reset, run }
}

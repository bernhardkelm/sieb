import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'

import type {
  CheckSettings,
  CheckSettingsChange,
  ModelSettingsInput,
  WebHostSettingsInput,
} from '#core/checkSettings.ts'
import { errorMessage } from '@/api/apiRequest'
import {
  fetchCheckSettings,
  fetchCheckSettingsChanges,
  saveModelSettings,
  saveWebHostSettings,
} from '@/api/checkSettingsApi'

/**
 * Holds the Auto-check settings as the server stores them and the loaded pages of their change
 * log. Unsaved input lives in the forms, not here.
 */
export const useCheckSettingsStore = defineStore('checkSettings', () => {
  const settings = shallowRef<CheckSettings | null>(null)
  const error = ref<string | null>(null)
  const changes = shallowRef<CheckSettingsChange[]>([])
  const nextChange = ref<number | null>(null)
  const changesError = ref<string | null>(null)

  /**
   * Fetches the newest page of the change log; a failure keeps the list and records the message.
   * @returns {Promise<void>}
   */
  const loadChanges = async (): Promise<void> => {
    try {
      const page = await fetchCheckSettingsChanges()

      changes.value = page.changes
      nextChange.value = page.next
      changesError.value = null
    } catch (failure) {
      changesError.value = errorMessage(failure)
    }
  }

  /**
   * Appends the next page of the change log.
   * @returns {Promise<void>}
   */
  const loadOlderChanges = async (): Promise<void> => {
    if (nextChange.value === null) {
      return
    }

    try {
      const page = await fetchCheckSettingsChanges(nextChange.value)
      const known = new Set(changes.value.map((change) => change.id))

      changes.value = [...changes.value, ...page.changes.filter((change) => !known.has(change.id))]
      nextChange.value = page.next
      changesError.value = null
    } catch (failure) {
      changesError.value = errorMessage(failure)
    }
  }

  /**
   * Fetches the settings and the change log; a failure keeps the last answer.
   * @returns {Promise<void>}
   */
  const load = async (): Promise<void> => {
    try {
      settings.value = await fetchCheckSettings()
      error.value = null
    } catch (failure) {
      error.value = errorMessage(failure)
      return
    }

    await loadChanges()
  }

  /**
   * Saves model and effort and refetches the change log.
   * @param {ModelSettingsInput} input - Choices and their base version
   * @returns {Promise<void>}
   * @throws {ApiError} - When the server refuses the save
   */
  const saveModels = async (input: ModelSettingsInput): Promise<void> => {
    settings.value = await saveModelSettings(input)
    void loadChanges()
  }

  /**
   * Saves the hosts and refetches the change log.
   * @param {WebHostSettingsInput} input - Hosts and their base version
   * @returns {Promise<void>}
   * @throws {ApiError} - When the server refuses the save
   */
  const saveWebHosts = async (input: WebHostSettingsInput): Promise<void> => {
    settings.value = await saveWebHostSettings(input)
    void loadChanges()
  }

  return {
    settings,
    loaded: computed(() => settings.value !== null),
    error,
    changes,
    hasOlderChanges: computed(() => nextChange.value !== null),
    changesError,
    load,
    loadChanges,
    loadOlderChanges,
    saveModels,
    saveWebHosts,
  }
})

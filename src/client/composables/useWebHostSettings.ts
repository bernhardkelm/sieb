import { computed, watch, type ComputedRef, type Ref, type ShallowRef } from 'vue'

import type { WebHostSettingsInput } from '#core/checkSettings.ts'
import {
  privateAccessQuestion,
  storedHostsQuestion,
  unconfirmedHosts,
  type PrivateAccessQuestion,
} from '@/components/checkSettings/privateAccessQuestion'
import { useConfirmAction } from '@/composables/useConfirmAction'
import { useSettingsSave, type SettingsSave } from '@/composables/useSettingsSave'
import { useWebHostDraft, type WebHostDraft } from '@/composables/useWebHostDraft'
import { hostProblemText } from '@/format/checkSettingsText'
import { useCheckSettingsStore } from '@/stores/checkSettingsStore'
import { notifySuccess } from '@/toast/toastManager'

export interface WebHostSettingsForm
  extends
    Pick<SettingsSave, 'saving' | 'conflict' | 'failure'>,
    Omit<WebHostDraft, 'base' | 'fill' | 'problems'> {
  /** Message per own host that may not be saved */
  ownErrors: ComputedRef<Record<string, string>>
  /** Messages about the list as a whole */
  listErrors: ComputedRef<string[]>
  /** Stored own hosts that are left out of the claims */
  unconfirmed: ComputedRef<string[]>
  /** Drops the input and shows the stored hosts */
  discard: () => void
  /** Saves the input, resolves whether it was saved; asks first when the server wants it confirmed */
  save: () => Promise<boolean>
  /** Asks to confirm the stored hosts, unsaved input stays */
  confirmStored: () => void
  /** Private access question, null before the first one */
  question: Readonly<ShallowRef<PrivateAccessQuestion | null>>
  /** Whether the question is open */
  confirmOpen: Ref<boolean>
  confirm: () => Promise<boolean>
}

/**
 * Holds the form of the hosts WebFetch may reach. The input is based on the version it was filled
 * from, a newer one from the server replaces it only while nothing is unsaved.
 * @returns {WebHostSettingsForm} - Form state and actions
 */
export const useWebHostSettings = (): WebHostSettingsForm => {
  const store = useCheckSettingsStore()
  const { saving, conflict, failure, issues, reset, run } = useSettingsSave()
  const { base, fill, problems, ...draft } = useWebHostDraft()
  const { source, disabled, own, entry, dirty, add } = draft

  const ownErrors = computed(() =>
    Object.fromEntries(
      problems.value.flatMap(({ index, code }) =>
        index === null ? [] : [[own.value[index] ?? '', hostProblemText(code)]],
      ),
    ),
  )
  const listErrors = computed(() => [
    ...problems.value.flatMap(({ index, code }) => (index === null ? [hostProblemText(code)] : [])),
    ...issues.value.map(({ field, code }) => {
      const host = field?.startsWith('own.') ? own.value[Number(field.slice(4))] : undefined

      return host === undefined
        ? 'The server refused the list.'
        : `${host}: ${hostProblemText(code)}`
    }),
  ])
  const unconfirmed = computed(() =>
    unconfirmedHosts(base.value, store.settings?.privateAccess === true),
  )

  /**
   * Fills the form from the stored settings.
   * @returns {void}
   */
  const discard = (): void => {
    fill(store.settings?.webHosts ?? null)
    reset()
  }

  /**
   * Returns the question about the unsaved input.
   * @returns {PrivateAccessQuestion} - Question
   */
  const draftQuestion = (): PrivateAccessQuestion =>
    privateAccessQuestion(base.value, {
      source: source.value,
      disabled: disabled.value,
      own: own.value,
    })

  /**
   * Sends hosts; input typed meanwhile stays, based on the stored result.
   * @param {WebHostSettingsInput} input - Hosts and the version they are based on
   * @returns {Promise<string | null>} - Error code, null once saved
   */
  const send = async (input: WebHostSettingsInput): Promise<string | null> => {
    const error = await run(() => store.saveWebHosts(input))

    if (error === null) {
      base.value = store.settings?.webHosts ?? null
      notifySuccess('Web hosts saved', 'They apply from the next check on.')
    }

    return error
  }

  const question = useConfirmAction<PrivateAccessQuestion>(async ({ input }) => {
    await send(input)
  })

  /**
   * Adds a typed host and saves, after the private access question where the server asks for it.
   * @returns {Promise<boolean>} - Whether it was saved
   */
  const save = async (): Promise<boolean> => {
    if ((entry.value.trim() !== '' && !add()) || problems.value.length > 0) {
      return false
    }

    const { confirmPrivate: _confirm, ...input } = draftQuestion().input
    const error = await send(input)

    if (error === 'private_access_confirm_required') {
      question.ask(draftQuestion())
    }

    return error === null
  }

  /**
   * Asks to confirm the stored hosts as they are.
   * @returns {void}
   */
  const confirmStored = (): void => {
    if (base.value !== null) {
      question.ask(storedHostsQuestion(base.value))
    }
  }

  watch(
    () => store.settings?.webHosts,
    () => {
      if (!dirty.value) {
        discard()
      }
    },
    { immediate: true },
  )

  return {
    ...draft,
    saving,
    conflict,
    failure,
    ownErrors,
    listErrors,
    unconfirmed,
    discard,
    save,
    confirmStored,
    question: question.target,
    confirmOpen: question.open,
    confirm: question.confirm,
  }
}

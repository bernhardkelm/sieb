import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'

import type { CheckSettings, SettingSource } from '#core/checkSettings.ts'
import { ownHostProblems, type OwnHostProblem } from '#core/webHosts/ownHostProblems.ts'
import { normalizeWebHost } from '#core/webHosts/webHostProblem.ts'
import { hostProblemText } from '@/format/checkSettingsText'

export interface WebHostDraft {
  /** Stored hosts the input is based on, null before they loaded */
  base: Ref<CheckSettings['webHosts'] | null>
  source: Ref<SettingSource>
  disabled: Ref<string[]>
  own: Ref<string[]>
  /** Host being typed, counts as unsaved input */
  entry: Ref<string>
  entryErrors: Ref<string[]>
  dirty: ComputedRef<boolean>
  problems: ComputedRef<OwnHostProblem[]>
  /** Fills the input from stored hosts */
  fill: (stored: CheckSettings['webHosts'] | null) => void
  toggle: (host: string, on: boolean) => void
  /** Adds the typed host, returns whether it was valid */
  add: () => boolean
  remove: (host: string) => void
}

/**
 * Returns whether two lists hold the same hosts in any order.
 * @param {readonly string[]} left - Hosts
 * @param {readonly string[]} right - Hosts
 * @returns {boolean} - True for the same hosts
 */
const sameHosts = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((host) => right.includes(host))

/**
 * Holds the unsaved input of the web hosts: who decides, the switched off built-in hosts, the own
 * ones and the host being typed, with what is wrong about them.
 * @returns {WebHostDraft} - Input and the actions that change it
 */
export const useWebHostDraft = (): WebHostDraft => {
  const base = ref<CheckSettings['webHosts'] | null>(null)
  const source = ref<SettingSource>('worker')
  const disabled = ref<string[]>([])
  const own = ref<string[]>([])
  const entry = ref('')
  const entryErrors = ref<string[]>([])

  const storedOwn = computed(() => base.value?.own.map(({ host }) => host) ?? [])
  const dirty = computed(
    () =>
      base.value !== null &&
      (source.value !== base.value.source ||
        entry.value.trim() !== '' ||
        !sameHosts(disabled.value, base.value.disabled) ||
        !sameHosts(own.value, storedOwn.value)),
  )

  /**
   * Adds the typed host unless it is refused.
   * @returns {boolean} - Whether it was added
   */
  const add = (): boolean => {
    const host = normalizeWebHost(entry.value)
    const next = [...own.value, host]
    const problem = ownHostProblems(next, disabled.value).find(
      ({ index }) => index === null || index === next.length - 1,
    )

    if (problem) {
      entryErrors.value = [hostProblemText(problem.code)]
      return false
    }

    own.value = next
    entry.value = ''
    entryErrors.value = []
    return true
  }

  watch(entry, () => {
    entryErrors.value = []
  })

  return {
    base,
    source,
    disabled,
    own,
    entry,
    entryErrors,
    dirty,
    problems: computed(() => ownHostProblems(own.value, disabled.value)),
    fill: (stored) => {
      base.value = stored
      source.value = stored?.source ?? 'worker'
      disabled.value = [...(stored?.disabled ?? [])]
      own.value = [...storedOwn.value]
      entry.value = ''
      entryErrors.value = []
    },
    toggle: (host, on) => {
      disabled.value = on
        ? disabled.value.filter((candidate) => candidate !== host)
        : [...new Set([...disabled.value, host])]
    },
    add,
    remove: (host) => {
      own.value = own.value.filter((candidate) => candidate !== host)
    },
  }
}

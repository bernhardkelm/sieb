import { computed, type ComputedRef, type Ref } from 'vue'

import type { CheckView, ChecksResponse } from '#core/check.ts'
import type { CheckPause } from '#core/usageLimit.ts'
import { latestChecksByFinding, openChecksOf } from '@/components/checks/checkLookup'
import { createCheckLookups, type CheckLookups } from '@/stores/checkLookups'

export interface ChecksReads extends CheckLookups {
  workerOnline: ComputedRef<boolean>
  pause: ComputedRef<CheckPause | null>
  open: ComputedRef<CheckView[]>
  running: ComputedRef<CheckView | null>
  queued: ComputedRef<CheckView[]>
  recent: ComputedRef<CheckView[]>
  retentionDays: ComputedRef<number | null>
}

/**
 * Derives what the views read from the last checks answer.
 * @param {Readonly<Ref<ChecksResponse | null>>} response - Last answer, null before the first one
 * @returns {ChecksReads} - Worker state, pause, checks and the lookups by finding
 */
export const createChecksReads = (response: Readonly<Ref<ChecksResponse | null>>): ChecksReads => ({
  workerOnline: computed(() => response.value?.workerOnline === true),
  pause: computed(() => response.value?.pause ?? null),
  open: computed(() => openChecksOf(response.value)),
  running: computed(() => response.value?.running ?? null),
  queued: computed(() => response.value?.queued ?? []),
  recent: computed(() => response.value?.recent ?? []),
  retentionDays: computed(() => response.value?.retentionDays ?? null),
  ...createCheckLookups(computed(() => latestChecksByFinding(response.value))),
})

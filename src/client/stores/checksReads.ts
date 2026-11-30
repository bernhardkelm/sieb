import { computed, type ComputedRef, type Ref } from 'vue'

import type { CheckView, ChecksResponse } from '#core/check.ts'
import { DEFAULT_CHECK_CONCURRENCY } from '#core/checkLimits.ts'
import type { CheckPause } from '#core/usageLimit.ts'
import { latestChecksByFinding, openChecksOf } from '@/components/checks/checkLookup'
import { createCheckLookups, type CheckLookups } from '@/stores/checkLookups'

export interface ChecksReads extends CheckLookups {
  workerOnline: ComputedRef<boolean>
  pause: ComputedRef<CheckPause | null>
  /** Checks that may run at once, 1 before the first answer */
  concurrency: ComputedRef<number>
  open: ComputedRef<CheckView[]>
  running: ComputedRef<CheckView[]>
  queued: ComputedRef<CheckView[]>
  recent: ComputedRef<CheckView[]>
  retentionDays: ComputedRef<number | null>
}

/**
 * Derives what the views read from the last checks answer.
 * @param {Readonly<Ref<ChecksResponse | null>>} response - Last answer, null before the first one
 * @returns {ChecksReads} - Worker state, pause, concurrency, checks and the lookups by finding
 */
export const createChecksReads = (response: Readonly<Ref<ChecksResponse | null>>): ChecksReads => ({
  workerOnline: computed(() => response.value?.workerOnline === true),
  pause: computed(() => response.value?.pause ?? null),
  concurrency: computed(() => response.value?.concurrency ?? DEFAULT_CHECK_CONCURRENCY),
  open: computed(() => openChecksOf(response.value)),
  running: computed(() => response.value?.running ?? []),
  queued: computed(() => response.value?.queued ?? []),
  recent: computed(() => response.value?.recent ?? []),
  retentionDays: computed(() => response.value?.retentionDays ?? null),
  ...createCheckLookups(computed(() => latestChecksByFinding(response.value))),
})

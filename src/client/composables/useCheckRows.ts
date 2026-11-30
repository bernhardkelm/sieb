import { computed, ref, type ComputedRef, type WritableComputedRef } from 'vue'

import type { CheckView } from '#core/check.ts'
import {
  emptyCheckFilters,
  filterChecks,
  type CheckFilters,
} from '@/components/checks/checkFilters'
import { CHECK_SORT_COLUMNS, sortChecks, type CheckSortColumn } from '@/components/checks/checkSort'
import { isCheckRoute } from '@/composables/useCheckRoute'
import { useListSort, type ListSort } from '@/composables/useListSort'
import { useQueryFilters } from '@/composables/useQueryFilters'
import { checkRowKey } from '@/keyboard/rowKey'
import { checkFilterParams, readCheckFilters, sameCheckFilters } from '@/router/checkFilterQuery'
import { useCheckHistoryStore } from '@/stores/checkHistoryStore'
import { useMeStore } from '@/stores/meStore'

export type CheckSort = ListSort<CheckSortColumn>

export interface CheckRows {
  /** Filter bar state, kept in the query */
  filters: WritableComputedRef<CheckFilters>
  sort: CheckSort
  /** Ended checks passing the filters, in the sort order */
  rows: ComputedRef<CheckView[]>
  keys: ComputedRef<string[]>
}

/**
 * Lists the ended checks that pass the filters of the query (`q`, `state`, `mine`) in the order of
 * the `sort` and `dir` query params. The query is the source while the Checks page or its check
 * panel shows, so reload and links keep the list.
 * @returns {CheckRows} - Filters, sort and the listed checks
 */
export const useCheckRows = (): CheckRows => {
  const history = useCheckHistoryStore()
  const me = useMeStore()
  const state = ref<CheckFilters>(emptyCheckFilters())
  const sort = useListSort(CHECK_SORT_COLUMNS)

  const { filters } = useQueryFilters<CheckFilters>({
    current: () => state.value,
    apply: (next) => {
      state.value = next
    },
    read: readCheckFilters,
    params: checkFilterParams,
    same: sameCheckFilters,
    empty: emptyCheckFilters,
    reads: isCheckRoute,
  })

  const rows = computed(() =>
    sortChecks(filterChecks(history.items, filters.value, me.username), sort.sort.value),
  )

  return {
    filters,
    sort,
    rows,
    keys: computed(() => rows.value.map((check) => checkRowKey(check.id))),
  }
}

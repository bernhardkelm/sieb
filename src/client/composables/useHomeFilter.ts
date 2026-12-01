import { computed, type ComputedRef, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import type { DueBucket } from '@/components/home/dueBucket'
import {
  cellParams,
  DUE_QUERY,
  readHomeFilter,
  sameCell,
  type HomeFilter,
} from '@/components/home/homeFilter'
import type { CellFilter } from '@/components/home/workGrid'
import { withQueryParams } from '@/router/queryParam'

/** Sets or clears a filter, resolves to true when it is set */
type Toggle<T> = (value: T) => Promise<boolean>

export interface HomeFilterState {
  filter: ComputedRef<HomeFilter>
  toggleCell: Toggle<CellFilter>
  toggleDue: Toggle<DueBucket>
}

/**
 * Keeps the filter of the Home lists in the query, so reload and links keep it. Setting the
 * value that is already set clears it.
 * @param {Readonly<Ref<boolean>>} showExposure - Whether the grid has exposure columns
 * @returns {HomeFilterState} - Filter and its toggles
 */
export const useHomeFilter = (showExposure: Readonly<Ref<boolean>>): HomeFilterState => {
  const route = useRoute()
  const router = useRouter()
  const filter = computed(() => readHomeFilter(route.query, showExposure.value))

  /**
   * Writes query params, keeping the others.
   * @param {Record<string, string | null>} params - Value per param, null removes it
   * @returns {Promise<void>} - Resolves once the route changed
   */
  const write = async (params: Record<string, string | null>): Promise<void> => {
    await router.replace({ query: withQueryParams(route.query, params) })
  }

  /**
   * Filters the lists to a grid cell.
   * @param {CellFilter} cell - Cell
   * @returns {Promise<boolean>} - True when the filter is set, false when cleared
   */
  const toggleCell = async (cell: CellFilter): Promise<boolean> => {
    const set = !sameCell(cell, filter.value.cell)

    await write(cellParams(set ? cell : null))

    return set
  }

  /**
   * Filters the lists to a due column.
   * @param {DueBucket} bucket - Bucket of the column
   * @returns {Promise<boolean>} - True when the filter is set, false when cleared
   */
  const toggleDue = async (bucket: DueBucket): Promise<boolean> => {
    const set = bucket !== filter.value.due

    await write({ [DUE_QUERY]: set ? bucket : null })

    return set
  }

  return { filter, toggleCell, toggleDue }
}

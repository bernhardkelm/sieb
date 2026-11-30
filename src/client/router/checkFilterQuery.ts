import type { LocationQuery } from 'vue-router'

import { ENDED_CHECK_STATES, type EndedCheckState } from '#core/check.ts'
import type { CheckFilters } from '@/components/checks/checkFilters'
import {
  FILTER_QUERY,
  FLAG_ON,
  flagParam,
  listParam,
  readEntries,
} from '@/router/findingFilterQuery'
import { readQueryParam } from '@/router/queryParam'

export const CHECK_STATE_QUERY = 'state'
export const CHECK_MINE_QUERY = 'mine'

/**
 * Reads an ended check state case-insensitively.
 * @param {string} entry - Param entry
 * @returns {EndedCheckState | null} - State, null for other entries
 */
const readState = (entry: string): EndedCheckState | null =>
  ENDED_CHECK_STATES.find((state) => state === entry.toLowerCase()) ?? null

/**
 * Reads the check filters from the route query; unknown values are ignored.
 * @param {LocationQuery} query - Route query
 * @returns {CheckFilters} - Filters, empty ones for absent params
 */
export const readCheckFilters = (query: LocationQuery): CheckFilters => ({
  q: readQueryParam(query, FILTER_QUERY.q) ?? '',
  state: readEntries(readQueryParam(query, CHECK_STATE_QUERY), readState),
  mine: readQueryParam(query, CHECK_MINE_QUERY) === FLAG_ON,
})

/**
 * Returns the query params of the check filters, null for each filter that is not set, so
 * withQueryParams removes it.
 * @param {CheckFilters} filters - Filters
 * @returns {Record<string, string | null>} - Value per param
 */
export const checkFilterParams = (filters: CheckFilters): Record<string, string | null> => ({
  [FILTER_QUERY.q]: filters.q === '' ? null : filters.q,
  [CHECK_STATE_QUERY]: listParam(filters.state),
  [CHECK_MINE_QUERY]: flagParam(filters.mine),
})

/**
 * Returns whether two check filter states are equal.
 * @param {CheckFilters} a - First filters
 * @param {CheckFilters} b - Second filters
 * @returns {boolean} - True when every filter matches
 */
export const sameCheckFilters = (a: CheckFilters, b: CheckFilters): boolean =>
  JSON.stringify(checkFilterParams(a)) === JSON.stringify(checkFilterParams(b))

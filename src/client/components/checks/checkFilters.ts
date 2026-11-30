import type { CheckView, EndedCheckState } from '#core/check.ts'
import { containsSearch, passesSelection } from '@/components/filters/aggregateFilters'

/** Filters of the check history, set from its filter bar */
export interface CheckFilters {
  q: string
  state: EndedCheckState[]
  mine: boolean // only checks the acting user requested
}

/**
 * Returns check filters that match everything.
 * @returns {CheckFilters} - Empty filters
 */
export const emptyCheckFilters = (): CheckFilters => ({ q: '', state: [], mine: false })

/**
 * Returns whether any filter narrows the history.
 * @param {CheckFilters} filters - Filter state
 * @returns {boolean} - True when a filter is set
 */
export const hasCheckFilters = (filters: CheckFilters): boolean =>
  filters.q.trim() !== '' || filters.state.length > 0 || filters.mine

/**
 * Filters ended checks, keeping their order. The search looks at the vuln_id, the image and the
 * check number as "#12".
 * @param {readonly CheckView[]} checks - Ended checks
 * @param {CheckFilters} filters - Filters
 * @param {string | null} me - Acting user, null matches no check with the mine filter
 * @returns {CheckView[]} - Matching checks
 */
export const filterChecks = (
  checks: readonly CheckView[],
  filters: CheckFilters,
  me: string | null,
): CheckView[] =>
  checks.filter(
    (check) =>
      passesSelection<string>(filters.state, check.state) &&
      (!filters.mine || check.requestedBy === me) &&
      containsSearch([check.vulnId, check.imageRef, `#${check.id}`], filters.q),
  )

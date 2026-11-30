import { ENDED_CHECK_STATES, type CheckView } from '#core/check.ts'
import { CHECK_TIERS } from '#core/checkTier.ts'
import { PROPOSAL_STATES, PROPOSAL_VERDICTS } from '#core/proposal.ts'
import { sortItems, type SortColumns, type SortState } from '@/components/list/listSort'
import { imageSortName } from '@/format/imageName'

export type CheckSortColumn =
  | 'state'
  | 'vulnId'
  | 'image'
  | 'outcome'
  | 'tier'
  | 'requestedBy'
  | 'finishedAt'
  | 'durationMs'

const STATE_ORDER: readonly string[] = ENDED_CHECK_STATES

export const CHECK_SORT_COLUMNS: SortColumns<CheckView, CheckSortColumn> = {
  state: { label: 'State', first: 'asc', value: (check) => STATE_ORDER.indexOf(check.state) },
  vulnId: { label: 'CVE', first: 'asc', value: (check) => check.vulnId },
  image: { label: 'Image', first: 'asc', value: (check) => imageSortName(check.imageRef) },
  outcome: {
    label: 'Outcome',
    first: 'asc',
    value: (check) =>
      check.proposalVerdict === null || check.proposalState === null
        ? null
        : [
            PROPOSAL_VERDICTS.indexOf(check.proposalVerdict),
            PROPOSAL_STATES.indexOf(check.proposalState),
          ],
  },
  tier: {
    label: 'Tier',
    first: 'asc',
    value: (check) => (check.tier === null ? null : CHECK_TIERS.indexOf(check.tier)),
  },
  requestedBy: { label: 'Requested by', first: 'asc', value: (check) => check.requestedBy },
  finishedAt: {
    label: 'Ended',
    first: 'desc',
    value: (check) => (check.finishedAt === null ? null : Date.parse(check.finishedAt)),
  },
  durationMs: { label: 'Duration', first: 'desc', value: (check) => check.durationMs },
}

/**
 * Sorts ended checks by a column, ties newest first. Checks without a proposal or a duration sort
 * last in both directions.
 * @param {readonly CheckView[]} checks - Checks, newest first
 * @param {SortState<CheckSortColumn> | null} sort - Active sort, null keeps newest first
 * @returns {CheckView[]} - Sorted copy
 */
export const sortChecks = (
  checks: readonly CheckView[],
  sort: SortState<CheckSortColumn> | null,
): CheckView[] => sortItems(checks, CHECK_SORT_COLUMNS, sort)

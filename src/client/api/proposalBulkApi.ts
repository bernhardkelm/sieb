import type {
  BulkAcceptItem,
  BulkAcceptRequest,
  BulkProposalResult,
  BulkRejectRequest,
} from '#core/proposalBulk.ts'
import { apiRequest } from '@/api/apiRequest'
import { PROPOSALS_URL } from '@/api/proposalsApi'

/** Proposals per request, small enough for the progress to move while the server works */
export const BULK_REQUEST_SIZE = 10

export interface BulkRunOptions {
  /** Called after each request with the proposals handled so far and in all */
  onProgress?: (done: number, total: number) => void
  /** Returns whether to send no further request */
  shouldStop?: () => boolean
}

export interface BulkRunOutcome {
  /** Results of the requests that went through, one per proposal in request order */
  results: BulkProposalResult[]
  /** Failure of the request that ended the run, null when none failed */
  error: unknown
  /** Whether shouldStop ended the run before every proposal was sent */
  stopped: boolean
}

/**
 * Sends items in requests of BULK_REQUEST_SIZE, one after the other, and keeps the results of
 * every request that went through when a later one fails or the run is stopped.
 * @param {readonly T[]} items - Items
 * @param {(batch: T[]) => Promise<{ results: BulkProposalResult[] }>} send - Sends one request
 * @param {BulkRunOptions} options - Progress callback and stop check
 * @returns {Promise<BulkRunOutcome>} - Results so far, the failure and whether it was stopped
 */
const inBatches = async <T>(
  items: readonly T[],
  send: (batch: T[]) => Promise<{ results: BulkProposalResult[] }>,
  { onProgress, shouldStop }: BulkRunOptions,
): Promise<BulkRunOutcome> => {
  const results: BulkProposalResult[] = []

  for (let start = 0; start < items.length; start += BULK_REQUEST_SIZE) {
    if (start > 0 && shouldStop?.() === true) {
      return { results, error: null, stopped: true }
    }

    try {
      results.push(...(await send(items.slice(start, start + BULK_REQUEST_SIZE))).results)
    } catch (error) {
      return { results, error, stopped: false }
    }

    onProgress?.(results.length, items.length)
  }

  return { results, error: null, stopped: false }
}

/**
 * Accepts proposals unchanged, one at a time on the server and in requests of
 * BULK_REQUEST_SIZE; inconclusive ones and those whose decisions changed meanwhile come back
 * skipped.
 * @param {readonly BulkAcceptItem[]} items - Proposal ids with the decisions the Inbox showed
 * @param {BulkRunOptions} options - Progress callback and stop check
 * @returns {Promise<BulkRunOutcome>} - Outcome per sent proposal in request order, and why the run ended early
 */
export const bulkAcceptProposals = (
  items: readonly BulkAcceptItem[],
  options: BulkRunOptions = {},
): Promise<BulkRunOutcome> =>
  inBatches(
    items,
    (batch) =>
      apiRequest(`${PROPOSALS_URL}/bulk-accept`, 'POST', {
        items: batch,
      } satisfies BulkAcceptRequest),
    options,
  )

/**
 * Rejects proposals with one reason that goes back to every proposer, in requests of
 * BULK_REQUEST_SIZE.
 * @param {readonly number[]} ids - Proposal ids
 * @param {string} reason - Why the proposals are wrong, 1 to 2000 characters
 * @param {BulkRunOptions} options - Progress callback and stop check
 * @returns {Promise<BulkRunOutcome>} - Outcome per sent proposal in request order, and why the run ended early
 */
export const bulkRejectProposals = (
  ids: readonly number[],
  reason: string,
  options: BulkRunOptions = {},
): Promise<BulkRunOutcome> =>
  inBatches(
    ids,
    (batch) =>
      apiRequest(`${PROPOSALS_URL}/bulk-reject`, 'POST', {
        ids: batch,
        reason,
      } satisfies BulkRejectRequest),
    options,
  )

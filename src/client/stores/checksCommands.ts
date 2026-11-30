import { cancelCheck, createChecks, resumeChecks } from '@/api/checksApi'
import { createInBatches, type CheckBatchResult } from '@/stores/checkBatches'

export interface ChecksCommands {
  /** Queues checks for findings, force also those an open proposal already covers */
  create: (findingIds: readonly number[], force?: boolean) => Promise<CheckBatchResult>
  /** Cancels a queued or running check */
  cancel: (id: number) => Promise<void>
  /** Ends the pause after a Claude limit */
  resume: () => Promise<void>
}

/**
 * Creates the writes of the checks, each refetches at once.
 * @param {() => void} refetch - Refetches the checks
 * @returns {ChecksCommands} - Commands
 */
export const createChecksCommands = (refetch: () => void): ChecksCommands => {
  /**
   * Queues checks in requests of at most MAX_CHECK_FINDINGS, then refetches once.
   * @param {readonly number[]} findingIds - Finding ids
   * @param {boolean} force - Queues findings an open proposal already covers
   * @returns {Promise<CheckBatchResult>} - Queued and skipped findings, the failed request if any
   */
  const create = async (
    findingIds: readonly number[],
    force = false,
  ): Promise<CheckBatchResult> => {
    const result = await createInBatches(
      (ids) => (force ? createChecks(ids, true) : createChecks(ids)),
      findingIds,
    )

    refetch()
    return result
  }

  /**
   * Cancels a queued or running check.
   * @param {number} id - Check id
   * @returns {Promise<void>} - Resolves once cancelled
   */
  const cancel = async (id: number): Promise<void> => {
    await cancelCheck(id)
    refetch()
  }

  /**
   * Ends the pause after a Claude limit.
   * @returns {Promise<void>} - Resolves once ended
   */
  const resume = async (): Promise<void> => {
    await resumeChecks()
    refetch()
  }

  return { create, cancel, resume }
}

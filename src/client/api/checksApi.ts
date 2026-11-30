import type { CheckDetail, CheckHistoryResponse, ChecksResponse } from '#core/check.ts'
import type { CheckCreateRequest, CheckCreateResponse } from '#core/checkQueueing.ts'
import { apiRequest } from '@/api/apiRequest'
import { queryString } from '@/api/queryString'

export const CHECKS_URL = '/api/checks'

/**
 * Fetches the Auto-checks: whether the feature is on, the worker state, how many checks may
 * run at once, the running ones, the queue and the recent ones.
 * @returns {Promise<ChecksResponse>} - Checks
 */
export const fetchChecks = (): Promise<ChecksResponse> => apiRequest(CHECKS_URL)

/**
 * Fetches one page of the ended checks, newest first.
 * @param {string | null} before - Cursor of the previous page, null for the first page
 * @returns {Promise<CheckHistoryResponse>} - Checks and the next cursor
 */
export const fetchCheckHistory = (before: string | null): Promise<CheckHistoryResponse> =>
  apiRequest(`${CHECKS_URL}/history${queryString({ before })}`)

/**
 * Fetches everything sieb stores about a check.
 * @param {number} id - Check id
 * @returns {Promise<CheckDetail>} - Check, rejects with 404 for an unknown or deleted one
 */
export const fetchCheckDetail = (id: number): Promise<CheckDetail> =>
  apiRequest(`${CHECKS_URL}/${id}`)

/**
 * Queues an Auto-check per finding, the server skips the ones it cannot check.
 * @param {number[]} findingIds - Finding ids, 1 to 100
 * @param {boolean} force - Queues findings an open proposal already covers as related findings
 * @returns {Promise<CheckCreateResponse>} - Queued checks and the skipped findings with their reason
 */
export const createChecks = (findingIds: number[], force = false): Promise<CheckCreateResponse> =>
  apiRequest(CHECKS_URL, 'POST', {
    findingIds,
    ...(force ? { force: true } : {}),
  } satisfies CheckCreateRequest)

/**
 * Ends the pause after a Claude limit.
 * @returns {Promise<void>} - Resolves once ended
 */
export const resumeChecks = async (): Promise<void> => {
  await apiRequest<unknown>(`${CHECKS_URL}/resume`, 'POST')
}

/**
 * Cancels a queued or running check.
 * @param {number} id - Check id
 * @returns {Promise<void>} - Resolves once cancelled
 */
export const cancelCheck = async (id: number): Promise<void> => {
  await apiRequest<unknown>(`${CHECKS_URL}/${id}`, 'DELETE')
}

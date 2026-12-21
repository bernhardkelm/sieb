import { describe, expect, it, vi } from 'vitest'

import type { BulkProposalResult } from '#core/proposalBulk.ts'
import { apiRequest } from '@/api/apiRequest'
import { BULK_REQUEST_SIZE, bulkAcceptProposals, bulkRejectProposals } from '@/api/proposalBulkApi'

vi.mock('@/api/apiRequest', () => ({
  apiRequest: vi.fn<typeof apiRequest>(),
}))

/**
 * Answers every bulk request with accepted results for the proposals it sent.
 * @returns {void}
 */
const answerAccepted = (): void => {
  vi.mocked(apiRequest).mockReset()
  vi.mocked(apiRequest).mockImplementation(async (_url, _method, body) => ({
    results: (body as { items: { id: number }[] }).items.map(({ id }): BulkProposalResult => ({
      id,
      vulnId: `CVE-2025-${id}`,
      outcome: 'accepted',
    })),
  }))
}

/**
 * Builds accept items with ids from 1.
 * @param {number} count - Items
 * @returns {{ id: number, expectedDecisionIds: [] }[]} - Items
 */
const itemsOf = (count: number): { id: number; expectedDecisionIds: [] }[] =>
  Array.from({ length: count }, (_, index) => ({ id: index + 1, expectedDecisionIds: [] }))

describe('proposalBulkApi', () => {
  it('sends small requests one after the other and reports the progress after each', async () => {
    answerAccepted()
    const onProgress = vi.fn<(done: number, total: number) => void>()

    const outcome = await bulkAcceptProposals(itemsOf(BULK_REQUEST_SIZE * 2 + 3), { onProgress })

    expect(apiRequest).toHaveBeenCalledTimes(3)
    expect(onProgress.mock.calls).toEqual([
      [BULK_REQUEST_SIZE, BULK_REQUEST_SIZE * 2 + 3],
      [BULK_REQUEST_SIZE * 2, BULK_REQUEST_SIZE * 2 + 3],
      [BULK_REQUEST_SIZE * 2 + 3, BULK_REQUEST_SIZE * 2 + 3],
    ])
    expect(outcome.results.map((result) => result.id)).toEqual(
      itemsOf(BULK_REQUEST_SIZE * 2 + 3).map((item) => item.id),
    )
    expect(outcome).toMatchObject({ error: null, stopped: false })
  })

  it('stops before the next request and keeps the results so far', async () => {
    answerAccepted()

    const outcome = await bulkAcceptProposals(itemsOf(BULK_REQUEST_SIZE * 3), {
      shouldStop: () => true,
    })

    expect(apiRequest).toHaveBeenCalledOnce()
    expect(outcome.results).toHaveLength(BULK_REQUEST_SIZE)
    expect(outcome).toMatchObject({ error: null, stopped: true })
  })

  it('ends at a failed request and keeps the results of the ones before', async () => {
    answerAccepted()
    const failure = new Error('offline')

    vi.mocked(apiRequest).mockImplementationOnce(async (_url, _method, body) => ({
      results: (body as { ids: number[] }).ids.map((id): BulkProposalResult => ({
        id,
        vulnId: null,
        outcome: 'rejected',
      })),
    }))
    vi.mocked(apiRequest).mockRejectedValueOnce(failure)

    const ids = itemsOf(BULK_REQUEST_SIZE * 3).map((item) => item.id)
    const outcome = await bulkRejectProposals(ids, 'Not reachable')

    expect(apiRequest).toHaveBeenCalledTimes(2)
    expect(vi.mocked(apiRequest).mock.calls[0]).toEqual([
      '/api/proposals/bulk-reject',
      'POST',
      { ids: ids.slice(0, BULK_REQUEST_SIZE), reason: 'Not reachable' },
    ])
    expect(outcome.results).toHaveLength(BULK_REQUEST_SIZE)
    expect(outcome).toMatchObject({ error: failure, stopped: false })
  })
})

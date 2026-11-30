import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CheckHistoryResponse, CheckView } from '#core/check.ts'
import { MAX_RECENT_CHECKS } from '#core/checkLimits.ts'
import { buildCheck, buildChecksResponse } from '@/__tests__/checkBuilders'
import { fetchCheckHistory } from '@/api/checksApi'
import { useCheckHistoryStore } from '@/stores/checkHistoryStore'
import { useChecksStore } from '@/stores/checksStore'
import { useDataVersionStore } from '@/stores/dataVersionStore'

vi.mock('@/api/checksApi', () => ({
  fetchChecks: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  fetchCheckHistory: vi.fn<typeof fetchCheckHistory>(),
}))

/**
 * Builds an ended check, a higher id ended later.
 * @param {number} id - Check id
 * @param {Partial<CheckView>} overrides - Fields to set
 * @returns {CheckView} - Check
 */
const ended = (id: number, overrides: Partial<CheckView> = {}): CheckView =>
  buildCheck({
    id,
    state: 'done',
    position: null,
    finishedAt: new Date(Date.UTC(2026, 0, 1) + id * 1000).toISOString(),
    ...overrides,
  })

/**
 * Builds ended checks from a highest id down.
 * @param {number} from - Highest id
 * @param {number} count - Number of checks
 * @returns {CheckView[]} - Checks, newest first
 */
const range = (from: number, count: number): CheckView[] =>
  Array.from({ length: count }, (_, index) => ended(from - index))

/**
 * Returns the ids the store lists.
 * @returns {number[]} - Ids
 */
const listed = (): number[] => useCheckHistoryStore().items.map((check) => check.id)

/**
 * Lets the poll answer with the newest ended checks.
 * @param {CheckView[]} recent - Newest ended checks
 * @returns {Promise<void>} - Resolves once watchers ran
 */
const poll = async (recent: CheckView[]): Promise<void> => {
  useChecksStore().response = buildChecksResponse({ recent })
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.mocked(fetchCheckHistory).mockReset()
})

describe('checkHistoryStore', () => {
  it('loads every page in the background and shows each one as it arrives', async () => {
    const pages: ((page: CheckHistoryResponse) => void)[] = []

    vi.mocked(fetchCheckHistory).mockImplementation(
      () => new Promise((resolve) => pages.push(resolve)),
    )
    const store = useCheckHistoryStore()
    const done = store.ensureLoaded()

    expect(store.loaded).toBe(false)
    pages[0]?.({ checks: range(600, 250), next: 'a' })
    await flushPromises()
    expect([store.loaded, store.complete, listed().length]).toEqual([true, false, 250])

    pages[1]?.({ checks: range(350, 250), next: 'b' })
    await flushPromises()
    pages[2]?.({ checks: range(100, 100), next: null })
    await done

    expect(vi.mocked(fetchCheckHistory).mock.calls).toEqual([[null], ['a'], ['b']])
    expect([store.complete, listed().length]).toEqual([true, 600])

    await store.ensureLoaded()
    expect(fetchCheckHistory).toHaveBeenCalledTimes(3)
  })

  it('adds a check that ended from the poll without a refetch, at its place', async () => {
    vi.mocked(fetchCheckHistory).mockResolvedValue({ checks: range(100, 100), next: null })
    await useCheckHistoryStore().ensureLoaded()

    await poll([ended(102), ended(101), ...range(100, 48)])

    expect(listed().slice(0, 3)).toEqual([102, 101, 100])
    expect(listed()).toHaveLength(102)
    expect(fetchCheckHistory).toHaveBeenCalledTimes(1)
  })

  it('takes the proposal state of known checks over and keeps the list while nothing changed', async () => {
    vi.mocked(fetchCheckHistory).mockResolvedValue({ checks: range(60, 60), next: null })
    const store = useCheckHistoryStore()

    await store.ensureLoaded()
    const before = store.items

    await poll(range(60, 50))
    expect(store.items).toBe(before)

    await poll([ended(60, { proposalId: 1, proposalState: 'accepted' }), ...range(59, 49)])
    expect(store.items[0]?.proposalState).toBe('accepted')
    expect(store.items).toHaveLength(60)
  })

  it('refetches when the poll does not reach back to the loaded list', async () => {
    vi.mocked(fetchCheckHistory).mockResolvedValue({ checks: range(10, 10), next: null })
    await useCheckHistoryStore().ensureLoaded()

    vi.mocked(fetchCheckHistory).mockResolvedValue({ checks: range(100, 100), next: null })
    await poll(range(100, MAX_RECENT_CHECKS))

    expect(fetchCheckHistory).toHaveBeenCalledTimes(2)
    expect(listed()).toHaveLength(100)
  })

  it('refetches silently when the data version moves and drops deleted checks', async () => {
    vi.mocked(fetchCheckHistory).mockResolvedValue({ checks: range(100, 100), next: null })
    const store = useCheckHistoryStore()

    await store.ensureLoaded()

    let answer: ((page: CheckHistoryResponse) => void) | null = null

    vi.mocked(fetchCheckHistory).mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    )
    useDataVersionStore().bump()
    await flushPromises()
    expect([store.loaded, listed().length]).toEqual([true, 100])

    answer!({ checks: range(100, 80), next: null })
    await flushPromises()
    expect(listed()).toHaveLength(80)
  })

  it('keeps the loaded pages when a later one fails and loads the rest on retry', async () => {
    vi.mocked(fetchCheckHistory)
      .mockResolvedValueOnce({ checks: range(300, 250), next: 'a' })
      .mockRejectedValueOnce(new Error('offline'))
    const store = useCheckHistoryStore()

    await store.ensureLoaded()
    expect([store.loaded, store.complete, store.error, listed().length]).toEqual([
      true,
      false,
      'offline',
      250,
    ])

    vi.mocked(fetchCheckHistory)
      .mockResolvedValueOnce({ checks: range(300, 250), next: 'a' })
      .mockResolvedValueOnce({ checks: range(50, 50), next: null })
    await store.ensureLoaded()

    expect([store.complete, store.error, listed().length]).toEqual([true, null, 300])
  })

  it('lets the newest request win', async () => {
    const answers: ((page: CheckHistoryResponse) => void)[] = []

    vi.mocked(fetchCheckHistory).mockImplementation(
      () => new Promise((resolve) => answers.push(resolve)),
    )
    const store = useCheckHistoryStore()

    void store.refresh()
    void store.refresh()
    answers[1]?.({ checks: range(2, 2), next: null })
    await flushPromises()
    answers[0]?.({ checks: range(9, 9), next: 'a' })
    await flushPromises()

    expect(listed()).toEqual([2, 1])
    expect(fetchCheckHistory).toHaveBeenCalledTimes(2)
  })
})

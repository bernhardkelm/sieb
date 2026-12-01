import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { buildStatsResponse } from '@/__tests__/statsBuilders'
import { fetchHome } from '@/api/homeApi'
import { fetchStats } from '@/api/statsApi'
import { useDataVersionStore } from '@/stores/dataVersionStore'
import { useHomeStore } from '@/stores/homeStore'

vi.mock('@/api/homeApi', () => ({ fetchHome: vi.fn<() => unknown>() }))
vi.mock('@/api/statsApi', () => ({ fetchStats: vi.fn<() => unknown>() }))

beforeEach(() => {
  setActivePinia(createPinia())
  vi.mocked(fetchHome)
    .mockReset()
    .mockResolvedValue({ actions: [{ decisionId: 7, action: 'bump x' }] })
  vi.mocked(fetchStats)
    .mockReset()
    .mockResolvedValue(buildStatsResponse({ open: 3 }))
})

describe('homeStore', () => {
  it('loads the actions and always the stats of 30 days', async () => {
    const store = useHomeStore()

    await store.ensureLoaded()

    expect(fetchStats).toHaveBeenCalledWith('30d')
    expect(store.actionByDecision.get(7)).toBe('bump x')
    expect(store.stats?.current.open).toBe(3)
  })

  it('refetches when the data version moves and keeps the last answer on failure', async () => {
    const store = useHomeStore()

    await store.ensureLoaded()
    vi.mocked(fetchHome).mockRejectedValueOnce(new Error('offline'))
    useDataVersionStore().bump()
    await flushPromises()

    expect(fetchHome).toHaveBeenCalledTimes(2)
    expect(store.error).toBe('offline')
    expect(store.actionByDecision.get(7)).toBe('bump x')
  })
})

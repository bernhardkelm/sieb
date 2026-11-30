import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ChecksResponse } from '#core/check.ts'
import type { CheckPause } from '#core/usageLimit.ts'
import { buildCheck, buildChecksResponse } from '@/__tests__/checkBuilders'
import { buildUsageOverview } from '@/__tests__/usageBuilders'
import { fetchCheckUsage } from '@/api/checkUsageApi'
import { CHECK_USAGE_MAX_AGE_MS, useCheckUsageStore } from '@/stores/checkUsageStore'
import { useChecksStore } from '@/stores/checksStore'

vi.mock('@/api/checkUsageApi', () => ({ fetchCheckUsage: vi.fn<typeof fetchCheckUsage>() }))

const PAUSE: CheckPause = {
  since: '2026-06-01T12:00:00.000Z',
  until: '2026-06-01T15:00:00.000Z',
  estimated: false,
  limit: 'session',
}
const ENDED = buildCheck({ id: 7, state: 'done', finishedAt: '2026-06-01T12:00:00.000Z' })

/**
 * Stores a checks answer like the poll does.
 * @param {Partial<ChecksResponse>} answer - Fields to set
 * @returns {Promise<void>} - Resolves once the watchers ran
 */
const poll = async (answer: Partial<ChecksResponse> = {}): Promise<void> => {
  useChecksStore().response = buildChecksResponse(answer)
  await flushPromises()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-01T12:00:00.000Z') })
  setActivePinia(createPinia())
  vi.mocked(fetchCheckUsage).mockReset().mockResolvedValue(buildUsageOverview())
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useCheckUsageStore', () => {
  it('fetches when shown, with the time zone of the browser', async () => {
    const usage = useCheckUsageStore()

    await poll()
    expect(fetchCheckUsage).not.toHaveBeenCalled()
    usage.show()
    await flushPromises()
    expect(fetchCheckUsage).toHaveBeenCalledExactlyOnceWith(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    )
    expect(usage.overview).not.toBeNull()
  })

  it('stays still over polls without an event', async () => {
    useCheckUsageStore().show()
    await poll({ recent: [ENDED] })
    await poll({ recent: [ENDED], queued: [buildCheck({ id: 8 })] })
    await poll({ recent: [ENDED], running: [buildCheck({ id: 8, state: 'running' })] })
    expect(fetchCheckUsage).toHaveBeenCalledTimes(1)
  })

  it('refetches when a check ends, a limit is recorded and the pause ends', async () => {
    useCheckUsageStore().show()
    await poll()
    await poll({ recent: [ENDED] })
    expect(fetchCheckUsage).toHaveBeenCalledTimes(2)
    await poll({ recent: [ENDED], pause: PAUSE })
    expect(fetchCheckUsage).toHaveBeenCalledTimes(3)
    await poll({ recent: [ENDED], pause: { ...PAUSE, since: '2026-06-01T13:00:00.000Z' } })
    expect(fetchCheckUsage).toHaveBeenCalledTimes(4)
    await poll({ recent: [ENDED] })
    expect(fetchCheckUsage).toHaveBeenCalledTimes(5)
  })

  it('refetches when a limit returns another check without a pause of its own', async () => {
    const pauseOnly = { recent: [ENDED], pause: PAUSE }
    const [first, second] = [buildCheck({ id: 8, limitReturns: 1 }), buildCheck({ id: 9 })]

    useCheckUsageStore().show()
    await poll({ ...pauseOnly, running: [{ ...second, state: 'running' }], queued: [first] })
    expect(fetchCheckUsage).toHaveBeenCalledTimes(1)
    await poll({ ...pauseOnly, queued: [first, { ...second, limitReturns: 1 }] })
    expect(fetchCheckUsage).toHaveBeenCalledTimes(2)
    await poll({
      ...pauseOnly,
      running: [{ ...first, state: 'running' }],
      queued: [{ ...second, limitReturns: 1, workerReturns: 1 }],
    })
    expect(fetchCheckUsage).toHaveBeenCalledTimes(2)
  })

  it('refetches an old overview, since its windows roll on', async () => {
    useCheckUsageStore().show()
    await poll()
    vi.setSystemTime(Date.now() + CHECK_USAGE_MAX_AGE_MS - 1)
    await poll()
    expect(fetchCheckUsage).toHaveBeenCalledTimes(1)
    vi.setSystemTime(Date.now() + 1)
    await poll()
    expect(fetchCheckUsage).toHaveBeenCalledTimes(2)
  })

  it('does nothing once hidden or off', async () => {
    const release = useCheckUsageStore().show()

    await poll()
    await poll({ enabled: false, recent: [ENDED] })
    release()
    await poll()
    await poll({ recent: [ENDED] })
    expect(fetchCheckUsage).toHaveBeenCalledTimes(1)
  })

  it('keeps the last overview when a refetch fails', async () => {
    const usage = useCheckUsageStore()

    await usage.refresh()
    vi.mocked(fetchCheckUsage).mockRejectedValue(new Error('offline'))
    await usage.refresh()
    expect(usage.overview).not.toBeNull()
    expect(usage.error).toBe('offline')
  })
})

import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

import type { ChecksResponse } from '#core/check.ts'
import { MINUTE_MS } from '#core/timeUnits.ts'
import { buildCheck, buildChecksResponse } from '@/__tests__/checkBuilders'
import { buildTotals, buildUsageOverview } from '@/__tests__/usageBuilders'
import { useQueueEstimate } from '@/composables/useQueueEstimate'
import { useChecksStore } from '@/stores/checksStore'
import { useCheckUsageStore } from '@/stores/checkUsageStore'

const NOW = new Date('2026-06-01T12:00:00.000Z')

const TOTALS = buildTotals({ averageDurationMs: 10 * MINUTE_MS })
const OVERVIEW = buildUsageOverview({
  windows: { last5Hours: TOTALS, last7Days: TOTALS, last30Days: TOTALS },
})

/**
 * Renders the estimate of a checks answer with 10 minutes per check.
 * @param {Partial<ChecksResponse>} answer - Checks answer fields
 * @returns {string} - Total and basis
 */
const render = (answer: Partial<ChecksResponse>): string => {
  useChecksStore().response = buildChecksResponse(answer)
  useCheckUsageStore().overview = OVERVIEW

  const Host = defineComponent({
    setup: () => {
      const estimate = useQueueEstimate()

      return () => h('p', `${estimate.value?.total} / ${estimate.value?.basis}`)
    },
  })
  const wrapper = mount(Host)
  const text = wrapper.text()

  wrapper.unmount()
  return text
}

const RUNNING = [5, 8].map((minutes) =>
  buildCheck({
    id: minutes,
    state: 'running',
    position: null,
    startedAt: new Date(NOW.getTime() - minutes * MINUTE_MS).toISOString(),
  }),
)
const QUEUED = Array.from({ length: 8 }, (_, id) => buildCheck({ id: 20 + id }))

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useQueueEstimate', () => {
  it('schedules the open checks over the slots and names them', () => {
    expect(render({ concurrency: 2, running: RUNNING, queued: QUEUED })).toBe(
      'Estimated time left: about 45 min / ' +
        'Run time of 10 open checks at 10m 00s on average, 2 at once: about 45 min.',
    )
  })

  it('counts the running check with its rest and names no slots with one at a time', () => {
    expect(render({ running: RUNNING.slice(0, 1), queued: QUEUED.slice(0, 2) })).toBe(
      'Estimated time left: about 25 min / ' +
        'Run time of 3 open checks at 10m 00s on average: about 25 min.',
    )
  })
})

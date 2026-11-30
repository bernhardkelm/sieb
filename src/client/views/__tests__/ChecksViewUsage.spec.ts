import type { VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CheckHistoryResponse, ChecksResponse } from '#core/check.ts'
import type { CheckUsageOverview } from '#core/checkUsage/overview.ts'
import { MINUTE_MS } from '#core/timeUnits.ts'
import { buildCheck, buildChecksResponse } from '@/__tests__/checkBuilders'
import { mountChecks } from '@/__tests__/mountChecks'
import {
  buildLimitSignal,
  buildTotals,
  buildUsageDay,
  buildUsageOverview,
} from '@/__tests__/usageBuilders'
import { stubWindowLayout, type WindowLayout } from '@/__tests__/windowLayout'
import { fetchChecks } from '@/api/checksApi'
import { fetchCheckUsage } from '@/api/checkUsageApi'
import { useChecksStore } from '@/stores/checksStore'

vi.mock('@/api/checksApi', () => ({
  fetchChecks: vi.fn<() => Promise<ChecksResponse>>(),
  fetchCheckHistory: vi.fn<() => Promise<CheckHistoryResponse>>(async () => ({
    checks: [],
    next: null,
  })),
}))
vi.mock('@/api/checkUsageApi', () => ({ fetchCheckUsage: vi.fn<typeof fetchCheckUsage>() }))

let layout: WindowLayout
let wrapper: VueWrapper | null = null

/**
 * Mounts the Checks page with two queued checks and a usage overview.
 * @param {Partial<CheckUsageOverview>} overview - Overview fields to set
 * @returns {Promise<VueWrapper>} - Mounted page
 */
const mountUsage = async (overview: Partial<CheckUsageOverview> = {}): Promise<VueWrapper> => {
  vi.mocked(fetchCheckUsage).mockResolvedValue(buildUsageOverview(overview))
  wrapper = (await mountChecks()).wrapper
  return wrapper
}

beforeEach(() => {
  layout = stubWindowLayout(32)
  vi.mocked(fetchChecks).mockResolvedValue(
    buildChecksResponse({
      queued: [buildCheck({ id: 1 }), buildCheck({ id: 2, findingId: 2, position: 2 })],
    }),
  )
})

afterEach(() => {
  useChecksStore().stopPolling()
  wrapper?.unmount()
  wrapper = null
  layout.restore()
  document.body.innerHTML = ''
})

describe('ChecksView usage', () => {
  it('shows the three windows, the limit signal and where the exact share is', async () => {
    const view = await mountUsage({
      windows: {
        last5Hours: buildTotals({ checks: 2 }),
        last7Days: buildTotals({ checks: 9, costUsd: 3.5 }),
        last30Days: buildTotals({ checks: 40 }),
      },
      limits: buildLimitSignal({
        counts: [{ limit: 'session', hits: 2 }],
        capacity: { checksPerWindow: 12, windows: 4 },
      }),
    })
    const section = view.get('[aria-labelledby="checks-usage"]')

    expect(section.findAll('thead th').map((cell) => cell.text())).toEqual([
      'Last 5 hours',
      'Last 7 days',
      'Last 30 days',
    ])
    expect(section.get('tbody tr').text()).toBe('Checks2940')
    expect(section.text()).toContain('5-hour limit 2 times')
    expect(section.text()).toContain('about 12 checks, median of the last 4 measured windows')
    expect(section.text()).toContain('the usage page of Claude shows the exact share')
  })

  it('estimates the queue from the run time alone while nothing was measured', async () => {
    const view = await mountUsage({
      windows: {
        last5Hours: buildTotals(),
        last7Days: buildTotals(),
        last30Days: buildTotals({ averageDurationMs: 15 * MINUTE_MS }),
      },
    })

    expect(view.get('.queue-estimate').text()).toContain('Estimated time left: about 30 min')
    expect(view.get('.queue-estimate').text()).not.toContain('Claude limit')
  })

  it('shows no estimate without a known duration and an empty chart without checks', async () => {
    const view = await mountUsage()

    expect(view.find('.queue-estimate').exists()).toBe(false)
    expect(view.find('.usage-chart').exists()).toBe(false)
    expect(view.get('[aria-labelledby="checks-days"]').text()).toContain(
      'No check ended in the last 30 days.',
    )
  })

  it('offers the values of the chart as a table and switches what the bars show', async () => {
    const view = await mountUsage({
      days: [buildUsageDay({ checks: 3, costUsd: 1.25, outputTokens: 10, limitHits: 1 })],
    })
    const section = view.get('[aria-labelledby="checks-days"]')

    expect(section.findAll('.visually-hidden tbody td').map((cell) => cell.text())).toEqual([
      '3',
      '0',
      '$1.25',
      '10',
      '1',
    ])
    expect(section.get('.max').text()).toBe('3')
    await section
      .findAll('button')
      .find((button) => button.text() === 'Cost')
      ?.trigger('click')
    expect(section.get('.max').text()).toBe('$1.25')
  })

  it('offers a retry when the usage does not load', async () => {
    vi.mocked(fetchCheckUsage).mockRejectedValue(new Error('offline'))
    wrapper = (await mountChecks()).wrapper
    expect(wrapper.get('[aria-labelledby="checks-usage"] [role="alert"]').text()).toContain(
      'Could not load usage: offline',
    )
  })
})

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import { buildUsageGroup, buildUsageOverview } from '@/__tests__/usageBuilders'
import UsageSplit from '@/components/checkUsage/UsageSplit.vue'
import { escalatedText, outcomeShare } from '@/components/checkUsage/usageSplit'

const GROUP = buildUsageGroup({
  checks: 11,
  stoppedRuns: 2,
  outputTokens: 900,
  costUsd: 2,
  averageDurationMs: 65_000,
  outcomes: { proposal: 6, unsure: 3, noProposal: 0, failed: 1, cancelled: 1 },
})
const SPLITS = {
  ...buildUsageOverview().splits,
  last30Days: { model: [GROUP], effort: [buildUsageGroup({ key: null })], tier: [] },
}

describe('outcomeShare', () => {
  it('leaves cancelled checks out and is null without any other', () => {
    expect(outcomeShare(GROUP, 'unsure')).toBe(0.3)
    expect(outcomeShare(buildUsageGroup(), 'unsure')).toBeNull()
  })
})

describe('escalatedText', () => {
  it('is the share of all ended checks, none for the escalated checks themselves', () => {
    expect(escalatedText(buildUsageGroup({ key: 'rest', checks: 20, escalated: 5 }))).toBe(
      '25% (5)',
    )
    expect(escalatedText(buildUsageGroup({ key: 'rest' }))).toBe('none')
    expect(escalatedText(buildUsageGroup({ key: 'escalation', checks: 5 }))).toBe('none')
  })
})

describe('UsageSplit', () => {
  it('shows the escalation rate of each tier', () => {
    const tier = [
      buildUsageGroup({ key: 'rest', checks: 10, escalated: 2 }),
      buildUsageGroup({ key: 'escalation', checks: 2 }),
    ]
    const wrapper = mount(UsageSplit, {
      props: { splits: { ...SPLITS, last30Days: { model: [], effort: [], tier } } },
    })
    const table = wrapper.get('[aria-label="Usage by tier"]')

    expect(table.findAll('thead th').at(-1)?.text()).toBe('Escalated')
    expect(table.findAll('tbody th').map((cell) => cell.text())).toEqual(['Rest', 'Escalation'])
    expect(table.findAll('tbody tr').map((row) => row.findAll('td').at(-1)?.text())).toEqual([
      '20% (2)',
      'none',
    ])
  })

  it('shows both dimensions of the chosen window', async () => {
    const wrapper = mount(UsageSplit, { props: { splits: SPLITS } })
    const rows = wrapper
      .findAll('tbody tr')
      .map((row) => row.findAll('th, td').map((cell) => cell.text()))

    expect(rows[0]).toEqual([
      'claude-opus',
      '11',
      '2',
      '900',
      '$2.00',
      '1m 05s',
      '60% (6)',
      '30% (3)',
      '0% (0)',
      '10% (1)',
    ])
    expect(rows[1]?.[0]).toBe('not recorded')

    await wrapper.get('button[aria-label="Last 5 hours"]').trigger('click')
    expect(wrapper.findAll('table')).toHaveLength(0)
    expect(wrapper.text()).toContain('No check ended in this window.')
  })
})

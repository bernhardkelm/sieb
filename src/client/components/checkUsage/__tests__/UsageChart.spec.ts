import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import { buildUsageDay } from '@/__tests__/usageBuilders'
import UsageChart from '@/components/checkUsage/UsageChart.vue'
import { dayStep, hasUsage, usageBars, usageDayText } from '@/components/checkUsage/usageChart'

const DAYS = [
  buildUsageDay({ day: '2026-05-30', checks: 4, costUsd: 1, outputTokens: 100 }),
  buildUsageDay({ day: '2026-05-31', checks: 8, costUsd: null, outputTokens: 400 }),
  buildUsageDay({ day: '2026-06-01', checks: 1, stoppedRuns: 1, costUsd: 4, limitHits: 2 }),
]

describe('usageBars', () => {
  it('scales from zero to the largest day of the metric', () => {
    expect(usageBars(DAYS, 'checks').bars.map((bar) => bar.heightPercent)).toEqual([50, 100, 12.5])
    expect(usageBars(DAYS, 'cost')).toMatchObject({ max: 4, bars: [{ heightPercent: 25 }, {}, {}] })
    expect(usageBars([buildUsageDay()], 'tokens')).toMatchObject({
      max: 0,
      bars: [{ heightPercent: 0 }],
    })
  })
})

describe('hasUsage', () => {
  it('also counts a day with only a limit', () => {
    expect(hasUsage([buildUsageDay()])).toBe(false)
    expect(hasUsage([buildUsageDay({ limitHits: 1 })])).toBe(true)
  })

  it.each([
    ['usage', { withUsage: 1 }],
    ['run time', { runtimeMs: 1 }],
  ])('also counts a day with only %s, as of a cancelled check', (_, totals) => {
    expect(hasUsage([buildUsageDay(), buildUsageDay(totals)])).toBe(true)
  })
})

describe('dayStep', () => {
  it('stays within the days and leaves other keys alone', () => {
    expect(dayStep('ArrowLeft', 0, 30)).toBe(0)
    expect(dayStep('ArrowRight', 29, 30)).toBe(29)
    expect(dayStep('PageDown', 29, 30)).toBe(22)
    expect(dayStep('Home', 12, 30)).toBe(0)
    expect(dayStep('End', 12, 30)).toBe(29)
    expect(dayStep('j', 12, 30)).toBeNull()
  })
})

describe('UsageChart', () => {
  it('shows today first and reaches every day with the keyboard', async () => {
    const wrapper = mount(UsageChart, { props: { days: DAYS, metric: 'checks' } })
    const plot = wrapper.get('[role="slider"]')

    expect(plot.attributes('tabindex')).toBe('0')
    expect(plot.attributes('aria-valuenow')).toBe('3')
    expect(plot.attributes('aria-valuetext')).toContain(
      '1 check, 1 run stopped by a limit, $4.00, 0 tokens, limit reached 2 times',
    )

    await plot.trigger('keydown', { key: 'ArrowLeft' })
    expect(plot.attributes('aria-valuenow')).toBe('2')
    expect(wrapper.get('.readout').text()).toContain('8 checks, 400 tokens')

    await plot.trigger('keydown', { key: 'Home' })
    expect(plot.attributes('aria-valuetext')).toContain('4 checks, $1.00, 100 tokens')
  })

  it('handles its keys itself and leaves chords and other keys to the page', () => {
    const wrapper = mount(UsageChart, { props: { days: DAYS, metric: 'checks' } })
    const prevented = (init: KeyboardEventInit): boolean => {
      const event = new KeyboardEvent('keydown', { cancelable: true, ...init })

      wrapper.get('[role="slider"]').element.dispatchEvent(event)
      return event.defaultPrevented
    }

    expect(prevented({ key: 'ArrowRight' })).toBe(true)
    expect(prevented({ key: 'ArrowRight', metaKey: true })).toBe(false)
    expect(prevented({ key: 'j' })).toBe(false)
  })

  it('follows the pointer and marks the days with a limit', async () => {
    const wrapper = mount(UsageChart, { props: { days: DAYS, metric: 'cost' } })

    await wrapper.get('[data-day="2026-05-30"]').trigger('pointerenter')
    expect(wrapper.get('.readout').text()).toContain('$1.00')
    await wrapper.get('[role="slider"]').trigger('pointerleave')
    expect(wrapper.get('.readout').text()).toContain('$4.00')
    expect(wrapper.get('.max').text()).toBe('$4.00')
    expect(wrapper.findAll('.column').map((column) => column.find('.mark.hit').exists())).toEqual([
      false,
      false,
      true,
    ])
    expect(usageDayText(DAYS[1]!)).toBe('8 checks, 400 tokens')
  })
})

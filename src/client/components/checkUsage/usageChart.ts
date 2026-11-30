import type { UsageDay } from '#core/checkUsage/overview.ts'
import { costText } from '@/format/checkResultText'
import { allTokens } from '@/format/checkUsageText'
import { countOf, formatCount } from '@/format/count'

/** What the bars of the chart show */
export const USAGE_METRICS = ['checks', 'cost', 'tokens'] as const

export type UsageMetric = (typeof USAGE_METRICS)[number]

interface MetricSpec {
  label: string
  value: (day: UsageDay) => number
  text: (value: number) => string
}

export const METRIC_SPECS: Record<UsageMetric, MetricSpec> = {
  checks: { label: 'Checks', value: (day) => day.checks, text: formatCount },
  cost: {
    label: 'Cost',
    value: (day) => day.costUsd ?? 0,
    text: (value) => costText(value) ?? '$0',
  },
  tokens: { label: 'Tokens', value: allTokens, text: formatCount },
}

export interface UsageBar {
  day: UsageDay
  heightPercent: number // of the largest day
}

export interface UsageBars {
  bars: UsageBar[]
  max: number // value of the full height
}

/**
 * Scales the days to bars from a zero baseline.
 * @param {readonly UsageDay[]} days - Days, oldest first
 * @param {UsageMetric} metric - Metric
 * @returns {UsageBars} - Bars and the largest value
 */
export const usageBars = (days: readonly UsageDay[], metric: UsageMetric): UsageBars => {
  const { value } = METRIC_SPECS[metric]
  const max = Math.max(0, ...days.map(value))

  return {
    bars: days.map((day) => ({ day, heightPercent: max === 0 ? 0 : (value(day) / max) * 100 })),
    max,
  }
}

/**
 * Returns whether any day has something to draw.
 * @param {readonly UsageDay[]} days - Days
 * @returns {boolean} - False when nothing ran and no limit was reached
 */
export const hasUsage = (days: readonly UsageDay[]): boolean =>
  days.some((day) =>
    [day.checks, day.stoppedRuns, day.withUsage, day.runtimeMs, day.limitHits].some(
      (value) => value > 0,
    ),
  )

/**
 * Describes the values of a day.
 * @param {UsageDay} day - Day
 * @returns {string} - Text such as "5 checks, $2.10, 1.2M tokens, limit reached once"
 */
export const usageDayText = (day: UsageDay): string =>
  [
    countOf(day.checks, 'check'),
    ...(day.stoppedRuns > 0 ? [`${countOf(day.stoppedRuns, 'run')} stopped by a limit`] : []),
    ...(day.costUsd === null ? [] : [METRIC_SPECS.cost.text(day.costUsd)]),
    countOf(allTokens(day), 'token'),
    ...(day.limitHits > 0
      ? [`limit reached ${day.limitHits === 1 ? 'once' : `${formatCount(day.limitHits)} times`}`]
      : []),
  ].join(', ')

const STEPS: Record<string, (index: number, last: number) => number> = {
  ArrowLeft: (index) => index - 1,
  ArrowDown: (index) => index - 1,
  ArrowRight: (index) => index + 1,
  ArrowUp: (index) => index + 1,
  PageDown: (index) => index - 7,
  PageUp: (index) => index + 7,
  Home: () => 0,
  End: (_, last) => last,
}

/**
 * Returns the day a key moves to.
 * @param {string} key - Pressed key
 * @param {number} index - Current day
 * @param {number} count - Days
 * @returns {number | null} - Day within the range, null for a key that does not move
 */
export const dayStep = (key: string, index: number, count: number): number | null => {
  const step = STEPS[key]

  return step === undefined ? null : Math.min(Math.max(step(index, count - 1), 0), count - 1)
}

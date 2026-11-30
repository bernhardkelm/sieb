import { describe, expect, it } from 'vitest'

import { buildTotals } from '@/__tests__/usageBuilders'
import { USAGE_FIELDS, usageGroupLabel } from '@/format/checkUsageText'

describe('USAGE_FIELDS', () => {
  it('formats counts compactly, a small cost with four decimals and missing values plainly', () => {
    const totals = buildTotals({
      checks: 3,
      stoppedRuns: 1,
      inputTokens: 1_234,
      outputTokens: 56_789,
      costUsd: 0.004,
      runtimeMs: 130_000,
      averageDurationMs: 42_000,
    })
    const rows = USAGE_FIELDS.map(({ label, value }) => [
      label,
      value(buildTotals()),
      value(totals),
    ])

    expect(rows).toEqual([
      ['Checks', '0', '3'],
      ['Stopped by a limit', '0', '1'],
      ['Input tokens', '0', '1,234'],
      ['Output tokens', '0', '56.8K'],
      ['Cache tokens', '0', '0'],
      ['Cost estimate', 'none', '$0.0040'],
      ['Run time', '0s', '2m 10s'],
      ['Average duration', 'none', '42s'],
    ])
  })
})

describe('usageGroupLabel', () => {
  it('names a missing value and the default of Claude Code', () => {
    expect([null, 'default', 'xhigh'].map((key) => usageGroupLabel('effort', key))).toEqual([
      'not recorded',
      'Claude Code default',
      'xhigh',
    ])
  })
})

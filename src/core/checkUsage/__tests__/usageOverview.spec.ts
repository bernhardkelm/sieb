import { describe, expect, it } from 'vitest'

import { lastLocalDays } from '#core/checkUsage/localDays.ts'
import { USAGE_DAYS, type CheckUsageOverview } from '#core/checkUsage/overview.ts'
import { usageOverviewOf } from '#core/checkUsage/usageOverviewOf.ts'
import { outcomeOfRun, type UsageRun } from '#core/checkUsage/usageRun.ts'
import { splitUsage } from '#core/checkUsage/usageSplits.ts'
import { usageTotalsOf } from '#core/checkUsage/usageTotals.ts'
import { DAY_MS, HOUR_MS } from '#core/timeUnits.ts'
import { buildHit, buildRun, buildStoppedRun } from '#core/checkUsage/__tests__/usageRunBuilders.ts'

const NOW = new Date('2026-06-01T12:00:00.000Z')

/**
 * Returns an epoch time before now.
 * @param {number} ms - Milliseconds before now
 * @returns {number} - Epoch milliseconds
 */
const ago = (ms: number): number => NOW.getTime() - ms

/**
 * Builds the overview of runs in Berlin.
 * @param {UsageRun[]} runs - Runs
 * @param {string[]} hits - Hit times
 * @returns {CheckUsageOverview} - Overview
 */
const overview = (runs: UsageRun[], hits: string[] = []): CheckUsageOverview =>
  usageOverviewOf({
    now: NOW,
    timeZone: 'Europe/Berlin',
    days: lastLocalDays(NOW, 'Europe/Berlin', USAGE_DAYS),
    since: new Date(ago(30 * DAY_MS)),
    runs,
    hits: hits.map((hitAt) => buildHit({ hitAt })),
  })

describe('usage windows', () => {
  it('include a run at their start and none before it', () => {
    const { windows } = overview([
      buildRun({ endedAt: ago(30 * DAY_MS + 1) }),
      buildRun({ endedAt: ago(30 * DAY_MS) }),
      buildRun({ endedAt: ago(7 * DAY_MS + 1) }),
      buildRun({ endedAt: ago(7 * DAY_MS) }),
      buildRun({ endedAt: ago(5 * HOUR_MS + 1) }),
      buildRun({ endedAt: ago(5 * HOUR_MS) }),
    ])

    expect(windows.last5Hours.checks).toBe(1)
    expect(windows.last7Days.checks).toBe(3)
    expect(windows.last30Days.checks).toBe(5)
  })
})

describe('usage days', () => {
  it('are calendar days of the time zone with their hits, all of them present', () => {
    const { days } = overview(
      [
        buildRun({ endedAt: Date.parse('2026-05-31T21:59:59.999Z') }),
        buildRun({ endedAt: Date.parse('2026-05-31T22:00:00.000Z') }),
        buildStoppedRun({ endedAt: Date.parse('2026-06-01T01:00:00.000Z') }),
        buildRun({ endedAt: Date.parse('2026-05-01T00:00:00.000Z') }),
      ],
      ['2026-06-01T01:00:00.000Z', '2026-05-31T10:00:00.000Z'],
    )

    expect(days).toHaveLength(30)
    expect(days[0]).toMatchObject({ day: '2026-05-03', checks: 0, costUsd: null })
    expect(days.slice(-2)).toMatchObject([
      { day: '2026-05-31', checks: 1, stoppedRuns: 0, costUsd: 0.5, limitHits: 1 },
      { day: '2026-06-01', checks: 1, stoppedRuns: 1, costUsd: 1, limitHits: 1 },
    ])
  })
})

describe('usageTotalsOf', () => {
  it('adds the usage and run time of stopped runs and cancelled checks, not to the checks and the average', () => {
    expect(
      usageTotalsOf([
        buildStoppedRun({ durationMs: 10_000 }),
        buildRun({ durationMs: 60_000 }),
        buildRun({ kind: 'failed', outcome: 'failed', durationMs: 30_000, usage: null }),
        buildRun({ kind: 'cancelled', outcome: null, durationMs: 5_000 }),
      ]),
    ).toEqual({
      checks: 2,
      stoppedRuns: 1,
      withUsage: 3,
      inputTokens: 30,
      outputTokens: 60,
      cacheTokens: 90,
      costUsd: 1.5,
      runtimeMs: 105_000,
      averageDurationMs: 45_000,
    })
  })

  it('keeps an unreported cost apart from a cost of zero', () => {
    const free = { inputTokens: 1, outputTokens: 1, cacheTokens: 1, costUsd: 0 }

    expect(usageTotalsOf([buildRun({ usage: { ...free, costUsd: null } })]).costUsd).toBeNull()
    expect(usageTotalsOf([buildRun({ usage: free })]).costUsd).toBe(0)
  })

  it('leaves a check that failed at its claim out of the average', () => {
    expect(
      usageTotalsOf([buildRun({ kind: 'failed', started: false, durationMs: null })]),
    ).toMatchObject({ checks: 1, runtimeMs: 0, averageDurationMs: null })
  })
})

describe('splitUsage', () => {
  it('groups by the value, most checks first and not recorded last', () => {
    const groups = splitUsage(
      [
        buildRun({ effort: null }),
        buildRun({ effort: null }),
        buildRun({ effort: 'low', outcome: 'unsure' }),
        buildRun({ effort: 'high' }),
        buildRun({ effort: 'high', kind: 'failed', outcome: 'failed' }),
        buildStoppedRun({ effort: 'low' }),
      ],
      'effort',
    )

    expect(groups.map(({ key, checks, stoppedRuns }) => [key, checks, stoppedRuns])).toEqual([
      ['high', 2, 0],
      ['low', 1, 1],
      [null, 2, 0],
    ])
    expect(groups[0]?.outcomes).toEqual({
      proposal: 1,
      unsure: 0,
      noProposal: 0,
      failed: 1,
    })
    expect(groups[1]).toMatchObject({ costUsd: 1, outcomes: { unsure: 1 } })
  })

  it('leaves out a group of checks cancelled before they used anything', () => {
    const cancelled = { kind: 'cancelled', outcome: null, usage: null } as const

    expect(
      splitUsage(
        [
          buildRun({ ...cancelled, effort: null, started: false, durationMs: null }),
          buildRun({ ...cancelled, effort: 'low', durationMs: 5_000 }),
        ],
        'effort',
      ).map(({ key, checks, runtimeMs }) => [key, checks, runtimeMs]),
    ).toEqual([['low', 0, 5_000]])
  })

  it('keeps the tiers in their order and counts the escalated checks', () => {
    const groups = splitUsage(
      [
        buildRun({ tier: 'rest', escalated: true }),
        buildRun({ tier: 'rest' }),
        buildRun({ tier: 'escalation' }),
        buildRun({ tier: null }),
        buildRun({ tier: 'kev' }),
      ],
      'tier',
    )

    expect(groups.map(({ key, checks, escalated }) => [key, checks, escalated])).toEqual([
      ['kev', 1, 0],
      ['rest', 2, 1],
      ['escalation', 1, 0],
      [null, 1, 0],
    ])
  })

  it('adds up to the totals of the window', () => {
    const runs = [buildRun(), buildRun({ model: null }), buildStoppedRun({ model: 'claude-x' })]
    const groups = splitUsage(runs, 'model')

    expect(groups.reduce((sum, group) => sum + group.outputTokens, 0)).toBe(
      usageTotalsOf(runs).outputTokens,
    )
  })
})

describe('outcomeOfRun', () => {
  it('counts an inconclusive or low-confidence proposal as unsure', () => {
    expect(outcomeOfRun('done', 'not_affected', 'medium')).toBe('proposal')
    expect(outcomeOfRun('done', 'not_affected', 'low')).toBe('unsure')
    expect(outcomeOfRun('done', 'inconclusive', 'high')).toBe('unsure')
    expect(outcomeOfRun('done', null, null)).toBe('noProposal')
    expect(outcomeOfRun('failed', 'accepted', 'high')).toBe('failed')
    expect(outcomeOfRun('cancelled', null, null)).toBeNull()
  })
})

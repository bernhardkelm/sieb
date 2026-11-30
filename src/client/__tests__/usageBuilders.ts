import type { LimitSignal } from '#core/checkUsage/limitSignal.ts'
import type {
  CheckUsageOverview,
  UsageDay,
  UsageGroup,
  UsageTotals,
} from '#core/checkUsage/overview.ts'

/**
 * Builds empty usage totals.
 * @param {Partial<UsageTotals>} overrides - Fields to set
 * @returns {UsageTotals} - Totals
 */
export const buildTotals = (overrides: Partial<UsageTotals> = {}): UsageTotals => ({
  checks: 0,
  stoppedRuns: 0,
  withUsage: 0,
  inputTokens: 0,
  outputTokens: 0,
  cacheTokens: 0,
  costUsd: null,
  runtimeMs: 0,
  averageDurationMs: null,
  ...overrides,
})

/**
 * Builds a day without usage.
 * @param {Partial<UsageDay>} overrides - Fields to set
 * @returns {UsageDay} - Day
 */
export const buildUsageDay = (overrides: Partial<UsageDay> = {}): UsageDay => ({
  ...buildTotals(),
  day: '2026-06-01',
  limitHits: 0,
  ...overrides,
})

/**
 * Builds a group of the split without usage.
 * @param {Partial<UsageGroup>} overrides - Fields to set
 * @returns {UsageGroup} - Group
 */
export const buildUsageGroup = (overrides: Partial<UsageGroup> = {}): UsageGroup => ({
  ...buildTotals(),
  key: 'claude-opus',
  escalated: 0,
  outcomes: { proposal: 0, unsure: 0, noProposal: 0, failed: 0, cancelled: 0 },
  ...overrides,
})

/**
 * Builds a limit signal without any hit.
 * @param {Partial<LimitSignal>} overrides - Fields to set
 * @returns {LimitSignal} - Signal
 */
export const buildLimitSignal = (overrides: Partial<LimitSignal> = {}): LimitSignal => ({
  last: null,
  counts: [],
  capacity: null,
  reset: null,
  ...overrides,
})

/**
 * Builds a usage overview without usage over three days.
 * @param {Partial<CheckUsageOverview>} overrides - Fields to set
 * @returns {CheckUsageOverview} - Overview
 */
export const buildUsageOverview = (
  overrides: Partial<CheckUsageOverview> = {},
): CheckUsageOverview => ({
  at: '2026-06-01T12:00:00.000Z',
  timeZone: 'UTC',
  windows: { last5Hours: buildTotals(), last7Days: buildTotals(), last30Days: buildTotals() },
  days: ['2026-05-30', '2026-05-31', '2026-06-01'].map((day) => buildUsageDay({ day })),
  splits: {
    last5Hours: { model: [], effort: [], tier: [] },
    last7Days: { model: [], effort: [], tier: [] },
    last30Days: { model: [], effort: [], tier: [] },
  },
  limits: buildLimitSignal(),
  ...overrides,
})

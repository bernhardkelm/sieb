import type { CheckTier } from '#core/checkTier.ts'
import type { LimitSignal } from '#core/checkUsage/limitSignal.ts'
import { DAY_MS, HOUR_MS } from '#core/timeUnits.ts'

/** Rolling windows of the usage overview, the first two match the limits of a Claude plan */
export const USAGE_WINDOWS = ['last5Hours', 'last7Days', 'last30Days'] as const

export type UsageWindow = (typeof USAGE_WINDOWS)[number]

export const USAGE_WINDOW_MS: Readonly<Record<UsageWindow, number>> = {
  last5Hours: 5 * HOUR_MS,
  last7Days: 7 * DAY_MS,
  last30Days: 30 * DAY_MS,
}

/** Calendar days of the per-day values, today included */
export const USAGE_DAYS = 30

/** What the usage of a window can be split by */
export const USAGE_DIMENSIONS = ['model', 'effort', 'tier'] as const

export type UsageDimension = (typeof USAGE_DIMENSIONS)[number]

/** Effort key of a check whose worker reported that it set none */
export const CLAUDE_DEFAULT_EFFORT = 'default'

/** Tier key of the escalated checks, the tiers hold the checks that ran on their own pair */
export const ESCALATION_KEY = 'escalation'

export type UsageTier = CheckTier | typeof ESCALATION_KEY

/** How a done or failed check counts: a proposal is unsure when inconclusive or of low confidence */
export const USAGE_OUTCOMES = ['proposal', 'unsure', 'noProposal', 'failed'] as const

export type UsageOutcome = (typeof USAGE_OUTCOMES)[number]

/** Summed usage of ended checks and of the runs a Claude limit stopped */
export interface UsageTotals {
  checks: number // done or failed, a cancelled one counts only with its usage and run time
  stoppedRuns: number // runs a limit stopped whose check went back into the queue
  withUsage: number // checks, cancelled ones included, and stopped runs whose worker reported usage
  inputTokens: number
  outputTokens: number
  cacheTokens: number // cache reads plus cache writes
  costUsd: number | null // sum of the API-equivalent estimates, null when nothing reported one
  runtimeMs: number // run time of the checks, cancelled ones included, and of the stopped runs
  averageDurationMs: number | null // over the done and failed checks that ran
}

/** Usage of one calendar day */
export interface UsageDay extends UsageTotals {
  day: string // YYYY-MM-DD in the time zone of the overview
  limitHits: number // recorded Claude limits of every kind
}

/** Usage of the checks with one value of a dimension */
export interface UsageGroup extends UsageTotals {
  key: string | null // model id, effort or tier, null when not recorded
  escalated: number // checks an escalated check followed
  outcomes: Record<UsageOutcome, number> // of the done and failed checks, they add up to checks
}

/** GET /api/checks/usage */
export interface CheckUsageOverview {
  at: string // when the windows end
  timeZone: string // of the calendar days
  windows: Record<UsageWindow, UsageTotals>
  days: UsageDay[] // USAGE_DAYS days, oldest first, today last
  splits: Record<UsageWindow, Record<UsageDimension, UsageGroup[]>> // most checks first, tiers in their order
  limits: LimitSignal
}

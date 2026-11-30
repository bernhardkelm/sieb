import { CHECK_TIERS } from '#core/checkTier.ts'
import {
  ESCALATION_KEY,
  USAGE_DIMENSIONS,
  USAGE_OUTCOMES,
  type UsageDimension,
  type UsageGroup,
  type UsageOutcome,
} from '#core/checkUsage/overview.ts'
import type { UsageRun } from '#core/checkUsage/usageRun.ts'
import { usageTotalsOf } from '#core/checkUsage/usageTotals.ts'
import { groupBy } from '#core/groupBy.ts'

const KEY_OF: Readonly<Record<UsageDimension, (run: UsageRun) => string | null>> = {
  model: (run) => run.model,
  effort: (run) => run.effort,
  tier: (run) => run.tier,
}

/** Keys shown in a fixed order, before every other one */
const KEY_ORDER: Readonly<Record<UsageDimension, readonly string[]>> = {
  model: [],
  effort: [],
  tier: [...CHECK_TIERS, ESCALATION_KEY],
}

/**
 * Returns the place of a key in the fixed order.
 * @param {UsageDimension} dimension - Dimension
 * @param {string | null} key - Key, null when not recorded
 * @returns {number} - Place, the same one past the end for a key without one
 */
const placeOf = (dimension: UsageDimension, key: string | null): number => {
  const order = KEY_ORDER[dimension]
  const place = key === null ? -1 : order.indexOf(key)

  return place === -1 ? order.length : place
}

/**
 * Counts the outcomes of runs, stopped runs and cancelled checks have none.
 * @param {readonly UsageRun[]} runs - Runs
 * @returns {Record<UsageOutcome, number>} - Done and failed checks per outcome
 */
const outcomesOf = (runs: readonly UsageRun[]): Record<UsageOutcome, number> => {
  const counts = Object.fromEntries(USAGE_OUTCOMES.map((outcome) => [outcome, 0])) as Record<
    UsageOutcome,
    number
  >

  for (const { outcome } of runs) {
    if (outcome !== null) {
      counts[outcome] += 1
    }
  }

  return counts
}

/**
 * Returns whether a group has anything to show, unlike one of checks cancelled before they used
 * anything.
 * @param {UsageGroup} group - Group
 * @returns {boolean} - True with a check, a stopped run, usage or run time
 */
const hasContent = ({ checks, stoppedRuns, withUsage, runtimeMs }: UsageGroup): boolean =>
  checks + stoppedRuns + withUsage + runtimeMs > 0

/**
 * Splits runs by one dimension.
 * @param {readonly UsageRun[]} runs - Runs
 * @param {UsageDimension} dimension - Dimension
 * @returns {UsageGroup[]} - Tiers in their order, else most checks first, runs without a recorded value last
 */
export const splitUsage = (runs: readonly UsageRun[], dimension: UsageDimension): UsageGroup[] =>
  [...groupBy(runs, KEY_OF[dimension])]
    .map(([key, group]) => ({
      key,
      ...usageTotalsOf(group),
      outcomes: outcomesOf(group),
      escalated: group.filter((run) => run.escalated).length,
    }))
    .filter(hasContent)
    .sort(
      (a, b) =>
        Number(a.key === null) - Number(b.key === null) ||
        placeOf(dimension, a.key) - placeOf(dimension, b.key) ||
        b.checks - a.checks ||
        String(a.key).localeCompare(String(b.key), 'en'),
    )

/**
 * Splits runs by every dimension.
 * @param {readonly UsageRun[]} runs - Runs
 * @returns {Record<UsageDimension, UsageGroup[]>} - Groups per dimension
 */
export const usageSplitsOf = (runs: readonly UsageRun[]): Record<UsageDimension, UsageGroup[]> =>
  Object.fromEntries(
    USAGE_DIMENSIONS.map((dimension) => [dimension, splitUsage(runs, dimension)]),
  ) as Record<UsageDimension, UsageGroup[]>

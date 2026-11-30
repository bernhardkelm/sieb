import type { DatabaseSync } from 'node:sqlite'

import type { CheckTier } from '#core/checkTier.ts'
import { CLAUDE_DEFAULT_EFFORT, ESCALATION_KEY, type UsageTier } from '#core/checkUsage/overview.ts'
import { outcomeOfRun, type RunUsage, type UsageRun } from '#core/checkUsage/usageRun.ts'
import { boundUsage, type CheckUsage } from '#core/checkUsage.ts'
import { MAX_READ_LIMIT_HITS } from '#core/usageLimit.ts'
import type { ProposalConfidence, ProposalVerdict } from '#core/proposal.ts'
import { CHECK_DURATION_MS_SQL, REPORTED_DURATION_MS_SQL } from '#server/db/checkDurationSql.ts'
import type { StoredRunSettings } from '#server/db/checkRunSettings.ts'

interface UsageRunRow {
  ended_at: string
  kind: string
  started: number
  run_ms: number | null
  usage: string | null
  run_settings: string | null
  tier: string | null
  escalated_from: number | null
  escalated: number
  verdict: string | null
  confidence: string | null
}

// a hit that left its check ended is not a run of its own, its usage is the one of the check
const SELECT_RUNS = `SELECT c.finished_at AS ended_at, c.state AS kind,
    c.started_at IS NOT NULL AS started, ${CHECK_DURATION_MS_SQL} AS run_ms, c.usage,
    c.run_settings, c.tier, c.escalated_from,
    EXISTS (SELECT 1 FROM checks e WHERE e.escalated_from = c.id) AS escalated,
    p.verdict, p.confidence
  FROM checks c LEFT JOIN decision_proposals p ON p.id = c.proposal_id
  WHERE c.finished_at IS NOT NULL AND c.finished_at >= :since
  UNION ALL
  SELECT hit_at, 'stopped', 1, ${REPORTED_DURATION_MS_SQL}, usage, run_settings, tier, escalated_from, 0, NULL, NULL
  FROM (SELECT * FROM check_limit_hits WHERE hit_at >= :since AND requeued = 1
    ORDER BY hit_at DESC, id DESC LIMIT ${MAX_READ_LIMIT_HITS})
  ORDER BY ended_at`

/**
 * Returns the effort key of the settings of a run.
 * @param {string | null} json - Stored settings
 * @returns {string | null} - Effort, CLAUDE_DEFAULT_EFFORT when the worker reported none, null when not recorded
 */
const effortOf = (json: string | null): string | null => {
  if (json === null) {
    return null
  }

  const { confirmed, effort } = JSON.parse(json) as StoredRunSettings

  return effort.value ?? (confirmed ? CLAUDE_DEFAULT_EFFORT : null)
}

/**
 * Returns the tier key of a run, escalated checks apart from the ones on the pair of their tier.
 * @param {Pick<UsageRunRow, 'tier' | 'escalated_from'>} row - Row
 * @returns {UsageTier | null} - Key, null when not recorded
 */
const tierKeyOf = (row: Pick<UsageRunRow, 'tier' | 'escalated_from'>): UsageTier | null =>
  row.escalated_from === null ? (row.tier as CheckTier | null) : ESCALATION_KEY

/**
 * Picks the summed values of a usage report.
 * @param {CheckUsage} usage - Report
 * @returns {RunUsage} - Tokens and cost
 */
const runUsageOf = (usage: CheckUsage): RunUsage => ({
  inputTokens: usage.inputTokens,
  outputTokens: usage.outputTokens,
  cacheTokens: usage.cacheReadTokens + usage.cacheCreationTokens,
  costUsd: usage.costUsd,
})

/**
 * Maps a row to a run.
 * @param {UsageRunRow} row - Row
 * @returns {UsageRun} - Run
 */
const toUsageRun = (row: UsageRunRow): UsageRun => {
  const kind = row.kind as UsageRun['kind']
  const usage = row.usage === null ? null : boundUsage(JSON.parse(row.usage) as CheckUsage)

  return {
    endedAt: Date.parse(row.ended_at),
    kind,
    started: row.started === 1,
    durationMs: row.run_ms,
    usage: usage === null ? null : runUsageOf(usage),
    outcome:
      kind === 'stopped'
        ? null
        : outcomeOfRun(
            kind,
            row.verdict as ProposalVerdict | null,
            row.confidence as ProposalConfidence | null,
          ),
    model: usage?.models?.[0] ?? null,
    effort: effortOf(row.run_settings),
    tier: tierKeyOf(row),
    escalated: row.escalated === 1,
  }
}

/**
 * Reads the checks of all users that ended since a time and the runs a limit stopped since then.
 * @param {DatabaseSync} db - Open database
 * @param {Date} since - Earliest end
 * @returns {UsageRun[]} - Runs, oldest first
 */
export const readUsageRuns = (db: DatabaseSync, since: Date): UsageRun[] =>
  (db.prepare(SELECT_RUNS).all({ since: since.toISOString() }) as unknown as UsageRunRow[]).map(
    toUsageRun,
  )

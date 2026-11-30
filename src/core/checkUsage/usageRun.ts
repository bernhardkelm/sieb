import { isUnsureProposal } from '#core/checkEscalation.ts'
import type { UsageOutcome, UsageTier } from '#core/checkUsage/overview.ts'
import type { ProposalConfidence, ProposalVerdict } from '#core/proposal.ts'

/** An ended check, or a run a Claude limit stopped, with what it used */
export interface UsageRun {
  endedAt: number // epoch ms
  kind: 'done' | 'failed' | 'cancelled' | 'stopped'
  started: boolean
  durationMs: number | null
  usage: RunUsage | null // null when the worker reported none
  outcome: UsageOutcome | null // null for a stopped run and a cancelled check
  model: string | null // model with the most output tokens, null when not recorded
  effort: string | null // null when not recorded
  tier: UsageTier | null // null when not recorded
  escalated: boolean // an escalated check followed
}

export interface RunUsage {
  inputTokens: number
  outputTokens: number
  cacheTokens: number
  costUsd: number | null
}

/**
 * Returns how an ended check counts.
 * @param {'done' | 'failed' | 'cancelled'} state - State
 * @param {ProposalVerdict | null} verdict - Verdict of its proposal, null without one
 * @param {ProposalConfidence | null} confidence - Confidence of its proposal, null without one
 * @returns {UsageOutcome | null} - Outcome, null for a cancelled check
 */
export const outcomeOfRun = (
  state: 'done' | 'failed' | 'cancelled',
  verdict: ProposalVerdict | null,
  confidence: ProposalConfidence | null,
): UsageOutcome | null => {
  if (state === 'cancelled') {
    return null
  }

  if (state === 'failed') {
    return 'failed'
  }

  if (verdict === null) {
    return 'noProposal'
  }

  return isUnsureProposal(verdict, confidence) ? 'unsure' : 'proposal'
}

/**
 * Returns whether a run is a check that got through, done or failed after it started, unlike one
 * that was cancelled, failed at its claim or was stopped by a limit.
 * @param {UsageRun} run - Run
 * @returns {boolean} - True for a check that counts for throughput and durations
 */
export const gotThrough = (run: UsageRun): boolean =>
  run.started && (run.kind === 'done' || run.kind === 'failed')

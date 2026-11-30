import { MAX_RUN_COST_USD, MAX_RUN_TOKENS, MAX_RUN_TURNS } from '#core/checkLimits.ts'

/** Claude usage of one check, from `claude -p --output-format json` */
export interface CheckUsage {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheCreationTokens: number
  costUsd: number | null // API-equivalent estimate, billed with an API key, plan limits with a subscription
  turns: number
  models?: string[] // model ids that ran, most output tokens first, absent from older results
}

/**
 * Caps the counts and the cost of a run, so no report makes a sum over many runs unusable.
 * @param {CheckUsage} usage - Reported or stored usage
 * @returns {CheckUsage} - Usage with every value at most its cap
 */
export const boundUsage = (usage: CheckUsage): CheckUsage => ({
  ...usage,
  inputTokens: Math.min(usage.inputTokens, MAX_RUN_TOKENS),
  outputTokens: Math.min(usage.outputTokens, MAX_RUN_TOKENS),
  cacheReadTokens: Math.min(usage.cacheReadTokens, MAX_RUN_TOKENS),
  cacheCreationTokens: Math.min(usage.cacheCreationTokens, MAX_RUN_TOKENS),
  costUsd: usage.costUsd === null ? null : Math.min(usage.costUsd, MAX_RUN_COST_USD),
  turns: Math.min(usage.turns, MAX_RUN_TURNS),
})

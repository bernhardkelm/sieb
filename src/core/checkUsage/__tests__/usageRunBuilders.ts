import type { LimitHitView } from '#core/checkUsage/limitSignal.ts'
import type { UsageRun } from '#core/checkUsage/usageRun.ts'

/**
 * Builds a done check with a proposal and usage.
 * @param {Partial<UsageRun>} overrides - Fields to set
 * @returns {UsageRun} - Run
 */
export const buildRun = (overrides: Partial<UsageRun> = {}): UsageRun => ({
  endedAt: 0,
  kind: 'done',
  started: true,
  durationMs: 60_000,
  usage: { inputTokens: 10, outputTokens: 20, cacheTokens: 30, costUsd: 0.5 },
  outcome: 'proposal',
  model: 'claude-opus',
  effort: 'high',
  tier: 'rest',
  escalated: false,
  ...overrides,
})

/**
 * Builds a run a limit stopped.
 * @param {Partial<UsageRun>} overrides - Fields to set
 * @returns {UsageRun} - Run
 */
export const buildStoppedRun = (overrides: Partial<UsageRun> = {}): UsageRun =>
  buildRun({ kind: 'stopped', outcome: null, ...overrides })

/**
 * Builds a session limit hit without a reset time.
 * @param {Partial<LimitHitView>} overrides - Fields to set
 * @returns {LimitHitView} - Hit
 */
export const buildHit = (overrides: Partial<LimitHitView> = {}): LimitHitView => ({
  limit: 'session',
  hitAt: '2026-06-01T12:00:00.000Z',
  resetsAt: null,
  pausedUntil: '2026-06-01T12:30:00.000Z',
  resumedAt: null,
  resumedBy: null,
  ...overrides,
})

import type { CheckView } from '#core/check.ts'

/** Why a finding was not queued, in the order they are checked */
export const CHECK_SKIP_REASONS = [
  'not_found',
  'resolved',
  'not_public',
  'visibility_unknown', // a probed image the pull probe has not answered for, no credential covers it
  'already_open',
  'covered_by_proposal', // listed in relatedFindings of an open proposal, force queues it anyway
  'queue_full',
] as const

export type CheckSkipReason = (typeof CHECK_SKIP_REASONS)[number]

/** POST /api/checks body */
export interface CheckCreateRequest {
  findingIds: number[] // 1 to MAX_CHECK_FINDINGS
  force?: boolean // queues findings an open proposal already covers as related findings
}

/** A finding POST /api/checks did not queue */
export interface CheckSkip {
  findingId: number
  reason: CheckSkipReason
  proposalId?: number // the covering open proposal, only for covered_by_proposal
}

/** POST /api/checks answer */
export interface CheckCreateResponse {
  queued: CheckView[]
  skipped: CheckSkip[]
}

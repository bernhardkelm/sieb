import type { CheckedImage, CheckEscalation, CheckPhase, CheckState } from '#core/check.ts'
import type { CheckTier } from '#core/checkTier.ts'
import { boundUsage, type CheckUsage } from '#core/checkUsage.ts'
import type { CheckedSource } from '#core/privateAccess.ts'
import type { StoredRunSettings } from '#server/db/checkRunSettings.ts'

export interface CheckRow {
  id: number
  finding_id: number
  vuln_id: string
  image_ref: string
  requested_by: string
  state: string
  phase: string | null
  created_at: string
  started_at: string | null
  finished_at: string | null
  heartbeat_at: string | null
  token_id: number | null
  proposal_id: number | null
  error: string | null
  duration_ms: number | null
  usage: string | null
  reply: string | null
  pulled_digest: string | null
  pulled_images: string | null
  source: string | null
  run_settings: string | null
  host_list_hash: string | null
  limit_returns: number
  attempt: number
  worker_returns: number
  returned_token_id: number | null
  tier: string | null
  escalated_from: number | null
  escalated_proposal_id: number | null
  cancel_reason: string | null
}

/** Stored check with the fields the client view leaves out */
export interface StoredCheck {
  id: number
  findingId: number
  vulnId: string
  imageRef: string
  requestedBy: string
  state: CheckState
  phase: CheckPhase | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  heartbeatAt: string | null
  tokenId: number | null
  proposalId: number | null
  error: string | null
  durationMs: number | null // reported by the worker
  usage: CheckUsage | null
  reply: string | null
  pulledDigest: string | null
  pulledImages: CheckedImage[] | null // null for checks that ended before schema step 18
  source: CheckedSource | null // null without a checked out repository and before schema step 20
  settings: StoredRunSettings | null // null before the claim and before schema step 23
  hostListHash: string | null
  limitReturns: number // times a Claude limit put it back into the queue
  attempt: number // number of its current or last run
  workerReturns: number // times a stopped or lost worker put it back into the queue
  returnedTokenId: number | null // token of the last run a worker returned
  tier: CheckTier | null // null before the claim and before schema step 26
  escalates: Pick<CheckEscalation, 'checkId' | 'proposalId'> | null // set for an escalated check
  cancelReason: string | null // why sieb cancelled it
}

/**
 * Maps a checks row to the stored check.
 * @param {CheckRow} row - Row
 * @returns {StoredCheck} - Check
 */
export const toStoredCheck = (row: CheckRow): StoredCheck => ({
  id: row.id,
  findingId: row.finding_id,
  vulnId: row.vuln_id,
  imageRef: row.image_ref,
  requestedBy: row.requested_by,
  state: row.state as CheckState,
  phase: row.phase as CheckPhase | null,
  createdAt: row.created_at,
  startedAt: row.started_at,
  finishedAt: row.finished_at,
  heartbeatAt: row.heartbeat_at,
  tokenId: row.token_id,
  proposalId: row.proposal_id,
  error: row.error,
  durationMs: row.duration_ms,
  usage: row.usage === null ? null : boundUsage(JSON.parse(row.usage) as CheckUsage),
  reply: row.reply,
  pulledDigest: row.pulled_digest,
  pulledImages:
    row.pulled_images === null ? null : (JSON.parse(row.pulled_images) as CheckedImage[]),
  source: row.source === null ? null : (JSON.parse(row.source) as CheckedSource),
  settings: row.run_settings === null ? null : (JSON.parse(row.run_settings) as StoredRunSettings),
  hostListHash: row.host_list_hash,
  limitReturns: row.limit_returns,
  attempt: row.attempt,
  workerReturns: row.worker_returns,
  returnedTokenId: row.returned_token_id,
  tier: row.tier as CheckTier | null,
  escalates:
    row.escalated_from === null || row.escalated_proposal_id === null
      ? null
      : { checkId: row.escalated_from, proposalId: row.escalated_proposal_id },
  cancelReason: row.cancel_reason,
})

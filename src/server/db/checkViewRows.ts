import type { CheckPhase, CheckState, CheckView } from '#core/check.ts'
import type { CheckTier } from '#core/checkTier.ts'
import type { ProposalState, ProposalVerdict } from '#core/proposal.ts'
import { CHECK_DURATION_MS_SQL } from '#server/db/checkDurationSql.ts'

export interface CheckViewRow {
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
  elapsed_ms: number | null
  error: string | null
  limit_returns: number
  worker_returns: number
  tier: string | null
  cancel_reason: string | null
  escalated_from: number | null
  escalated_proposal_id: number | null
  first_stored: number
  escalated_to: number | null
  proposal_id: number | null
  proposal_verdict: string | null
  proposal_state: string | null
}

// leaves out reply, usage and images, which only the detail shows
export const SELECT_CHECK_VIEW = `SELECT c.id, c.finding_id, c.vuln_id, c.image_ref, c.requested_by, c.state,
    c.phase, c.created_at, c.started_at, c.finished_at, c.error, c.limit_returns,
    c.worker_returns, c.proposal_id, c.tier, c.cancel_reason, c.escalated_from, c.escalated_proposal_id,
    EXISTS (SELECT 1 FROM checks f WHERE f.id = c.escalated_from) AS first_stored,
    (SELECT e.id FROM checks e WHERE e.escalated_from = c.id) AS escalated_to,
    ${CHECK_DURATION_MS_SQL} AS elapsed_ms, p.verdict AS proposal_verdict, p.state AS proposal_state
  FROM checks c LEFT JOIN decision_proposals p ON p.id = c.proposal_id`

/**
 * Maps a row to the client view, the phase only while running.
 * @param {CheckViewRow} row - Row
 * @param {number | null} position - 1-based queue position of a queued check, else null
 * @returns {CheckView} - View
 */
export const toCheckView = (row: CheckViewRow, position: number | null): CheckView => ({
  id: row.id,
  findingId: row.finding_id,
  vulnId: row.vuln_id,
  imageRef: row.image_ref,
  requestedBy: row.requested_by,
  state: row.state as CheckState,
  phase: row.state === 'running' ? (row.phase as CheckPhase | null) : null,
  position,
  createdAt: row.created_at,
  startedAt: row.started_at,
  finishedAt: row.finished_at,
  durationMs: row.elapsed_ms,
  error: row.error,
  cancelReason: row.cancel_reason,
  tier: row.tier as CheckTier | null,
  escalates:
    row.escalated_from === null || row.escalated_proposal_id === null
      ? null
      : {
          checkId: row.escalated_from,
          stored: row.first_stored === 1,
          proposalId: row.escalated_proposal_id,
        },
  escalatedTo: row.escalated_to,
  limitReturns: row.limit_returns,
  workerReturns: row.worker_returns,
  proposalId: row.proposal_id,
  proposalVerdict: row.proposal_verdict as ProposalVerdict | null,
  proposalState: row.proposal_state as ProposalState | null,
})

import type { CheckTier } from '#core/checkTier.ts'
import type { CheckRunSettings } from '#core/checkRunSettings.ts'
import type { CheckUsage } from '#core/checkUsage.ts'
import type { CheckedSource } from '#core/privateAccess.ts'
import type { ProposalState, ProposalVerdict } from '#core/proposal.ts'
import type { CheckPause } from '#core/usageLimit.ts'

/** Life cycle of an Auto-check, queued and running are open */
export const CHECK_STATES = ['queued', 'running', 'done', 'failed', 'cancelled'] as const

export type CheckState = (typeof CHECK_STATES)[number]

export const OPEN_CHECK_STATES = ['queued', 'running'] as const satisfies readonly CheckState[]

export const ENDED_CHECK_STATES = [
  'done',
  'failed',
  'cancelled',
] as const satisfies readonly CheckState[]

export type OpenCheckState = (typeof OPEN_CHECK_STATES)[number]

export type EndedCheckState = (typeof ENDED_CHECK_STATES)[number]

/** What the worker is doing during a running check */
export const CHECK_PHASES = ['preparing', 'investigating', 'reporting'] as const

export type CheckPhase = (typeof CHECK_PHASES)[number]

/** The check an escalated check repeats with a stronger model or more effort, and the proposal it re-checks */
export interface CheckEscalation {
  checkId: number // stays after the first check was deleted
  stored: boolean // false once the retention deleted the first check
  proposalId: number
}

/** One Auto-check as lists, chips and the poll show it */
export interface CheckView {
  id: number
  findingId: number
  vulnId: string
  imageRef: string
  requestedBy: string
  state: CheckState
  phase: CheckPhase | null // running checks only
  position: number | null // 1-based queue position, queued checks only
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  durationMs: number | null
  error: string | null // failed checks: short reason for humans
  cancelReason: string | null // why sieb cancelled the check, null when a person did
  tier: CheckTier | null // tier of the finding when the check started, null before and for older checks
  escalates: CheckEscalation | null // set for an escalated check
  escalatedTo: number | null // escalated check this one was followed by
  limitReturns: number // times a Claude limit put the check back into the queue
  workerReturns: number // times a stopped or lost worker put the check back into the queue
  proposalId: number | null // proposal filed with the check's token, if any
  proposalVerdict: ProposalVerdict | null // verdict of that proposal
  proposalState: ProposalState | null // what became of that proposal
}

/** GET /api/checks/:id, everything sieb stores about a check that a user may see */
export interface CheckDetail extends CheckView {
  latest: boolean // newest check of its finding, an open one first
  usage: CheckUsage | null
  reply: string | null // Claude's final reply, plain text, untrusted
  pulledImages: CheckedImage[] // images the worker reports it exported, primary first
  source: CheckedSource | null // repository the worker checked out, null without one
  settings: CheckRunSettings | null // model, effort and hosts, null before the check started and for older checks
}

/** GET /api/checks/history, one page of the ended checks, newest end first */
export interface CheckHistoryResponse {
  checks: CheckView[] // at most CHECK_HISTORY_PAGE
  next: string | null // value of `before` for the next page, null on the last one
}

/** One image a check exported, with the tag sieb knows for its digest */
export interface CheckedImage {
  digest: string
  tag: string | null // null when no instance of the finding names a tag for the digest
}

/** GET /api/checks */
export interface ChecksResponse {
  enabled: boolean
  workerOnline: boolean // a worker reached sieb within WORKER_ONLINE_MS
  pause: CheckPause | null // claims wait for a Claude limit, null while they do not
  concurrency: number // checks that may run at once
  running: CheckView[]
  queued: CheckView[] // queue order
  recent: CheckView[] // finished or cancelled, newest first, at most MAX_RECENT_CHECKS
  retentionDays?: number | null // days an ended check is kept, null while checks are off, the server always sets it
}

import type { CheckPhase } from '#core/check.ts'
import type { ClaimSettings, ReportedRunSettings } from '#core/checkRunSettings.ts'
import type { CheckUsage } from '#core/checkUsage.ts'
import type { CheckedSource } from '#core/privateAccess.ts'
import type { ReportedLimit } from '#core/usageLimit.ts'

/** One image of a claim */
export interface WorkerClaimImage {
  imageRef: string // repository@digest, else repository:tag for the single image of a tag-only finding
  imageDigest: string | null // null only for a pull by tag
  tag: string | null // tag of the most recently seen open instance with this digest
}

/**
 * POST /worker/claim answer when a check is assigned, else 204 without body, during a pause with
 * Retry-After in seconds
 */
export interface WorkerClaim {
  checkId: number
  findingId: number
  vulnId: string
  imageRef: string // public image to export: repository@digest, else repository:tag, never bare
  imageDigest: string | null // digest of the scanned image, null when sieb only knows the tag
  images?: WorkerClaimImage[] // primary image first, at most MAX_CHECK_IMAGES, absent from older sieb
  prompt: string // investigation prompt built by sieb, the worker appends the workspace layout
  mcpUrl: string // absolute /mcp URL
  token: string // short-lived token of the requester bound to this check's finding, revoked when it ends
  timeoutSeconds: number
  maxTurns: number
  attempt: number // number of this run of the check, every heartbeat and the result repeat it
  settings?: ClaimSettings | null // sieb's settings when the check started, absent leaves the worker's environment in force
}

/** POST /worker/checks/:id/heartbeat body, 409 answers tell the worker to abort (cancelled or timed out) */
export interface WorkerHeartbeat {
  phase: CheckPhase
  attempt: number // attempt of the claim
}

/** POST /worker/checks/:id/result body */
export interface WorkerResult {
  // limited: a Claude limit stopped the check, released: the worker or its fetcher stopped, sieb queues both again
  status: 'done' | 'failed' | 'limited' | 'released'
  error: string | null // short reason, at most MAX_CHECK_ERROR_LENGTH code points
  durationMs: number
  usage: CheckUsage | null
  reply: string | null // Claude's final reply, at most MAX_CHECK_REPLY_LENGTH code points
  pulledDigest?: string | null // digest of the exported primary image, optional
  pulledDigests?: string[] // digests of every exported image, primary first, absent from older workers
  source?: CheckedSource | null // repository checked out for the primary image, absent from older workers
  settings?: ReportedRunSettings | null // what the check ran with, absent for a claim the worker refused
  limit?: ReportedLimit // limited results only
  attempt: number // attempt of the claim, tells a repeated result from one of a later run
}

/** Result of a run before the worker adds its time and attempt */
export type WorkerResultParts = Omit<WorkerResult, 'durationMs' | 'attempt'>

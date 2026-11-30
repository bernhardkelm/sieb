import type { CheckPhase, ChecksResponse } from '#core/check.ts'
import type { CheckCreateResponse } from '#core/checkQueueing.ts'
import type { WorkerClaim } from '#core/workerProtocol.ts'
import { finishedChecks, type FinishedCheckSeed } from '#scripts/screenshots/seed/checkSeeds.ts'
import { acceptProposal } from '#scripts/screenshots/seed/proposalActions.ts'
import { REVIEW_PROPOSAL, REVIEW_RELATED } from '#scripts/screenshots/seed/reviewProposal.ts'
import { IMAGE, type FindingLookup } from '#scripts/screenshots/seed/seedImages.ts'
import type { McpClient, SiebApi } from '#scripts/screenshots/seed/siebApi.ts'

export interface CheckTargets {
  running: { vulnId: string; imageRef: string; phase: CheckPhase }[]
  cancelled: { vulnId: string; imageRef: string }
  queued: { vulnId: string; imageRef: string; byOther: boolean }[]
}

/** A running check, it needs heartbeats to stay one */
export interface RunningSeed {
  checkId: number
  attempt: number
  phase: CheckPhase
}

export interface SeededChecks {
  running: RunningSeed[]
  detailCheckId: number // newest finished check, done with a proposal
}

const CHECK_CLIENT: McpClient = { name: 'claude-code', userAgent: 'claude-code/2.1.4 (sdk-cli)' }

/**
 * Queues findings as Auto-checks and returns the queued checks.
 * @param {SiebApi} api - Seed client
 * @param {number[]} findingIds - Findings
 * @param {string} [user] - Requesting user, the dev user when absent
 * @returns {Promise<CheckCreateResponse>} - Queued checks
 * @throws {Error} - When sieb skips a finding, for example one no credential covers
 */
const queue = async (
  api: SiebApi,
  findingIds: number[],
  user?: string,
): Promise<CheckCreateResponse> => {
  const answer = await api.request<CheckCreateResponse>('POST', '/api/checks', { findingIds }, user)

  if (answer.skipped.length > 0) {
    throw new Error(`Auto-check skipped findings: ${JSON.stringify(answer.skipped)}`)
  }

  return answer
}

/**
 * Sends the heartbeat of a running check.
 * @param {SiebApi} api - Seed client
 * @param {RunningSeed} check - Running check
 * @returns {Promise<void>} - Resolves once sieb took it
 */
export const sendHeartbeat = async (api: SiebApi, check: RunningSeed): Promise<void> => {
  const { checkId, attempt, phase } = check

  await api.worker(`/checks/${checkId}/heartbeat`, { phase, attempt })
}

/**
 * Runs one finished check the way the worker reports it: claim, heartbeat, the proposal through
 * MCP with the check's token, then the result.
 * @param {SiebApi} api - Seed client
 * @param {FinishedCheckSeed} seed - Check outcome
 * @param {FindingLookup} id - Finding lookup
 * @returns {Promise<number>} - Check id, once the result is stored
 */
const runCheck = async (
  api: SiebApi,
  seed: FinishedCheckSeed,
  id: FindingLookup,
): Promise<number> => {
  await queue(api, [id(seed.vulnId, seed.imageRef)])
  const claim = await api.worker<WorkerClaim>('/claim')
  const digests = (claim.images ?? []).flatMap((image) => image.imageDigest ?? [])

  await sendHeartbeat(api, { ...claim, phase: 'investigating' })

  if (seed.proposal !== null) {
    const related =
      seed.proposal === REVIEW_PROPOSAL
        ? REVIEW_RELATED.map((vulnId) => ({
            findingId: id(vulnId, IMAGE.nginx),
            note: 'Same libcrypto3 3.3.2-r0, fixed in 3.3.3-r0.',
          }))
        : undefined
    const args = { ...seed.proposal, findingId: claim.findingId, relatedFindings: related }

    await api.callTool(claim.token, CHECK_CLIENT, 'propose_decision', args)
  }

  await api.worker(`/checks/${claim.checkId}/result`, {
    status: seed.status,
    error: seed.error,
    durationMs: seed.durationMs,
    usage: seed.usage,
    reply: seed.reply || null,
    pulledDigest: digests[0] ?? null,
    pulledDigests: digests,
    source: seed.source,
    attempt: claim.attempt,
  })

  return claim.checkId
}

/**
 * Seeds the Checks page: a cancelled check, the finished checks, accepting the proposals that
 * should leave the Inbox, running ones claimed by workers and two queued, one of them by the second
 * user.
 * @param {SiebApi} api - Seed client
 * @param {FindingLookup} id - Finding lookup
 * @param {CheckTargets} targets - Findings of the running, cancelled and queued checks
 * @param {string} otherUser - Second user
 * @returns {Promise<SeededChecks>} - Running checks, which need heartbeats, and the id of the newest finished one
 */
export const seedChecks = async (
  api: SiebApi,
  id: FindingLookup,
  targets: CheckTargets,
  otherUser: string,
): Promise<SeededChecks> => {
  const cancelled = await queue(api, [id(targets.cancelled.vulnId, targets.cancelled.imageRef)])

  for (const check of cancelled.queued) {
    await api.request('DELETE', `/api/checks/${check.id}`)
  }

  let detailCheckId = 0

  for (const seed of finishedChecks()) {
    detailCheckId = await runCheck(api, seed, id)

    if (seed.accept) {
      await acceptProposal(api, seed.vulnId, seed.imageRef)
    }
  }

  const running: RunningSeed[] = []

  for (const { vulnId, imageRef, phase } of targets.running) {
    await queue(api, [id(vulnId, imageRef)])
    const { checkId, attempt } = await api.worker<WorkerClaim>('/claim')
    const check = { checkId, attempt, phase }

    await sendHeartbeat(api, check)
    running.push(check)
  }

  for (const target of targets.queued) {
    await queue(api, [id(target.vulnId, target.imageRef)], target.byOther ? otherUser : undefined)
  }

  const overview = await api.request<ChecksResponse>('GET', '/api/checks')

  if (overview.running.length !== running.length) {
    throw new Error('the running checks did not stay running')
  }

  return { running, detailCheckId }
}

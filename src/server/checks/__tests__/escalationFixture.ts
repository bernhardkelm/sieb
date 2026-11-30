import { buildModelInput, type ModelInputFields } from '#core/__tests__/modelInput.ts'
import { buildProposalInput } from '#core/__tests__/proposalBuilders.ts'
import type { ReportedRunSettings } from '#core/checkRunSettings.ts'
import type { ProposalInput } from '#core/proposalRecord.ts'
import type { WorkerClaim, WorkerResult } from '#core/workerProtocol.ts'
import { checkFixture, type CheckFixture } from '#server/checks/__tests__/checkFixtures.ts'
import { saveModels } from '#server/checks/checkSettingsCommands.ts'
import { recordResult } from '#server/checks/recordResult.ts'
import { queueForUser } from '#server/checks/userCommands.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { createProposal } from '#server/db/createProposal.ts'
import { listOpenChecks } from '#server/db/checkRepository.ts'

/**
 * Opens a check fixture whose checks run on sonnet with medium effort.
 * @param {ModelInputFields} fields - Model settings to set
 * @returns {CheckFixture} - Fixture
 */
export const sonnetFixture = (fields: ModelInputFields = {}): CheckFixture => {
  const fixture = checkFixture()

  saveModels(
    fixture.context,
    'alice',
    buildModelInput({ choices: { default: { model: 'sonnet', effort: 'medium' } }, ...fields }),
  )

  return fixture
}

/**
 * Returns the report of a worker that used what the claim sent.
 * @param {WorkerClaim} claim - Claim
 * @returns {ReportedRunSettings} - Report
 */
export const reportOf = ({ settings }: WorkerClaim): ReportedRunSettings => ({
  model: settings?.model
    ? { value: settings.model, source: 'sieb' }
    : { value: null, source: 'worker' },
  effort: settings?.effort
    ? { value: settings.effort, source: 'sieb' }
    : { value: null, source: 'worker' },
  webHosts: { hosts: ['example.org'], source: 'worker' },
})

/**
 * Files a proposal of a running check, as propose_decision does with its token.
 * @param {CheckFixture} fixture - Fixture
 * @param {number} checkId - Running check
 * @param {Partial<ProposalInput>} fields - Proposal fields, low confidence by default
 * @returns {number} - Proposal id
 * @throws {Error} - When sieb refuses the proposal
 */
export const propose = (
  { db, context }: CheckFixture,
  checkId: number,
  fields: Partial<ProposalInput> = {},
): number => {
  const check = getCheck(db, checkId)!
  const result = createProposal(
    db,
    buildProposalInput({ imageRefs: [check.imageRef], confidence: 'low', ...fields }),
    {
      proposer: {
        proposedBy: check.requestedBy,
        proposedVia: 'token',
        tokenId: check.tokenId,
        clientLabel: `Auto-check #${checkId}`,
        clientKind: 'auto_check',
      },
      checkId,
      publicRegistries: context.publicRegistries,
      now: context.clock(),
    },
  )

  if (!result.ok) {
    throw new Error(result.error)
  }

  return result.proposal.id
}

/**
 * Ends a claimed check as the worker reports it, done and confirmed by default.
 * @param {CheckFixture} fixture - Fixture
 * @param {WorkerClaim} claim - Claim
 * @param {Partial<WorkerResult>} fields - Result fields to set
 * @returns {ReturnType<typeof recordResult>} - Answer
 */
export const finish = (
  { context }: CheckFixture,
  claim: WorkerClaim,
  fields: Partial<WorkerResult> = {},
): ReturnType<typeof recordResult> =>
  recordResult(context, claim.checkId, {
    status: 'done',
    error: null,
    durationMs: 1000,
    usage: null,
    reply: null,
    settings: reportOf(claim),
    attempt: claim.attempt,
    ...fields,
  })

/**
 * Queues nginx and runs its check to an unsure proposal.
 * @param {CheckFixture} fixture - Fixture
 * @param {Partial<ProposalInput>} proposal - Proposal fields
 * @param {Partial<WorkerResult>} result - Result fields
 * @returns {{ first: number; proposalId: number; escalated: StoredCheck | null }} - First check, its proposal and the queued escalated check
 */
export const runUnsure = (
  fixture: CheckFixture,
  proposal: Partial<ProposalInput> = {},
  result: Partial<WorkerResult> = {},
): { first: number; proposalId: number; escalated: StoredCheck | null } => {
  queueForUser(fixture.context, 'alice', [fixture.findings.nginx])

  const claim = claimForWorker(fixture.context)!
  const proposalId = propose(fixture, claim.checkId, proposal)

  finish(fixture, claim, result)

  return {
    first: claim.checkId,
    proposalId,
    escalated: listOpenChecks(fixture.db).find((check) => check.escalates !== null) ?? null,
  }
}

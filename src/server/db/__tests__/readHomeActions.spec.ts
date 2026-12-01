// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { DatabaseSync } from 'node:sqlite'

import { NOW } from '#core/__tests__/coreBuilders.ts'
import { buildProposalInput, PROPOSER } from '#core/__tests__/proposalBuilders.ts'
import { validateAcceptEdits } from '#core/proposalAcceptEdits.ts'
import type { ProposalInput } from '#core/proposalRecord.ts'
import { DEFAULT_PUBLIC_REGISTRIES } from '#core/registryHost.ts'
import { acceptProposal } from '#server/db/acceptProposal.ts'
import { createDecision } from '#server/db/createDecision.ts'
import { fileProposal } from '#server/db/__tests__/fileProposal.ts'
import { currentDecisionRefs } from '#core/proposalFreshness.ts'
import { listDecisionsByVuln } from '#server/db/decisionRepository.ts'
import { readHomeActions } from '#server/db/readHomeActions.ts'
import { revokeDecision } from '#server/db/revokeDecision.ts'

import { NGINX, REDIS, seededDatabase } from './dbFixtures.ts'

const LATER = new Date('2027-06-02T12:00:00.000Z')
const FIX: ProposalInput['fix'] = {
  action: 'image: bump nginx to 1.27.4',
  layer: 'image',
  fixedVersion: null,
  change: null,
  effort: null,
  availability: null,
  waitingFor: null,
  interim: null,
}
const PATCH: Partial<ProposalInput> = { verdict: 'needs_patch', justification: null, fix: FIX }

/**
 * Files and accepts a proposal.
 * @param {DatabaseSync} db - Seeded database
 * @param {Partial<ProposalInput>} overrides - Input fields to set
 * @returns {number[]} - Decision ids
 */
const accepted = (db: DatabaseSync, overrides: Partial<ProposalInput> = {}): number[] => {
  const filed = fileProposal(db, buildProposalInput({ ...PATCH, ...overrides }), {
    proposer: PROPOSER,
    publicRegistries: DEFAULT_PUBLIC_REGISTRIES,
    now: NOW,
  })

  if (!filed.ok) {
    throw new Error(filed.error)
  }

  const { proposal } = filed
  const plan = validateAcceptEdits(proposal, {}, NOW)

  if (!plan.ok) {
    throw new Error('invalid edits')
  }

  const result = acceptProposal(db, proposal.id, {
    expectedDecisionIds: currentDecisionRefs(proposal, listDecisionsByVuln(db, proposal.vulnId)),
    plan: plan.value,
    actor: 'alice',
    now: NOW,
  })

  if (!result.ok) {
    throw new Error(result.error)
  }

  return result.proposal.decisionIds
}

describe('readHomeActions', () => {
  it('answers the action of an accepted patch proposal per decision', () => {
    const db = seededDatabase(NOW)
    const [first, second] = accepted(db, { imageRefs: [NGINX, REDIS].sort() })

    expect(readHomeActions(db, NOW)).toEqual([
      { decisionId: second, action: FIX.action },
      { decisionId: first, action: FIX.action },
    ])
  })

  it('answers the newest proposal of a decision', () => {
    const db = seededDatabase(NOW)
    const [decisionId] = accepted(db)

    accepted(db, { fix: { ...FIX, action: 'image: bump nginx to 1.28.0' } })

    expect(readHomeActions(db, NOW)).toEqual([
      { decisionId, action: 'image: bump nginx to 1.28.0' },
    ])
  })

  it('keeps the action of a plan past its date', () => {
    const db = seededDatabase(NOW)
    const [decisionId] = accepted(db, {
      review: { date: '2026-09-01T23:59:59.999Z', why: null },
    })

    expect(readHomeActions(db, LATER)).toEqual([{ decisionId, action: FIX.action }])
  })

  it('leaves out manual, revoked, upstream and not affected decisions', () => {
    const db = seededDatabase(NOW)
    const [decisionId] = accepted(db)

    createDecision(
      db,
      {
        vulnId: 'CVE-2025-1000',
        scope: 'image',
        imageRef: REDIS,
        status: 'fix_planned',
        justification: null,
        reason: 'by hand',
        expiresAt: null,
        upstreamPending: false,
        waitingFor: null,
      },
      'alice',
      NOW,
    )
    accepted(db, {
      vulnId: 'CVE-2025-2000',
      verdict: 'not_affected',
      justification: 'vulnerable_code_not_in_execute_path',
      fix: FIX,
    })

    expect(readHomeActions(db, NOW).map((entry) => entry.decisionId)).toEqual([decisionId])

    revokeDecision(db, decisionId!, 'alice', NOW)

    expect(readHomeActions(db, NOW)).toEqual([])
  })

  it('answers at most the limit', () => {
    const db = seededDatabase(NOW)

    accepted(db, { imageRefs: [NGINX, REDIS].sort() })

    expect(readHomeActions(db, NOW, 1)).toHaveLength(1)
  })
})

// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildProposalInput } from '#core/__tests__/proposalBuilders.ts'
import type { WorkerClaim } from '#core/workerProtocol.ts'
import { checkFixture, NGINX, PUBLIC_URL, START } from '#server/checks/__tests__/checkFixtures.ts'
import { finish, runUnsure, sonnetFixture } from '#server/checks/__tests__/escalationFixture.ts'
import { RETURNS } from '#server/checks/__tests__/workerReturnFixture.ts'
import { cancelForUser, queueForUser, resumeForUser } from '#server/checks/userCommands.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import { createProposal } from '#server/db/createProposal.ts'
import { getProposal, listProposals } from '#server/db/proposalRepository.ts'
import { testAppDeps } from '#server/http/__tests__/appFixtures.ts'
import { createApp } from '#server/http/createApp.ts'

const CLAIMS = {
  verdict: 'not_affected',
  justification: 'vulnerable_code_not_in_execute_path',
  summary: 'Never called.',
  confidence: 'high',
  evidence: [{ check: 'callers', method: 'grep', result: 'none' }],
  evidenceBasis: ['image'],
}

type Fixture = ReturnType<typeof checkFixture>

/**
 * Queues nginx and claims its check.
 * @param {Fixture} fixture - Fixture
 * @returns {WorkerClaim} - Claim
 */
const start = ({ context, findings }: Fixture): WorkerClaim => {
  queueForUser(context, 'alice', [findings.nginx])

  return claimForWorker(context)!
}

/**
 * Sends a propose_decision call whose body arrives only after its headers were verified.
 * @param {Fixture} fixture - Fixture
 * @param {WorkerClaim} claim - Claim whose token is used
 * @param {() => void} between - What happens before the rest of the body
 * @returns {Promise<string>} - Answer text
 */
const lateCall = async (
  { db, context }: Fixture,
  claim: WorkerClaim,
  between: () => void,
): Promise<string> => {
  const app = createApp(
    testAppDeps({
      db,
      devUser: null,
      mcpEnabled: true,
      publicUrl: PUBLIC_URL,
      checks: context,
      clock: context.clock,
    }),
  )
  const body = new TextEncoder().encode(
    JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'propose_decision',
        arguments: { findingId: claim.findingId, ...CLAIMS },
      },
    }),
  )
  const stream = new ReadableStream<Uint8Array>({
    start: (controller) => {
      controller.enqueue(body.slice(0, 20))
      setTimeout(() => {
        between()
        controller.enqueue(body.slice(20))
        controller.close()
      }, 50)
    },
  })
  const response = await app.request('/mcp', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${claim.token}`,
      'Content-Type': 'application/json',
      'Content-Length': String(body.length),
      Accept: 'application/json, text/event-stream',
    },
    body: stream,
    duplex: 'half',
  } as RequestInit)

  return await response.text()
}

/**
 * Files a proposal of a check as its token would.
 * @param {Fixture} fixture - Fixture
 * @param {number} checkId - Check
 * @param {number} tokenId - Token
 * @returns {ReturnType<typeof createProposal>} - Result
 */
const fileAsCheck = (
  { db, context }: Fixture,
  checkId: number,
  tokenId: number,
): ReturnType<typeof createProposal> =>
  createProposal(db, buildProposalInput({ imageRefs: [NGINX], confidence: 'high' }), {
    proposer: {
      proposedBy: 'alice',
      proposedVia: 'token',
      tokenId,
      clientLabel: `Auto-check #${checkId}`,
      clientKind: 'auto_check',
    },
    checkId,
    publicRegistries: context.publicRegistries,
    now: context.clock(),
  })

beforeEach(() => {
  // the MCP SDK checks token expiry against Date.now, the token expires relative to START
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(START)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('a call whose token ended while its body arrived', () => {
  it('files while the check runs', async () => {
    const fixture = checkFixture()
    const answer = await lateCall(fixture, start(fixture), () => {})

    expect(answer).toContain('proposalId')
    expect(listProposals(fixture.db)).toHaveLength(1)
  })

  it('files nothing once the check was cancelled', async () => {
    const fixture = checkFixture()
    const claim = start(fixture)
    const answer = await lateCall(fixture, claim, () => {
      cancelForUser(fixture.context, 'bob', claim.checkId)
    })

    expect(answer).toContain('"isError":true')
    expect(answer).toContain('nothing was filed')
    expect(listProposals(fixture.db)).toEqual([])
  })

  it('files nothing once a limit returned the check', async () => {
    const fixture = checkFixture()
    const claim = start(fixture)
    const answer = await lateCall(fixture, claim, () => {
      finish(fixture, claim, { status: 'limited', limit: { kind: 'session', resetsAt: null } })
    })

    expect(answer).toContain('"isError":true')
    expect(listProposals(fixture.db)).toEqual([])
    expect(getCheck(fixture.db, claim.checkId)?.state).toBe('queued')
  })
})

describe.each(RETURNS)('a token of a check that was %s', (_, stop) => {
  it('files nothing with a call whose body arrived after it', async () => {
    const fixture = checkFixture()
    const claim = start(fixture)
    const answer = await lateCall(fixture, claim, () => stop(fixture, claim))

    expect(answer).toContain('"isError":true')
    expect(answer).toContain('nothing was filed')
    expect(listProposals(fixture.db)).toEqual([])
    expect(getCheck(fixture.db, claim.checkId)?.state).toBe('queued')
  })

  it('files nothing with such a call while the check runs again', async () => {
    const fixture = checkFixture()
    const claim = start(fixture)
    const answer = await lateCall(fixture, claim, () => {
      stop(fixture, claim)
      expect(claimForWorker(fixture.context)).toMatchObject({ checkId: claim.checkId, attempt: 2 })
    })

    expect(answer).toContain('"isError":true')
    expect(listProposals(fixture.db)).toEqual([])
    expect(getCheck(fixture.db, claim.checkId)?.state).toBe('running')
  })

  it('is never the token of a later run, only that one files', () => {
    const fixture = checkFixture()
    const { db, context } = fixture
    const claim = start(fixture)
    const old = getCheck(db, claim.checkId)!.tokenId!

    stop(fixture, claim)
    expect(fileAsCheck(fixture, claim.checkId, old)).toEqual({ ok: false, error: 'access_ended' })
    claimForWorker(context)

    const current = getCheck(db, claim.checkId)!.tokenId!

    expect(current).toBeGreaterThan(old)
    expect(fileAsCheck(fixture, claim.checkId, old)).toEqual({ ok: false, error: 'access_ended' })
    expect(fileAsCheck(fixture, claim.checkId, current).ok).toBe(true)
    expect(listProposals(db)).toHaveLength(1)
  })
})

describe('createProposal for a check token', () => {
  it('needs the check to run with that very token', () => {
    const fixture = checkFixture()
    const { db, context } = fixture
    const claim = start(fixture)
    const tokenId = getCheck(db, claim.checkId)!.tokenId!

    finish(fixture, claim, { status: 'limited', limit: { kind: 'session', resetsAt: null } })
    resumeForUser(context, 'alice')
    expect(claimForWorker(context)?.checkId).toBe(claim.checkId)
    expect(getCheck(db, claim.checkId)?.tokenId).not.toBe(tokenId)
    expect(fileAsCheck(fixture, claim.checkId, tokenId)).toEqual({
      ok: false,
      error: 'access_ended',
    })

    const current = getCheck(db, claim.checkId)!.tokenId!
    const assign = db.prepare('UPDATE checks SET token_id = ? WHERE id = ?')

    // a live token of the check does not help while the check runs with another one
    assign.run(current + 1, claim.checkId)
    expect(fileAsCheck(fixture, claim.checkId, current).ok).toBe(false)
    assign.run(current, claim.checkId)
    expect(fileAsCheck(fixture, claim.checkId, current).ok).toBe(true)
  })

  it('keeps the proposal of an ended check and its running re-check', () => {
    const fixture = sonnetFixture()
    const { first, proposalId, escalated } = runUnsure(fixture)
    const late = fileAsCheck(fixture, first, 1)

    expect(late).toEqual({ ok: false, error: 'access_ended' })
    expect(getProposal(fixture.db, proposalId)?.state).toBe('open')
    expect(claimForWorker(fixture.context)?.checkId).toBe(escalated?.id)
  })
})

// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ReportedRunSettings } from '#core/checkRunSettings.ts'
import { PROPOSER, buildProposalInput } from '#core/__tests__/proposalBuilders.ts'
import type { WorkerClaim } from '#core/workerProtocol.ts'
import { checkFixture, NGINX, PUBLIC_URL, START } from '#server/checks/__tests__/checkFixtures.ts'
import {
  finish,
  propose,
  reportOf,
  runUnsure,
  sonnetFixture,
} from '#server/checks/__tests__/escalationFixture.ts'
import { queueForUser } from '#server/checks/userCommands.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'
import { listOpenChecks } from '#server/db/checkRepository.ts'
import { fileProposal } from '#server/db/__tests__/fileProposal.ts'
import { getProposal, listProposals } from '#server/db/proposalRepository.ts'
import { testAppDeps } from '#server/http/__tests__/appFixtures.ts'
import { createApp } from '#server/http/createApp.ts'
import { createWorkerApp } from '#server/http/workerApp.ts'

const SECRET = 'worker-secret-0123456789abcdefghijklmnop'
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
 * Calls an MCP tool over HTTP with a bearer token.
 * @param {Fixture} fixture - Fixture
 * @param {string} token - Bearer token
 * @param {{ name: string; arguments: Record<string, unknown> }} params - Tool and arguments
 * @returns {Promise<{ isError?: boolean; structuredContent?: Record<string, unknown> }>} - Tool result
 */
const callTool = async (
  { db, context }: Fixture,
  token: string,
  params: { name: string; arguments: Record<string, unknown> },
): Promise<{ isError?: boolean; structuredContent?: Record<string, unknown> }> => {
  const main = createApp(
    testAppDeps({
      db,
      devUser: null,
      mcpEnabled: true,
      publicUrl: PUBLIC_URL,
      checks: context,
      clock: context.clock,
    }),
  )
  const response = await main.request('/mcp', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params }),
  })
  const text = await response.text()
  const json = text.startsWith('{') ? text : (/^data: (.*)$/mu.exec(text)?.[1] ?? '{}')

  return (JSON.parse(json) as { result: { isError?: boolean } }).result
}

/**
 * Posts a raw result to the worker listener.
 * @param {Fixture} fixture - Fixture
 * @param {number} checkId - Check
 * @param {Record<string, unknown>} body - Body
 * @returns {Promise<number>} - Status
 */
const postResult = async (
  { context }: Fixture,
  checkId: number,
  body: Record<string, unknown>,
): Promise<number> => {
  const worker = createWorkerApp({ context, secret: SECRET, log: () => {} })

  return (
    await worker.request(`/worker/checks/${checkId}/result`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  ).status
}

/**
 * Files a proposal of alice's own for nginx, without a check.
 * @param {Fixture} fixture - Fixture
 * @returns {number} - Proposal id
 */
const ownProposal = ({ db, context }: Fixture): number => {
  const result = fileProposal(db, buildProposalInput({ imageRefs: [NGINX] }), {
    proposer: { ...PROPOSER, proposedBy: 'alice', tokenId: 90 },
    publicRegistries: context.publicRegistries,
    now: context.clock(),
  })

  return result.ok ? result.proposal.id : 0
}

beforeEach(() => {
  // the MCP SDK checks token expiry against Date.now, the token expires relative to START
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(START)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the token of an escalated check', () => {
  it('replaces nothing through a call, and does not tell the check about the first run', async () => {
    const fixture = sonnetFixture()
    const { proposalId } = runUnsure(fixture)
    const mine = ownProposal(fixture)
    const claim = claimForWorker(fixture.context)!
    const answer = await callTool(fixture, claim.token, {
      name: 'propose_decision',
      arguments: {
        findingId: claim.findingId,
        ...CLAIMS,
        supersedes: mine,
        replacedProposalId: mine,
        escalatedFrom: 1,
        checkId: 1,
      },
    })

    expect(answer.isError).not.toBe(true)
    expect(answer.structuredContent).not.toHaveProperty('replacedProposalId')
    expect(getProposal(fixture.db, proposalId)?.state).toBe('open')
    expect(getProposal(fixture.db, mine)?.state).toBe('open')

    const listed = await callTool(fixture, claim.token, {
      name: 'list_my_proposals',
      arguments: {},
    })

    expect(listed.structuredContent?.total).toBe(1)
    finish(fixture, claim)

    const states = Object.fromEntries(listProposals(fixture.db).map(({ id, state }) => [id, state]))

    expect(states).toEqual({
      [proposalId]: 'superseded',
      [mine]: 'open',
      [Number(answer.structuredContent?.proposalId)]: 'open',
    })
  })

  it('cannot aim at another finding', async () => {
    const fixture = sonnetFixture()

    runUnsure(fixture)
    const claim = claimForWorker(fixture.context)!
    const answer = await callTool(fixture, claim.token, {
      name: 'propose_decision',
      arguments: { findingId: fixture.findings.redis, ...CLAIMS },
    })

    expect(answer.isError).toBe(true)
  })
})

describe('the token of an ordinary check', () => {
  it('never replaces the proposal of an earlier check of the same finding', () => {
    const fixture = sonnetFixture({ escalation: { enabled: false } })
    const { proposalId } = runUnsure(fixture)

    queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    const claim = claimForWorker(fixture.context)!

    propose(fixture, claim.checkId, { confidence: 'high' })
    finish(fixture, claim)
    expect(getProposal(fixture.db, proposalId)?.state).toBe('open')
  })
})

describe('a compromised worker', () => {
  it('cannot claim that sieb chose the model of a check sieb sent nothing with', () => {
    const fixture = sonnetFixture()
    const { db, context, findings } = fixture

    queueForUser(context, 'alice', [findings.nginx])

    const claim = claimForWorker(context)!

    db.exec('UPDATE checks SET run_settings = NULL, host_list_hash = NULL')
    propose(fixture, claim.checkId)
    finish(fixture, claim)
    expect(listOpenChecks(db)).toEqual([])
  })

  it('cannot turn a check into an escalation or name a proposal with its result', async () => {
    const fixture = sonnetFixture()
    const mine = ownProposal(fixture)

    queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    const claim = claimForWorker(fixture.context)!
    const second = propose(fixture, claim.checkId, { confidence: 'high' })

    expect(
      await postResult(fixture, claim.checkId, {
        status: 'done',
        error: null,
        durationMs: 1,
        attempt: claim.attempt,
        usage: null,
        reply: null,
        settings: reportOf(claim),
        escalates: { checkId: 1, proposalId: mine },
        escalatedFrom: 1,
        proposalId: mine,
        tier: 'kev',
      }),
    ).toBe(204)
    expect(getProposal(fixture.db, mine)?.state).toBe('open')
    expect(getProposal(fixture.db, second)?.state).toBe('open')
    expect(listOpenChecks(fixture.db)).toEqual([])
  })

  it.each<[string, (claim: WorkerClaim) => ReportedRunSettings]>([
    [
      'another model as sent',
      (claim) => ({ ...reportOf(claim), model: { value: 'opus', source: 'sieb' } }),
    ],
    [
      'a model of its own',
      (claim) => ({ ...reportOf(claim), model: { value: 'haiku', source: 'worker' } }),
    ],
    [
      'another effort',
      (claim) => ({ ...reportOf(claim), effort: { value: 'max', source: 'sieb' } }),
    ],
  ])('gets no escalation for reporting %s', (_name, report) => {
    const fixture = sonnetFixture()

    queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    const claim = claimForWorker(fixture.context)!

    propose(fixture, claim.checkId)
    finish(fixture, claim, { settings: report(claim) })
    expect(listOpenChecks(fixture.db)).toEqual([])
  })

  it('cannot burn Opus runs by claiming a weak model on checks sieb left open or runs on Opus', () => {
    for (const choices of [{}, { default: { model: 'opus' } }]) {
      const fixture = sonnetFixture({ choices })

      queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
      const claim = claimForWorker(fixture.context)!

      propose(fixture, claim.checkId)
      finish(fixture, claim, {
        settings: { ...reportOf(claim), model: { value: 'haiku', source: 'worker' } },
      })
      expect(listOpenChecks(fixture.db)).toEqual([])
    }
  })

  it('gets one escalation per check, however often it repeats a result', async () => {
    const fixture = sonnetFixture()
    const { first, escalated } = runUnsure(fixture)
    const body = {
      status: 'done',
      error: null,
      durationMs: 1,
      usage: null,
      reply: null,
      attempt: 1,
    }

    expect(await postResult(fixture, first, body)).toBe(409)
    expect(listOpenChecks(fixture.db).map((check) => check.id)).toEqual([escalated?.id])
    expect(() =>
      fixture.db.exec(
        `INSERT INTO checks (finding_id, vuln_id, image_ref, requested_by, created_at,
           escalated_from, escalated_proposal_id) VALUES (99, 'CVE', 'img', 'alice', 't', ${first}, 1)`,
      ),
    ).toThrow(/UNIQUE/)
  })
})

// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { ChecksResponse } from '#core/check.ts'
import type { WorkerClaim } from '#core/workerProtocol.ts'
import { checkFixture, PUBLIC_URL } from '#server/checks/__tests__/checkFixtures.ts'
import { queueForUser } from '#server/checks/userCommands.ts'
import { requestJson, testAppDeps } from '#server/http/__tests__/appFixtures.ts'
import { createApp } from '#server/http/createApp.ts'
import { createWorkerApp } from '#server/http/workerApp.ts'

const SECRET = 'worker-secret-worker-secret-worker'

/**
 * Creates both listeners over a fixture with two queued checks.
 * @returns {object} - Fixture, main app and a sender of worker requests
 */
const setup = () => {
  const fixture = checkFixture()
  const { context, db, findings } = fixture
  const worker = createWorkerApp({ context, secret: SECRET })
  const app = createApp(
    testAppDeps({ db, mcpEnabled: true, publicUrl: PUBLIC_URL, checks: context }),
  )

  queueForUser(context, 'alice', [findings.nginx, findings.redis])

  return {
    ...fixture,
    app,
    send: async (path: string, body: unknown = {}) =>
      worker.request(path, {
        method: 'POST',
        headers: { authorization: `Bearer ${SECRET}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
  }
}

/**
 * Resumes the checks like the client does.
 * @param {ReturnType<typeof setup>} deps - Listeners
 * @returns {Promise<Response>} - Answer
 */
const resume = async ({ app }: ReturnType<typeof setup>): Promise<Response> =>
  app.request('/api/checks/resume', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
  })

/**
 * Claims the next check and reports it limited.
 * @param {ReturnType<typeof setup>} deps - Listeners
 * @returns {Promise<number>} - Check id
 */
const limitNext = async ({ send }: ReturnType<typeof setup>): Promise<number> => {
  const { checkId, attempt } = (await (await send('/worker/claim')).json()) as WorkerClaim
  const answer = await send(`/worker/checks/${checkId}/result`, {
    status: 'limited',
    error: 'limit',
    durationMs: 10,
    usage: null,
    reply: null,
    limit: { kind: 'next year limit', resetsAt: 'tomorrow' },
    attempt,
  })

  expect(answer.status).toBe(204)
  return checkId
}

describe('pause on the worker listener', () => {
  it('answers a claim 204 without a body and names the wait, which an older worker ignores', async () => {
    const deps = setup()

    await limitNext(deps)
    const paused = await deps.send('/worker/claim')

    expect(paused.status).toBe(204)
    expect(await paused.text()).toBe('')
    expect(paused.headers.get('retry-after')).toBe('1800')

    deps.advance(1800_000)
    expect((await deps.send('/worker/claim')).status).toBe(200)

    const running = await deps.send('/worker/claim')

    expect(running.status).toBe(204)
    expect(running.headers.get('retry-after')).toBeNull()
  })

  it('takes an unknown limit for a usage limit and an unreadable reset time for none', async () => {
    const deps = setup()

    await limitNext(deps)
    const { body } = await requestJson<ChecksResponse>(deps.app, '/api/checks')

    expect(body.pause).toMatchObject({ limit: 'usage', estimated: true })
    expect(body.queued[0]).toMatchObject({ position: 1, limitReturns: 1 })
  })
})

describe('POST /api/checks/resume', () => {
  it('ends the pause and answers 204 also without one', async () => {
    const deps = setup()
    const id = await limitNext(deps)

    expect((await resume(deps)).status).toBe(204)
    expect((await requestJson<ChecksResponse>(deps.app, '/api/checks')).body.pause).toBeNull()
    expect(((await (await deps.send('/worker/claim')).json()) as WorkerClaim).checkId).toBe(id)
    expect((await resume(deps)).status).toBe(204)
  })

  it('carries the protection of every write and is gone while checks are off', async () => {
    const deps = setup()

    await limitNext(deps)
    expect((await deps.app.request('/api/checks/resume', { method: 'POST' })).status).toBe(415)
    expect(
      (
        await deps.app.request('/api/checks/resume', {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
        })
      ).status,
    ).toBe(403)
    expect((await deps.send('/worker/claim')).headers.get('retry-after')).not.toBeNull()

    const off = createApp(testAppDeps({ mcpEnabled: true }))

    expect((await requestJson(off, '/api/checks/resume', 'POST')).status).toBe(404)
  })
})

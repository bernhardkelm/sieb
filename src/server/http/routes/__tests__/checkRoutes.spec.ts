// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { McpInfoResponse } from '#core/mcpApiTypes.ts'
import type { CheckDetail, CheckHistoryResponse, ChecksResponse } from '#core/check.ts'
import type { CheckCreateResponse } from '#core/checkQueueing.ts'
import {
  checkFixture,
  insertEndedCheck,
  PUBLIC_URL,
  START,
} from '#server/checks/__tests__/checkFixtures.ts'
import { recordResult } from '#server/checks/recordResult.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'
import { requestJson, testAppDeps } from '#server/http/__tests__/appFixtures.ts'
import type { AppDeps } from '#server/http/createApp.ts'
import { createApp } from '#server/http/createApp.ts'

/**
 * Creates the main app with Auto-check on over a check fixture.
 * @param {Partial<AppDeps>} overrides - Dependencies to replace
 * @param {Parameters<typeof checkFixture>[0]} settings - Check settings to replace
 * @returns {ReturnType<typeof checkFixture> & { app: ReturnType<typeof createApp> }} - Fixture and app
 */
const setup = (
  overrides: Partial<AppDeps> = {},
  settings: Parameters<typeof checkFixture>[0] = {},
) => {
  const fixture = checkFixture(settings)
  const app = createApp(
    testAppDeps({
      db: fixture.db,
      mcpEnabled: true,
      publicUrl: PUBLIC_URL,
      checks: fixture.context,
      ...overrides,
    }),
  )

  return { ...fixture, app }
}

describe('GET /api/checks', () => {
  it('answers the running check, the queue in order and the newest ended checks', async () => {
    const { app, context, findings } = setup()

    await requestJson(app, '/api/checks', 'POST', { findingIds: [findings.nginx, findings.redis] })
    const id = claimForWorker(context)?.checkId ?? 0
    const response = await app.request('/api/checks')
    const body = (await response.json()) as ChecksResponse

    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(body).toMatchObject({ enabled: true, workerOnline: false, recent: [] })
    expect(body.concurrency).toBe(1)
    expect(body.running).toMatchObject([
      { id, state: 'running', phase: 'preparing', position: null, workerReturns: 0 },
    ])
    expect(body.queued.map((check) => [check.findingId, check.position])).toEqual([
      [findings.redis, 1],
    ])

    recordResult(context, id, {
      status: 'done',
      error: null,
      durationMs: 5,
      attempt: 1,
      usage: null,
      reply: null,
    })

    const after = (await requestJson<ChecksResponse>(app, '/api/checks')).body

    expect(after.running).toEqual([])
    expect(after.recent.map((check) => [check.id, check.state, check.phase])).toEqual([
      [id, 'done', null],
    ])
  })

  it('answers every running check and how many may run at once', async () => {
    const { app, context, findings } = setup({}, { concurrency: 2 })

    await requestJson(app, '/api/checks', 'POST', { findingIds: [findings.nginx, findings.redis] })
    const ids = [claimForWorker(context)?.checkId, claimForWorker(context)?.checkId]
    const { body } = await requestJson<ChecksResponse>(app, '/api/checks')

    expect(body).toMatchObject({ concurrency: 2, queued: [] })
    expect(body.running.map((check) => [check.id, check.findingId, check.position])).toEqual([
      [ids[0], findings.nginx, null],
      [ids[1], findings.redis, null],
    ])
  })

  it('lists at most 50 ended checks, newest first', async () => {
    const { app, context, findings, advance } = setup()

    for (let round = 0; round < 52; round += 1) {
      await requestJson(app, '/api/checks', 'POST', { findingIds: [findings.nginx] })
      const id = claimForWorker(context)?.checkId ?? 0

      advance(1000)
      recordResult(context, id, {
        status: 'done',
        error: null,
        durationMs: 1,
        attempt: 1,
        usage: null,
        reply: null,
      })
    }

    const { recent } = (await requestJson<ChecksResponse>(app, '/api/checks')).body

    expect(recent).toHaveLength(50)
    expect(recent[0]?.id).toBe(52)
    expect(recent[49]?.id).toBe(3)
  })
})

describe('GET /api/checks poll payload', () => {
  it('leaves out replies, usage, its totals and images and names the retention', async () => {
    const { app, db } = setup()

    insertEndedCheck(db, { reply: 'A long reply' })

    const { body } = await requestJson<ChecksResponse>(app, '/api/checks')

    expect(body.retentionDays).toBe(180)
    expect(body).not.toHaveProperty('usage')
    expect(JSON.stringify(body)).not.toContain('A long reply')
    expect(Object.keys(body.recent[0] ?? {})).not.toEqual(
      expect.arrayContaining(['usage', 'pulledImages', 'source']),
    )
  })
})

describe('GET /api/checks/history', () => {
  it('pages through every ended check, newest first, also within one millisecond', async () => {
    const { app, db, context, findings } = setup()
    const ids = Array.from({ length: 520 }, (_, index) =>
      insertEndedCheck(db, { finishedAt: new Date(START.getTime() - Math.floor(index / 3)) }),
    )

    await requestJson(app, '/api/checks', 'POST', { findingIds: [findings.redis] })
    claimForWorker(context)

    const seen: number[] = []
    const sizes: number[] = []
    let next: string | null = null

    do {
      const query: string = next === null ? '' : `?before=${encodeURIComponent(next)}`
      const page = await requestJson<CheckHistoryResponse>(app, `/api/checks/history${query}`)

      seen.push(...page.body.checks.map((check) => check.id))
      sizes.push(page.body.checks.length)
      next = page.body.next
    } while (next !== null)

    expect(sizes).toEqual([250, 250, 20])
    expect(new Set(seen).size).toBe(520)
    expect([...seen].sort((a, b) => a - b)).toEqual(ids)
    expect(seen.slice(0, 3)).toEqual([3, 2, 1])
  })

  it('answers rows without reply and refuses a malformed cursor', async () => {
    const { app, db } = setup()

    insertEndedCheck(db, { reply: 'A long reply' })

    const response = await app.request('/api/checks/history')

    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.text()).not.toContain('A long reply')
    expect(await requestJson(app, '/api/checks/history?before=1%20OR%201')).toEqual({
      status: 400,
      body: { error: 'validation', errors: [{ field: 'before', code: 'invalid' }] },
    })
  })
})

describe('GET /api/checks/:id', () => {
  it('answers a queued, a running and an ended check with everything stored', async () => {
    const { app, context, findings } = setup()

    await requestJson(app, '/api/checks', 'POST', { findingIds: [findings.nginx, findings.redis] })
    const id = claimForWorker(context)?.checkId ?? 0

    expect((await requestJson<CheckDetail>(app, `/api/checks/${id}`)).body).toMatchObject({
      state: 'running',
      phase: 'preparing',
      reply: null,
      pulledImages: [],
    })
    expect((await requestJson<CheckDetail>(app, `/api/checks/${id + 1}`)).body).toMatchObject({
      state: 'queued',
      position: 1,
      latest: true,
    })

    recordResult(context, id, {
      status: 'done',
      error: null,
      durationMs: 5,
      attempt: 1,
      usage: null,
      reply: '<b>not affected</b>',
    })

    expect((await requestJson<CheckDetail>(app, `/api/checks/${id}`)).body).toMatchObject({
      state: 'done',
      phase: null,
      durationMs: 5,
      latest: true,
      reply: '<b>not affected</b>',
      source: null,
      usage: null,
    })
  })

  it('answers 404 for unknown, deleted and malformed ids', async () => {
    const { app, db } = setup()
    const id = insertEndedCheck(db)

    db.exec('DELETE FROM checks')

    for (const path of [id, 9999, 'abc', '0', '-1']) {
      expect((await requestJson(app, `/api/checks/${path}`)).status).toBe(404)
    }
  })
})

describe('POST /api/checks', () => {
  it('queues findings for the acting user', async () => {
    const { app, findings } = setup()
    const { status, body } = await requestJson<CheckCreateResponse>(
      app,
      '/api/checks',
      'POST',
      { findingIds: [findings.nginx, findings.own, findings.nginx] },
      { 'X-authentik-username': 'alice' },
    )

    expect(status).toBe(200)
    expect(body.queued.map((check) => [check.findingId, check.requestedBy])).toEqual([
      [findings.nginx, 'alice'],
    ])
    expect(body.skipped).toEqual([{ findingId: findings.own, reason: 'visibility_unknown' }])
  })

  it('validates the finding ids', async () => {
    const { app } = setup()
    const bodies = [{}, { findingIds: [] }, { findingIds: [0] }, { findingIds: ['1'] }]

    for (const body of bodies) {
      expect((await requestJson(app, '/api/checks', 'POST', body)).status).toBe(400)
    }

    const tooMany = Array.from({ length: 101 }, (_, index) => index + 1)

    expect((await requestJson(app, '/api/checks', 'POST', { findingIds: tooMany })).body).toEqual({
      error: 'validation',
      errors: [{ field: 'findingIds', code: 'too_many' }],
    })
  })

  it('needs an acting user and a JSON write', async () => {
    const { app, findings } = setup({ devUser: null })
    const plain = await app.request('/api/checks', {
      method: 'POST',
      body: JSON.stringify({ findingIds: [findings.nginx] }),
    })

    expect(plain.status).toBe(415)
    expect((await requestJson(app, '/api/checks', 'POST', { findingIds: [1] })).status).toBe(401)
    expect((await requestJson(app, '/api/checks/1', 'DELETE')).status).toBe(401)
  })
})

describe('DELETE /api/checks/:id', () => {
  it('cancels queued checks and refuses ended and unknown ones', async () => {
    const { app, findings } = setup()
    const { body } = await requestJson<CheckCreateResponse>(app, '/api/checks', 'POST', {
      findingIds: [findings.nginx],
    })
    const path = `/api/checks/${body.queued[0]?.id}`

    expect(
      (
        await app.request(path, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
        })
      ).status,
    ).toBe(204)
    expect(await requestJson(app, path, 'DELETE')).toEqual({
      status: 409,
      body: { error: 'check_finished' },
    })
    expect((await requestJson(app, '/api/checks/9999', 'DELETE')).status).toBe(404)
    expect((await requestJson(app, '/api/checks/abc', 'DELETE')).status).toBe(404)
  })
})

describe('Auto-check switched off', () => {
  it('answers an empty overview and refuses writes with checks_disabled', async () => {
    const app = createApp(testAppDeps({ mcpEnabled: true }))

    expect((await requestJson<ChecksResponse>(app, '/api/checks')).body).toEqual({
      enabled: false,
      workerOnline: false,
      pause: null,
      concurrency: 1,
      running: [],
      queued: [],
      recent: [],
      retentionDays: null,
    })
    expect(await requestJson(app, '/api/checks', 'POST', { findingIds: [1] })).toEqual({
      status: 404,
      body: { error: 'checks_disabled' },
    })
    expect((await requestJson(app, '/api/checks/1', 'DELETE')).status).toBe(404)

    for (const path of ['/api/checks/1', '/api/checks/history', '/api/checks/usage']) {
      expect(await requestJson(app, path)).toEqual({
        status: 404,
        body: { error: 'checks_disabled' },
      })
    }

    expect((await requestJson<McpInfoResponse>(app, '/api/mcp-info')).body.checksEnabled).toBe(
      false,
    )
  })

  it('reports checksEnabled in the MCP info when on', async () => {
    const { app } = setup()

    expect((await requestJson<McpInfoResponse>(app, '/api/mcp-info')).body.checksEnabled).toBe(true)
  })
})

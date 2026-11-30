// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { buildInitialModels, buildModelInput } from '#core/__tests__/modelInput.ts'
import type { CheckSettings, CheckSettingsChangesResponse } from '#core/checkSettings.ts'
import { DEFAULT_WEB_HOSTS } from '#core/webHosts/defaultWebHosts.ts'
import { checkFixture, PUBLIC_URL } from '#server/checks/__tests__/checkFixtures.ts'
import { cancelForUser, queueForUser } from '#server/checks/userCommands.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'
import { saveWebHostSettings } from '#server/db/saveWebHostSettings.ts'
import { testVault } from '#server/credentials/__tests__/credentialFixtures.ts'
import { requestJson, testAppDeps } from '#server/http/__tests__/appFixtures.ts'
import { createApp } from '#server/http/createApp.ts'
import { createWorkerApp } from '#server/http/workerApp.ts'

const ALICE = { 'X-authentik-username': 'alice' }
const BOB = { 'X-authentik-username': 'bob' }
const SECRET = 'worker-secret-0123456789abcdefghijklmnop'
const URL = '/api/check-settings'
const MODELS = buildInitialModels({ default: { model: 'sonnet', effort: 'max' } })
const HOSTS = { version: 0, source: 'sieb', disabled: ['quay.io'], own: ['docs.vendor.org'] }

/**
 * Creates the main app over a check fixture, without a fallback user.
 * @param {Parameters<typeof checkFixture>[0]} settings - Check settings
 * @returns {ReturnType<typeof checkFixture> & { app: ReturnType<typeof createApp> }} - Fixture and app
 */
const setup = (settings: Parameters<typeof checkFixture>[0] = {}) => {
  const fixture = checkFixture(settings)
  const app = createApp(
    testAppDeps({
      db: fixture.db,
      devUser: null,
      mcpEnabled: true,
      publicUrl: PUBLIC_URL,
      checks: fixture.context,
    }),
  )

  return { ...fixture, app }
}

describe('check settings routes', () => {
  it('answer the settings and store both groups with their changes', async () => {
    const { app, logs } = setup()
    const initial = await requestJson<CheckSettings>(app, URL, 'GET', undefined, ALICE)

    expect(initial).toMatchObject({
      status: 200,
      body: {
        models: buildInitialModels(),
        webHosts: { source: 'worker' },
        privateAccess: false,
      },
    })

    const models = await requestJson<CheckSettings>(app, `${URL}/models`, 'PUT', MODELS, ALICE)
    const hosts = await requestJson<CheckSettings>(app, `${URL}/web-hosts`, 'PUT', HOSTS, BOB)

    expect(models.body.models).toEqual({ ...MODELS, version: 2 })
    expect(hosts.body).toMatchObject({
      models: { version: 2 },
      webHosts: { version: 1, own: [{ host: 'docs.vendor.org', addedBy: 'bob' }] },
    })

    const log = await requestJson<CheckSettingsChangesResponse>(
      app,
      `${URL}/changes`,
      'GET',
      undefined,
      ALICE,
    )

    expect(log.body.changes.map(({ by, kind }) => `${by} ${kind}`)).toEqual([
      'bob host_disabled',
      'bob host_added',
      'bob hosts_source',
      'alice effort',
      'alice model',
      'sieb effort',
      'sieb effort',
      'sieb effort',
      'sieb model',
    ])
    expect(logs).toEqual([
      '[sieb] auto-check settings changed: by="alice" model=sonnet effort=max',
      '[sieb] auto-check settings changed: by="bob" hosts_source=sieb host_added=docs.vendor.org host_disabled=quay.io',
    ])
  })

  it('store tiers and the escalation, and log who changed which tier', async () => {
    const { app, logs } = setup()
    const input = buildModelInput({
      choices: { ...buildInitialModels().choices, rest: { model: 'sonnet', effort: 'medium' } },
      escalation: { enabled: false },
    })
    const saved = await requestJson<CheckSettings>(app, `${URL}/models`, 'PUT', input, ALICE)

    expect(saved.body.models).toEqual({ ...input, version: 2 })

    const back = { ...buildInitialModels(), version: 2 }

    await requestJson(app, `${URL}/models`, 'PUT', back, BOB)
    expect(logs).toEqual([
      '[sieb] auto-check settings changed: by="alice" model[rest]=sonnet escalation=off',
      '[sieb] auto-check settings changed: by="bob" model[rest]=inherits escalation=on',
    ])
  })

  it('refuse a save from a page opened before the initial default was stored', async () => {
    const { app } = setup()
    const stale = buildModelInput({ version: 0, choices: { default: { model: 'haiku' } } })

    expect(await requestJson(app, `${URL}/models`, 'PUT', stale, ALICE)).toEqual({
      status: 409,
      body: { error: 'settings_changed' },
    })
    expect(
      (await requestJson<CheckSettings>(app, URL, 'GET', undefined, ALICE)).body.models.choices
        .default,
    ).toEqual({ model: 'opus', effort: 'high' })
  })

  it('clear everything, the worker decides from then on', async () => {
    const { app, logs } = setup()
    const cleared = await requestJson<CheckSettings>(
      app,
      `${URL}/models`,
      'PUT',
      buildModelInput(),
      ALICE,
    )

    expect(cleared.body.models).toEqual(buildModelInput({ version: 2 }))
    expect(logs).toEqual([
      '[sieb] auto-check settings changed: by="alice" model=worker effort=worker effort[kev]=inherits effort[rest]=inherits',
    ])
  })

  it('refuse a save that leaves a tier or the escalation out and store nothing', async () => {
    const { app } = setup()
    const { escalation, ...rest } = MODELS
    const { kev, ...choices } = MODELS.choices

    expect(
      await requestJson(app, `${URL}/models`, 'PUT', { ...rest, choices, escalation }, ALICE),
    ).toMatchObject({
      status: 400,
      body: { errors: [{ field: 'choices.kev.model' }, { field: 'choices.kev.effort' }] },
    })
    expect(kev).toEqual({ model: null, effort: 'xhigh' })
    expect((await requestJson(app, `${URL}/models`, 'PUT', rest, ALICE)).status).toBe(400)
    expect(
      (await requestJson<CheckSettings>(app, URL, 'GET', undefined, ALICE)).body.models.version,
    ).toBe(1)
  })

  it('refuse a save over a newer one with 409 and keep the newer one', async () => {
    const { app } = setup()

    await requestJson(app, `${URL}/web-hosts`, 'PUT', HOSTS, ALICE)
    await requestJson(app, `${URL}/models`, 'PUT', MODELS, ALICE)

    for (const [path, body] of [
      ['web-hosts', { ...HOSTS, own: [] }],
      ['models', buildModelInput()],
    ] as const) {
      expect(await requestJson(app, `${URL}/${path}`, 'PUT', body, BOB)).toEqual({
        status: 409,
        body: { error: 'settings_changed' },
      })
    }

    const { body } = await requestJson<CheckSettings>(app, URL, 'GET', undefined, BOB)

    expect(body.models.choices.default.model).toBe('sonnet')
    expect(body.webHosts.own).toHaveLength(1)
  })

  it.each([
    ['10.0.0.1', 'ip_address'],
    ['0x7f.1', 'ip_address'],
    ['sieb.sieb.svc.cluster.local', 'internal_name'],
    ['https://evil.org', 'scheme'],
    ['evil.org:8443', 'port'],
    ['user@evil.org', 'userinfo'],
    ['*.com', 'wildcard_too_broad'],
    ['xn--80ak6aa92e.com', 'punycode'],
    ['a.org),bash(x', 'invalid'],
  ])('refuse %s and store nothing', async (host, code) => {
    const { app } = setup()
    const body = { ...HOSTS, own: ['ok.vendor.org', host] }

    expect(await requestJson(app, `${URL}/web-hosts`, 'PUT', body, ALICE)).toEqual({
      status: 400,
      body: { error: 'validation', errors: [{ field: 'own.1', code }] },
    })
    expect(
      (await requestJson<CheckSettings>(app, URL, 'GET', undefined, ALICE)).body.webHosts,
    ).toMatchObject({ version: 0, source: 'worker', own: [] })
  })

  it('ask for a confirmation of an own host while private access is on', async () => {
    const { app } = setup({ vault: testVault(), fetcherSecret: 'fetcher-secret-0123456789abcdef' })

    expect(
      (await requestJson<CheckSettings>(app, URL, 'GET', undefined, ALICE)).body.privateAccess,
    ).toBe(true)
    expect(await requestJson(app, `${URL}/web-hosts`, 'PUT', HOSTS, ALICE)).toEqual({
      status: 409,
      body: { error: 'private_access_confirm_required' },
    })
    expect(
      (await requestJson(app, `${URL}/web-hosts`, 'PUT', { ...HOSTS, confirmPrivate: true }, ALICE))
        .status,
    ).toBe(200)
  })

  it('leave own hosts out of the claim that were saved before private access was on', async () => {
    const { app, db, context, findings } = setup({
      vault: testVault(),
      fetcherSecret: 'fetcher-secret-0123456789abcdef',
    })

    saveWebHostSettings(
      db,
      { version: 0, source: 'sieb', disabled: [], own: ['docs.vendor.org'] },
      { actor: 'alice', privateAccess: false, now: context.clock() },
    )
    queueForUser(context, 'alice', [findings.nginx, findings.redis])

    const { webHosts } = (await requestJson<CheckSettings>(app, URL, 'GET', undefined, ALICE)).body
    const first = claimForWorker(context)!

    expect(webHosts.own).toMatchObject([{ host: 'docs.vendor.org', confirmed: false }])
    expect(first.settings?.webHosts).toEqual(DEFAULT_WEB_HOSTS)

    const confirmed = await requestJson<CheckSettings>(
      app,
      `${URL}/web-hosts`,
      'PUT',
      { version: 1, source: 'sieb', disabled: [], own: ['docs.vendor.org'], confirmPrivate: true },
      BOB,
    )

    expect(confirmed.body.webHosts.own).toMatchObject([{ confirmed: true }])
    cancelForUser(context, 'alice', first.checkId)
    expect(claimForWorker(context)?.settings?.webHosts).toEqual([
      ...DEFAULT_WEB_HOSTS,
      'docs.vendor.org',
    ])
  })

  it('refuse a malformed cursor and body', async () => {
    const { app } = setup()

    expect(
      (await requestJson(app, `${URL}/changes?before=x`, 'GET', undefined, ALICE)).status,
    ).toBe(400)
    expect((await requestJson(app, `${URL}/models`, 'PUT', [], ALICE)).body).toEqual({
      error: 'validation',
      errors: [{ field: null, code: 'invalid_body' }],
    })
  })

  it('answer 404 checks_disabled while Auto-check is off', async () => {
    const app = createApp(testAppDeps({ devUser: null }))

    for (const [path, method] of [
      ['', 'GET'],
      ['/changes', 'GET'],
      ['/models', 'PUT'],
      ['/web-hosts', 'PUT'],
    ] as const) {
      const body = method === 'PUT' ? {} : undefined

      expect(await requestJson(app, `${URL}${path}`, method, body, ALICE)).toEqual({
        status: 404,
        body: { error: 'checks_disabled' },
      })
    }
  })
})

describe('authorisation of the check settings', () => {
  const requests = [
    ['', 'GET', undefined],
    ['/changes', 'GET', undefined],
    ['/models', 'PUT', MODELS],
    ['/web-hosts', 'PUT', HOSTS],
  ] as const

  it('refuses anonymous reads and writes', async () => {
    const { app } = setup()

    for (const [path, method, body] of requests) {
      expect((await requestJson(app, `${URL}${path}`, method, body)).status).toBe(401)
    }
  })

  it('refuses cross-site writes and writes that are no JSON', async () => {
    const { app } = setup()
    const foreign = { ...ALICE, Origin: 'https://evil.org' }

    expect((await requestJson(app, `${URL}/models`, 'PUT', MODELS, foreign)).status).toBe(403)
    expect(
      (
        await requestJson(app, `${URL}/models`, 'PUT', MODELS, {
          ...ALICE,
          'Sec-Fetch-Site': 'cross-site',
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await app.request(`${URL}/models`, {
          method: 'PUT',
          headers: { ...ALICE, 'Content-Type': 'text/plain' },
          body: JSON.stringify(MODELS),
        })
      ).status,
    ).toBe(415)
  })

  it('refuses check tokens, personal tokens and the worker secret', async () => {
    const { app, context, findings } = setup()

    queueForUser(context, 'alice', [findings.nginx])
    const checkToken = claimForWorker(context)?.token ?? ''
    const created = await requestJson<{ secret: string }>(
      app,
      '/api/tokens',
      'POST',
      { name: 'laptop', scope: 'propose', expiresAt: '2026-08-01T00:00:00.000Z' },
      ALICE,
    )

    expect(checkToken).not.toBe('')
    expect(created.body.secret).toEqual(expect.any(String))

    for (const token of [checkToken, created.body.secret, SECRET]) {
      for (const [path, method, body] of requests) {
        const headers = { Authorization: `Bearer ${token}` }

        expect((await requestJson(app, `${URL}${path}`, method, body, headers)).status).toBe(401)
      }
    }
  })

  it('serves nothing of it on the worker listener', async () => {
    const { context } = setup()
    const worker = createWorkerApp({ context, secret: SECRET, log: () => {} })
    const headers = { Authorization: `Bearer ${SECRET}` }

    for (const [path, method, body] of requests) {
      for (const base of [URL, '/worker/check-settings']) {
        expect((await requestJson(worker, `${base}${path}`, method, body, headers)).status).toBe(
          404,
        )
      }
    }
  })
})

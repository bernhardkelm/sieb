// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  PREPARE_BODY,
  startEndpoint,
  type LocalEndpoint,
} from '#checker/fetcher/__tests__/localEndpoint.ts'
import type { FetcherServerDeps } from '#checker/fetcher/fetcherServer.ts'
import { createPrepareRoutes } from '#checker/fetcher/prepareRoutes.ts'

const RELEASE_BODY = { checkId: PREPARE_BODY.checkId }

let endpoint: LocalEndpoint | null = null

/**
 * Starts an endpoint whose releases wait until the test ends them.
 * @param {Partial<FetcherServerDeps>} deps - Further replacements
 * @returns {Promise<object>} - Endpoint, prepare and release mocks and the call that ends the releases
 */
const heldRelease = async (deps: Partial<FetcherServerDeps> = {}) => {
  const held = Promise.withResolvers<void>()
  const release = vi.fn<FetcherServerDeps['release']>(() => held.promise)
  const prepare = vi.fn<FetcherServerDeps['prepare']>(() => Promise.reject(new Error('no image')))

  endpoint = await startEndpoint({ prepare, release, stopMs: 200, ...deps })

  return { endpoint, prepare, release, end: held.resolve }
}

afterEach(async () => {
  await endpoint?.stop()
  endpoint = null
})

describe('a running release', () => {
  it('keeps the fetcher busy until it is over', async () => {
    const { endpoint: api, prepare, release, end } = await heldRelease()
    const released = api.post('/release', RELEASE_BODY)

    await vi.waitFor(() => expect(release).toHaveBeenCalledWith(7))
    expect((await api.post('/ready')).status).toBe(409)
    expect(await api.post('/prepare', PREPARE_BODY)).toEqual({
      status: 409,
      body: { error: 'busy with a release' },
    })
    expect(prepare).not.toHaveBeenCalled()

    end()
    expect((await released).status).toBe(204)
    expect((await api.post('/ready')).status).toBe(204)
    expect((await api.post('/prepare', PREPARE_BODY)).status).toBe(422)
    expect(prepare).toHaveBeenCalledOnce()
  })

  it('keeps it busy past the end of its request, and with two until both are over', async () => {
    const second = Promise.withResolvers<void>()
    const { endpoint: api, release, end } = await heldRelease()
    const caller = new AbortController()
    const given = api.post('/release', RELEASE_BODY, caller.signal)

    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce())
    release.mockImplementation(() => second.promise)
    const other = api.post('/release', RELEASE_BODY)

    await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(2))
    caller.abort()
    await expect(given).rejects.toThrow('aborted')
    second.resolve()
    expect((await other).status).toBe(204)
    expect((await api.post('/ready')).status).toBe(409)
    expect((await api.post('/prepare', PREPARE_BODY)).status).toBe(409)

    end()
    await vi.waitFor(async () => expect((await api.post('/ready')).status).toBe(204))
  })

  it('that fails leaves the fetcher ready', async () => {
    const { endpoint: api } = await heldRelease({ release: () => Promise.reject(new Error('EIO')) })

    expect((await api.post('/release', RELEASE_BODY)).status).toBe(500)
    expect((await api.post('/ready')).status).toBe(204)
  })
})

describe('createPrepareRoutes', () => {
  it('is not ready once it stops, with nothing under way', async () => {
    const routes = createPrepareRoutes({
      prepare: () => Promise.reject(new Error('no image')),
      release: async () => undefined,
      log: () => undefined,
    })

    expect(routes.ready()).toBe(true)
    const stopped = routes.stop()

    expect(routes.ready()).toBe(false)
    await stopped
    expect(routes.ready()).toBe(false)
  })
})

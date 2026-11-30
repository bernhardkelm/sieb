// @vitest-environment node
import { once } from 'node:events'
import { connect, type AddressInfo } from 'node:net'
import { text } from 'node:stream/consumers'

import { describe, expect, it, vi } from 'vitest'

import { LOCAL_SECRET } from '#checker/fetcher/__tests__/fetchFixtures.ts'
import { PREPARE_BODY, startEndpoint } from '#checker/fetcher/__tests__/localEndpoint.ts'
import type { FetcherServerDeps } from '#checker/fetcher/fetcherServer.ts'
import { waitForFetcher } from '#checker/prepare/waitForFetcher.ts'
import { wait } from '#checker/wait.ts'

const POLL_MS = 10
const PROMPT_MS = 2000

/**
 * Creates a preparation that runs until its signal fires.
 * @returns {FetcherServerDeps['prepare']} - Prepare mock
 */
const heldPrepare = () =>
  vi.fn<FetcherServerDeps['prepare']>(
    (_request, signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('stopped')))
      }),
  )

describe('a stop of the local endpoint', () => {
  it('answers the preparation and closes the connection a checker keeps asking on', async () => {
    const prepare = heldPrepare()
    const endpoint = await startEndpoint({ prepare })
    const closed = once(endpoint.server, 'close')
    const checker = new AbortController()
    const logs: string[] = []
    const answer = endpoint.post('/prepare', PREPARE_BODY)

    await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce())
    const started = Date.now()
    const stopped = endpoint.stop()

    expect(await answer).toEqual({
      status: 422,
      body: { error: 'the fetcher stopped', pulled: [], stopped: true },
    })
    const polling = waitForFetcher(
      { url: endpoint.url, secret: LOCAL_SECRET },
      checker.signal,
      () => wait(POLL_MS, checker.signal),
      (line) => logs.push(line),
    )

    await Promise.all([stopped, closed])
    expect(Date.now() - started).toBeLessThan(PROMPT_MS)
    checker.abort()
    await polling
    expect(logs).toHaveLength(1)
  })

  it('closes the connection of a checker that polls while something else still ends', async () => {
    const held = Promise.withResolvers<void>()
    const release = vi.fn<FetcherServerDeps['release']>(() => held.promise)
    const endpoint = await startEndpoint({ release })
    const released = endpoint.post('/release', { checkId: 7 })
    const answers: number[] = []

    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce())
    let stopped: Promise<void> | null = null
    const polling = (async () => {
      for (;;) {
        answers.push((await endpoint.post('/ready')).status)
        stopped ??= endpoint.stop()
      }
    })()

    await expect(polling).rejects.toThrow(/ECONNREFUSED|ECONNRESET|socket hang up/)
    expect(answers.every((status) => status === 409)).toBe(true)
    held.resolve()
    expect((await released).status).toBe(204)
    await stopped
  })

  it('does not wait for a connection the checker keeps open without asking', async () => {
    const prepare = heldPrepare()
    const endpoint = await startEndpoint({ prepare })
    const answer = endpoint.post('/prepare', PREPARE_BODY)

    await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce())
    const started = Date.now()

    await endpoint.stop()
    expect(Date.now() - started).toBeLessThan(PROMPT_MS)
    expect((await answer).status).toBe(422)
  })

  it('answers a request that was arriving and closes its connection', async () => {
    const endpoint = await startEndpoint()
    const socket = connect((endpoint.server.address() as AddressInfo).port, '127.0.0.1')
    const accepted = once(endpoint.server, 'connection')

    socket.write(`POST /ready HTTP/1.1\r\nHost: fetcher\r\n`)
    await accepted
    await wait(50, new AbortController().signal)
    const started = Date.now()
    const stopped = endpoint.stop()

    socket.write(`Authorization: Bearer ${LOCAL_SECRET}\r\nContent-Length: 2\r\n\r\n{}`)
    const answer = await text(socket)

    await stopped
    expect(answer).toMatch(/^HTTP\/1\.1 409 /)
    expect(Date.now() - started).toBeLessThan(PROMPT_MS)
  })

  it('lets a release end whose request is gone', async () => {
    const held = Promise.withResolvers<void>()
    const release = vi.fn<FetcherServerDeps['release']>(() => held.promise)
    const endpoint = await startEndpoint({ release })
    const caller = new AbortController()
    const given = endpoint.post('/release', { checkId: 7 }, caller.signal)
    let over = false

    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce())
    caller.abort()
    await expect(given).rejects.toThrow('aborted')
    const stopped = endpoint.stop().then(() => (over = true))

    await wait(50, new AbortController().signal)
    expect(over).toBe(false)
    held.resolve()
    await stopped
  })

  it('cuts off what does not end in time', async () => {
    const release = vi.fn<FetcherServerDeps['release']>(() => new Promise(() => undefined))
    const endpoint = await startEndpoint({ release, stopMs: 100 })
    const closed = once(endpoint.server, 'close')
    const cut = endpoint.post('/release', { checkId: 7 }).catch((error: Error) => error.message)

    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce())
    const started = Date.now()

    await endpoint.stop()
    await closed
    expect(await cut).toBe('socket hang up')
    expect(Date.now() - started).toBeLessThan(PROMPT_MS)
  })
})

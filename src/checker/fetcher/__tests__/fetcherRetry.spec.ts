// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CheckFailure } from '#checker/CheckFailure.ts'
import { createFetcherApi, type FetcherApi } from '#checker/fetcher/fetcherApi.ts'
import { REQUEST_BUDGET_MS, type RequestContext } from '#checker/fetcher/retryRequest.ts'

const SECRET = 'fetcher-secret-value'
const LOGIN = 'registry-login-value'
const BODY = { imageRef: 'ghcr.io/acme/app', sourceLabel: null, revisionLabel: null }
const SKIP = { skip: 'no_repository' }

type Answer = (signal: AbortSignal | null | undefined) => Promise<Response>

/**
 * Returns an answer with a status, its body names a login that must not reach the log.
 * @param {number} code - HTTP status
 * @returns {Answer} - Answer
 */
const status =
  (code: number): Answer =>
  async () =>
    Response.json({ error: LOGIN }, { status: code })

const ok: Answer = async () => Response.json(SKIP)
const down: Answer = () => Promise.reject(new TypeError('fetch failed'))
const hanging: Answer = (signal) =>
  new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason as Error))
  })

describe('fetcher requests to sieb', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  /**
   * Starts a request of check 7.
   * @param {Answer[]} answers - Answers of the first attempts
   * @param {Answer} rest - Answer of every later attempt
   * @param {object} options - Call and time left
   * @param {(api: FetcherApi, context: RequestContext) => Promise<unknown>} [options.call] - Request, source by default
   * @param {number} [options.remainingMs] - Time left of the check
   * @returns {object} - Outcome once known, attempt times, log lines and the abort of the preparation
   */
  const start = (
    answers: Answer[],
    rest: Answer,
    options: {
      call?: (api: FetcherApi, context: RequestContext) => Promise<unknown>
      remainingMs?: number
    } = {},
  ) => {
    const started = Date.now()
    const abort = new AbortController()
    const attempts: number[] = []
    const lines: string[] = []
    const state: { value?: unknown; error?: unknown; endedAt?: number } = {}
    const api = createFetcherApi({
      baseUrl: 'http://sieb:3101',
      secret: SECRET,
      fetch: (_input, init) => {
        attempts.push(Date.now() - started)

        return (answers.shift() ?? rest)(init?.signal)
      },
    })
    const context: RequestContext = {
      signal: abort.signal,
      remainingMs: () => options.remainingMs ?? 900_000,
      log: (line) => lines.push(line),
    }
    const call = options.call ?? ((client) => client.source(7, BODY, context))

    void call(api, context)
      .then((value) => (state.value = value))
      .catch((error: unknown) => (state.error = error))
      .finally(() => (state.endedAt = Date.now() - started))

    return { state, attempts, lines, abort }
  }

  it('recovers after network errors, timeouts, rate limits and server errors', async () => {
    const answers = [down, status(408), status(429), status(500), status(503)]
    const { state, attempts, lines } = start(answers, ok)

    await vi.advanceTimersByTimeAsync(21_000)
    expect(state).toEqual({ value: SKIP, endedAt: 21_000 })
    expect(attempts).toEqual([0, 2000, 6000, 11_000, 16_000, 21_000])
    expect(lines).toEqual(['[sieb-fetcher] check 7: source request failed: fetch failed, retrying'])
    expect(lines.join()).not.toMatch(new RegExp(`${SECRET}|${LOGIN}`, 'u'))
  })

  it('recovers an answer whose body breaks off', async () => {
    const cut: Answer = async () =>
      new Response(new ReadableStream({ pull: (stream) => stream.error(new Error('terminated')) }))
    const { state } = start([cut], ok)

    await vi.advanceTimersByTimeAsync(2000)
    expect(state.value).toEqual(SKIP)
  })

  it('gives up after the budget with the text of the last answer', async () => {
    const refused = start([], status(503), {
      call: (api, context) => api.access(7, context),
    })
    const cut = start([down], hanging)

    await vi.advanceTimersByTimeAsync(REQUEST_BUDGET_MS - 1)
    expect(refused.state).toEqual({})
    await vi.advanceTimersByTimeAsync(1)
    expect(refused.state).toEqual({
      error: new CheckFailure('registry access request failed: sieb answered 503'),
      endedAt: REQUEST_BUDGET_MS,
    })
    expect(refused.lines).toHaveLength(1)
    expect(cut.state).toEqual({
      error: new CheckFailure('source request failed: fetch failed'),
      endedAt: REQUEST_BUDGET_MS,
    })
  })

  it('never passes the time left of the check', async () => {
    const waiting = start([], down, { remainingMs: 7000 })
    const inFlight = start([], hanging, { remainingMs: 7000 })
    const over = start([], hanging, { remainingMs: -5 })

    await vi.advanceTimersByTimeAsync(7000)
    expect(waiting.state.endedAt).toBe(7000)
    expect(inFlight.state).toEqual({
      error: new CheckFailure('source request failed: The operation was aborted due to timeout'),
      endedAt: 7000,
    })
    expect(inFlight.lines).toEqual([])
    expect(over.state.endedAt).toBeLessThanOrEqual(1)
  })

  it('never repeats a final status or an invalid body', async () => {
    const invalid: Answer = async () => new Response('<html>')
    const unknown: Answer = async () => Response.json({ skip: 'nope' })

    for (const answer of [...[400, 401, 403, 404, 409].map(status), invalid, unknown]) {
      const { state, attempts, lines } = start([answer], ok)

      await vi.advanceTimersByTimeAsync(0)
      expect(state.error).toBeInstanceOf(CheckFailure)
      expect(attempts).toHaveLength(1)
      expect(lines).toEqual([])
    }
  })

  it('ends at once with the preparation, while waiting and with a request in flight', async () => {
    const waiting = start([], down)
    const inFlight = start([], hanging)

    await vi.advanceTimersByTimeAsync(1000)
    waiting.abort.abort('the fetcher stopped')
    inFlight.abort.abort('the checker closed the request')
    await vi.advanceTimersByTimeAsync(0)

    for (const { state, attempts } of [waiting, inFlight]) {
      expect(state.error).toBeInstanceOf(CheckFailure)
      expect(state.endedAt).toBe(1000)
      expect(attempts).toHaveLength(1)
    }

    await vi.advanceTimersByTimeAsync(REQUEST_BUDGET_MS)
    expect(waiting.attempts).toHaveLength(1)
    expect(inFlight.lines).toEqual([])
  })
})

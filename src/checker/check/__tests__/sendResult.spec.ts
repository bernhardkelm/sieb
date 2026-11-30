// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { WorkerResult } from '#core/workerProtocol.ts'
import { WorkerApiError, type WorkerApi } from '#checker/api/workerApi.ts'
import { RESULT_AFTER_STOP_MS, RESULT_BUDGET_MS, sendResult } from '#checker/check/sendResult.ts'
import { delayedSignal } from '#checker/delayedSignal.ts'

const RESULT: WorkerResult = {
  status: 'done',
  error: null,
  durationMs: 1,
  attempt: 1,
  usage: null,
  reply: null,
}

type Answer = (signal: AbortSignal | undefined) => Promise<void>

/**
 * Returns a result call that fails with an error.
 * @param {unknown} error - Error
 * @returns {Answer} - Result call
 */
const failing = (error: unknown) => (): Promise<void> => Promise.reject(error)

/**
 * Hangs like a request nobody answers, until its signal fires.
 * @param {AbortSignal | undefined} signal - Signal of the request
 * @returns {Promise<void>} - Rejects with the signal
 */
const hanging: Answer = (signal) =>
  new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => reject(new Error('aborted')))
  })

describe('sendResult', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  /**
   * Starts sending the result.
   * @param {Answer[]} answers - Answers of the first calls
   * @param {Answer} rest - Answer of every later call
   * @returns {object} - Outcome once known, its time, the attempts, log lines and the two signals
   */
  const send = (answers: Answer[], rest: Answer) => {
    const started = Date.now()
    const stop = new AbortController()
    const closed = new AbortController()
    const lines: string[] = []
    const attempts: { at: number; body: WorkerResult }[] = []
    const api: WorkerApi = {
      claim: vi.fn<WorkerApi['claim']>(),
      heartbeat: vi.fn<WorkerApi['heartbeat']>(),
      result: (_checkId, body, signal) => {
        attempts.push({ at: Date.now() - started, body })

        return (answers.shift() ?? rest)(signal)
      },
    }
    const state: { delivered: boolean | null; endedAt: number | null } = {
      delivered: null,
      endedAt: null,
    }
    const reportEnd = delayedSignal(stop.signal, RESULT_AFTER_STOP_MS).signal
    const deps = { api, log: (line: string) => lines.push(line), reportEnd, closed: closed.signal }

    void sendResult(deps, 7, RESULT).then((delivered) => {
      state.delivered = delivered
      state.endedAt = Date.now() - started
    })

    return { state, attempts, lines, stop, closed }
  }

  const accepted: Answer = async () => undefined
  const down = failing(new TypeError('fetch failed'))

  it('retries network errors, timeouts, rate limits and server errors', async () => {
    for (const error of [
      new TypeError('fetch failed'),
      ...[408, 429, 500, 503].map((status) => new WorkerApiError('/r', status)),
    ]) {
      const { state, attempts } = send([failing(error)], accepted)

      await vi.advanceTimersByTimeAsync(2000)
      expect(state.delivered).toBe(true)
      expect(attempts.map(({ at }) => at)).toEqual([0, 2000])
      expect(attempts.map(({ body }) => body.attempt)).toEqual([1, 1])
    }
  })

  it('gives up at once on other client errors', async () => {
    for (const status of [400, 401, 404, 413]) {
      const { state, attempts, lines } = send([failing(new WorkerApiError('/r', status))], accepted)

      await vi.advanceTimersByTimeAsync(0)
      expect(state.delivered).toBe(false)
      expect(attempts).toHaveLength(1)
      expect(lines).toEqual([
        `[sieb-checker] result of check 7 failed (1): /r answered ${status}, giving up`,
      ])
    }
  })

  it('outlasts a restart of sieb and gives up after two minutes', async () => {
    const restarted = send(
      Array.from({ length: 20 }, () => down),
      accepted,
    )

    await vi.advanceTimersByTimeAsync(100_000)
    expect(restarted.state.delivered).toBe(true)

    const { state, attempts, lines } = send([], down)

    await vi.advanceTimersByTimeAsync(RESULT_BUDGET_MS - 1)
    expect(state.delivered).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect(state).toEqual({ delivered: false, endedAt: RESULT_BUDGET_MS })
    expect(attempts.at(-1)?.at).toBeGreaterThan(RESULT_BUDGET_MS - 6000)
    expect(lines.at(-1)).toBe('[sieb-checker] result of check 7 not sent in time, giving up')
  })

  it('cuts a hanging attempt at the end of the budget', async () => {
    const { state, attempts } = send([], hanging)

    await vi.advanceTimersByTimeAsync(RESULT_BUDGET_MS)
    expect(state).toEqual({ delivered: false, endedAt: RESULT_BUDGET_MS })
    expect(attempts).toHaveLength(1)
  })

  it('sends for 45 seconds after a stop, shorter when the stop was before', async () => {
    const during = send([], down)

    await vi.advanceTimersByTimeAsync(30_000)
    during.stop.abort('worker stopped')
    await vi.advanceTimersByTimeAsync(RESULT_AFTER_STOP_MS)
    expect(during.state).toEqual({ delivered: false, endedAt: 30_000 + RESULT_AFTER_STOP_MS })

    const before = new AbortController()
    const reportEnd = delayedSignal(before.signal, RESULT_AFTER_STOP_MS).signal

    before.abort('worker stopped')
    await vi.advanceTimersByTimeAsync(15_000)

    const sentAt = Date.now()
    const result = vi.fn<WorkerApi['result']>((_checkId, _body, signal) => hanging(signal))
    const deps = {
      api: {
        claim: vi.fn<WorkerApi['claim']>(),
        heartbeat: vi.fn<WorkerApi['heartbeat']>(),
        result,
      },
      log: () => undefined,
      reportEnd,
      closed: new AbortController().signal,
    }
    const sending = sendResult(deps, 7, RESULT)

    await vi.advanceTimersByTimeAsync(RESULT_AFTER_STOP_MS - 15_000)
    expect(await sending).toBe(false)
    expect(Date.now() - sentAt).toBe(RESULT_AFTER_STOP_MS - 15_000)
  })

  it('never extends the budget by a late stop', async () => {
    const { state, stop } = send([], down)

    await vi.advanceTimersByTimeAsync(RESULT_BUDGET_MS - 10_000)
    stop.abort('worker stopped')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(state.endedAt).toBe(RESULT_BUDGET_MS)
  })

  it('stops retrying once a heartbeat was refused, like a 409 to the result', async () => {
    const { state, attempts, closed, lines } = send([], down)

    await vi.advanceTimersByTimeAsync(1000)
    closed.abort('cancelled or timed out in sieb')
    await vi.advanceTimersByTimeAsync(0)
    expect(state).toEqual({ delivered: true, endedAt: 1000 })
    expect(attempts).toHaveLength(1)
    expect(lines.at(-1)).toBe(
      '[sieb-checker] check 7 is closed in sieb, its result is not sent again',
    )
  })

  it('lets an attempt in flight finish when a heartbeat was refused', async () => {
    const slow: Answer = () => new Promise((resolve) => setTimeout(resolve, 5000))
    const { state, closed } = send([slow], down)

    await vi.advanceTimersByTimeAsync(1000)
    closed.abort('cancelled or timed out in sieb')
    await vi.advanceTimersByTimeAsync(1000)
    expect(state.delivered).toBeNull()
    await vi.advanceTimersByTimeAsync(3000)
    expect(state).toEqual({ delivered: true, endedAt: 5000 })
  })
})

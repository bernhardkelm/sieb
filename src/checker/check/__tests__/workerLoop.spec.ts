// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

import type { WorkerClaim, WorkerResult } from '#core/workerProtocol.ts'
import { CLAIM } from '#checker/__tests__/checkFixtures.ts'
import { InvalidClaimError } from '#checker/api/parseClaim.ts'
import type { WorkerApi } from '#checker/api/workerApi.ts'
import type { FinishedRun } from '#checker/check/runCheck.ts'
import { nextBackoff, runWorkerLoop } from '#checker/check/workerLoop.ts'

const DONE: WorkerResult = {
  status: 'done',
  error: null,
  durationMs: 1000,
  attempt: 1,
  usage: null,
  reply: null,
}

const RELEASED: WorkerResult = { ...DONE, status: 'released' }

/**
 * Runs the loop over a scripted sequence of claim answers, stopping once the script is used up.
 * @param {(() => ReturnType<WorkerApi['claim']>)[]} answers - Claim answers in order
 * @param {FinishedRun} run - What every check ends with
 * @returns {Promise<object>} - Waits, checks, results, log lines and the order of claims and fetcher waits
 */
const runScripted = async (
  answers: (() => ReturnType<WorkerApi['claim']>)[],
  run: FinishedRun = { result: DONE, delivered: true, handBack: null },
) => {
  const stop = new AbortController()
  const sleeps: number[] = []
  const checks: WorkerClaim[] = []
  const results: unknown[] = []
  const logs: string[] = []
  const order: string[] = []
  let call = 0
  const api: WorkerApi = {
    claim: () => {
      const answer = answers[call++]

      order.push('claim')

      if (call >= answers.length) {
        stop.abort('done')
      }

      return answer ? answer() : Promise.resolve(null)
    },
    heartbeat: vi.fn<WorkerApi['heartbeat']>(),
    result: async (checkId, body) => {
      results.push([checkId, body])
    },
  }

  await runWorkerLoop({
    api,
    pollMs: 10_000,
    stopSignal: stop.signal,
    sleep: async (ms) => {
      sleeps.push(ms)
    },
    check: async (claim) => {
      checks.push(claim)

      return run
    },
    waitForFetcher: async () => {
      order.push('fetcher')
    },
    log: (line) => logs.push(line),
  })

  return { sleeps, checks, results, logs, order }
}

describe('runWorkerLoop', () => {
  it('runs claimed checks and waits one poll interval on an empty queue', async () => {
    const { sleeps, checks } = await runScripted([
      async () => CLAIM,
      async () => null,
      async () => ({ ...CLAIM, checkId: 8 }),
    ])

    expect(checks.map((claim) => claim.checkId)).toEqual([7, 8])
    expect(sleeps).toEqual([10_000])
  })

  it('backs off exponentially on errors and resets after a success', async () => {
    const fail = async (): Promise<never> => {
      throw new TypeError('fetch failed')
    }
    const { sleeps } = await runScripted([
      fail,
      fail,
      fail,
      async () => null,
      fail,
      async () => CLAIM,
    ])

    expect(sleeps).toEqual([10_000, 20_000, 40_000, 10_000, 10_000])
  })

  it('reports an invalid claim with a known id as failed', async () => {
    const invalid = async (): Promise<never> => {
      throw new InvalidClaimError('imageRef', 9, 3)
    }
    const { results, checks } = await runScripted([invalid, async () => CLAIM])

    expect(checks).toHaveLength(1)
    expect(results).toEqual([
      [
        9,
        expect.objectContaining({ status: 'failed', error: 'invalid claim: imageRef', attempt: 3 }),
      ],
    ])
  })

  it('backs off after an invalid claim it cannot report', async () => {
    const { results, sleeps } = await runScripted([
      async () => {
        throw new InvalidClaimError('attempt', 9, null)
      },
      async () => null,
    ])

    expect(results).toEqual([])
    expect(sleeps).toEqual([10_000, 10_000])
  })

  it('keeps polling within a minute during a pause and claims right after it', async () => {
    const { sleeps, checks } = await runScripted([
      async () => ({ pausedMs: 3600_000 }),
      async () => ({ pausedMs: 4000 }),
      async () => CLAIM,
      async () => null,
    ])

    expect(sleeps).toEqual([60_000, 4000, 10_000])
    expect(checks).toHaveLength(1)
  })

  it('waits for a lost fetcher before the next claim', async () => {
    const lost = await runScripted([async () => CLAIM, async () => null], {
      result: RELEASED,
      delivered: true,
      handBack: { reason: 'the fetcher is busy or stopping', fetcherLost: true },
    })
    const stopped = await runScripted([async () => CLAIM, async () => null], {
      result: RELEASED,
      delivered: true,
      handBack: { reason: 'worker stopped', fetcherLost: false },
    })

    expect(lost.order).toEqual(['claim', 'fetcher', 'claim'])
    expect(stopped.order).toEqual(['claim', 'claim'])
  })

  it('logs a released check as handed back, not as a failure', async () => {
    const handBack = { reason: 'worker stopped', fetcherLost: false }
    const told = await runScripted([async () => CLAIM, async () => null], {
      result: RELEASED,
      delivered: true,
      handBack,
    })
    const untold = await runScripted([async () => CLAIM, async () => null], {
      result: RELEASED,
      delivered: false,
      handBack,
    })
    const failed = await runScripted([async () => CLAIM, async () => null], {
      result: { ...DONE, status: 'failed', error: 'image pull failed: DENIED' },
      delivered: true,
      handBack: null,
    })

    expect(told.logs).toContain(
      '[sieb-checker] check 7 handed back to sieb after 1 s: worker stopped',
    )
    expect(untold.logs).toContain(
      '[sieb-checker] check 7 not handed back, sieb was not reached, after 1 s: worker stopped',
    )
    expect(failed.logs).toContain(
      '[sieb-checker] check 7 failed after 1 s: image pull failed: DENIED',
    )
  })

  it('caps the backoff at five minutes', () => {
    expect(nextBackoff(0, 10_000)).toBe(10_000)
    expect(nextBackoff(240_000, 10_000)).toBe(300_000)
    expect(nextBackoff(300_000, 10_000)).toBe(300_000)
  })
})

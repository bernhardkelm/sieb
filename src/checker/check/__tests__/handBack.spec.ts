// @vitest-environment node
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { WorkerHeartbeat, WorkerResult } from '#core/workerProtocol.ts'
import {
  CLAIM,
  PREPARED,
  PULLED,
  RUN_SETTINGS,
  testConfig,
} from '#checker/__tests__/checkFixtures.ts'
import {
  CLAUDE_SUCCESS,
  createFakeRunner,
  toolBehaviour,
  type Behaviour,
} from '#checker/__tests__/fakeRunner.ts'
import type { WorkerApi } from '#checker/api/workerApi.ts'
import { runCheck } from '#checker/check/runCheck.ts'
import { CheckFailure } from '#checker/CheckFailure.ts'
import { FetcherLost } from '#checker/prepare/FetcherLost.ts'
import { localPreparer } from '#checker/prepare/localPreparer.ts'
import type { WorkspacePreparer } from '#checker/prepare/prepareTypes.ts'

const CLAUDE_LIMITED = JSON.stringify({
  type: 'result',
  subtype: 'success',
  is_error: true,
  api_error: 'usage_limit_reached',
  api_error_status: 429,
  result: "You've hit your weekly limit",
})

describe('runCheck hands a check back', () => {
  let workdir = ''
  let stop: AbortController
  let results: WorkerResult[]
  let beats: WorkerHeartbeat[]

  beforeEach(async () => {
    workdir = await mkdtemp(join(tmpdir(), 'sieb-back-'))
    stop = new AbortController()
    results = []
    beats = []
  })

  afterEach(async () => {
    await rm(workdir, { recursive: true, force: true })
  })

  /**
   * Runs the test claim with a preparer, fake tools and a heartbeat answer.
   * @param {object} options - What to replace
   * @param {WorkspacePreparer} [options.preparer] - Preparer, the local pull without one
   * @param {Record<string, Behaviour>} [options.tools] - Tool behaviours to replace
   * @param {(body: WorkerHeartbeat) => Promise<'ok' | 'abort'>} [options.heartbeat] - Heartbeat answer
   * @param {() => Promise<void>} [options.result] - Result answer
   * @returns {Promise<object>} - Finished run, spawned commands and leftover entries
   */
  const run = async (
    options: {
      preparer?: WorkspacePreparer
      tools?: Record<string, Behaviour>
      heartbeat?: (body: WorkerHeartbeat) => Promise<'ok' | 'abort'>
      result?: () => Promise<void>
    } = {},
  ) => {
    const api: WorkerApi = {
      claim: vi.fn<WorkerApi['claim']>(),
      heartbeat: async (_checkId, body) => {
        beats.push(body)

        return (await options.heartbeat?.(body)) ?? 'ok'
      },
      result: async (_checkId, body) => {
        results.push(body)
        await options.result?.()
      },
    }
    const { runner, spawned } = createFakeRunner(toolBehaviour(options.tools))
    const finished = await runCheck(CLAIM, {
      api,
      runner,
      config: testConfig(workdir),
      preparer: options.preparer ?? localPreparer,
      now: () => 0,
      stopSignal: stop.signal,
      reportEnd: new AbortController().signal,
      log: () => undefined,
      resultRetryMs: 1,
    })

    expect(results.every(({ attempt }) => attempt === CLAIM.attempt)).toBe(true)
    expect(beats.every(({ attempt }) => attempt === CLAIM.attempt)).toBe(true)

    return {
      ...finished,
      commands: spawned.map(({ spec }) => spec.command),
      left: await readdir(workdir),
    }
  }

  /**
   * Returns a preparer that runs a step and fills the workspace.
   * @param {(signal: AbortSignal, onPulled: () => void) => void | Promise<void>} step - Runs while preparing
   * @returns {WorkspacePreparer} - Preparer with a recorded release
   */
  const preparerOf = (
    step: (signal: AbortSignal, onPulled: () => void) => void | Promise<void>,
  ): WorkspacePreparer => ({
    prepare: async (_claim, layout, context, onPulled) => {
      await step(context.signal, () => onPulled([PULLED]))
      await mkdir(layout.workspace, { recursive: true })

      return PREPARED
    },
    release: vi.fn<WorkspacePreparer['release']>(async () => undefined),
  })

  it('claims after the stop: released without preparing, releasing or starting Claude', async () => {
    const preparer = preparerOf(() => undefined)
    const prepare = vi.spyOn(preparer, 'prepare')

    stop.abort('worker stopped')

    const { result, handBack, delivered, commands, left } = await run({ preparer })

    expect(result).toEqual({
      status: 'released',
      error: null,
      usage: null,
      reply: null,
      source: null,
      settings: RUN_SETTINGS,
      durationMs: 0,
      attempt: CLAIM.attempt,
    })
    expect(handBack).toEqual({ reason: 'worker stopped', fetcherLost: false })
    expect(delivered).toBe(true)
    expect(results).toEqual([result])
    expect(prepare).not.toHaveBeenCalled()
    expect(preparer.release).not.toHaveBeenCalled()
    expect(commands).toEqual([])
    expect(left).toEqual([])
  })

  it('stops while an image is exported', async () => {
    const { result, commands, left } = await run({
      tools: { 'crane export': () => stop.abort('worker stopped') },
    })

    expect(result).toMatchObject({ status: 'released', error: null, settings: RUN_SETTINGS })
    expect(commands).not.toContain('claude')
    expect(left).toEqual([])
  })

  it('stops as the workspace gets ready: what was pulled is reported, Claude never starts', async () => {
    const preparer = preparerOf(() => stop.abort('worker stopped'))
    const { result, commands } = await run({ preparer })

    expect(result).toMatchObject({
      status: 'released',
      error: null,
      pulledDigest: PULLED.digest,
      pulledDigests: [PULLED.digest],
    })
    expect(commands).toEqual([])
    expect(preparer.release).toHaveBeenCalledWith(7, expect.any(AbortSignal))
  })

  it('stops while Claude investigates, whatever the reason of the signal says', async () => {
    const { result, handBack, left } = await run({
      tools: { claude: () => stop.abort('cancelled or timed out in sieb') },
    })

    expect(result).toMatchObject({
      status: 'released',
      error: null,
      usage: null,
      pulledDigest: PULLED.digest,
    })
    expect(handBack).toEqual({ reason: 'worker stopped', fetcherLost: false })
    expect(left).toEqual([])
  })

  it('keeps the result of a Claude that ended by itself as the worker stopped', async () => {
    for (const [output, code, status] of [
      [CLAUDE_SUCCESS, 0, 'done'],
      [CLAUDE_LIMITED, 1, 'limited'],
    ] as const) {
      stop = new AbortController()

      const { result, handBack } = await run({
        tools: {
          claude: (proc) => {
            proc.stdout.write(output)
            proc.exit(code)
            stop.abort('worker stopped')
          },
        },
      })

      expect(result.status).toBe(status)
      expect(handBack).toBeNull()
    }
  })

  it('keeps the result when the worker stops while reporting', async () => {
    const { result, delivered } = await run({
      result: async () => {
        stop.abort('worker stopped')
        if (results.length === 1) {
          throw new TypeError('fetch failed')
        }
      },
    })

    expect(result.status).toBe('done')
    expect(delivered).toBe(true)
    expect(results).toEqual([result, result])
  })

  it('fails a check sieb cancelled, also when the worker stops then', async () => {
    const { result, handBack } = await run({
      heartbeat: async ({ phase }) => (phase === 'investigating' ? 'abort' : 'ok'),
      tools: {
        claude: async () => {
          await vi.waitFor(() =>
            expect(beats.some(({ phase }) => phase === 'investigating')).toBe(true),
          )
        },
      },
      result: async () => stop.abort('worker stopped'),
    })

    expect(result).toMatchObject({
      status: 'failed',
      error: expect.stringMatching(/^cancelled or timed out in sieb/),
    })
    expect(handBack).toBeNull()
  })

  it('fails a check in both orders of cancel and stop while it prepares', async () => {
    for (const first of ['cancel', 'stop'] as const) {
      const cancelled = Promise.withResolvers<'abort'>()

      stop = new AbortController()

      const { result } = await run({
        heartbeat: ({ phase }) =>
          phase === 'preparing' ? cancelled.promise : Promise.resolve('ok'),
        preparer: preparerOf(async (signal) => {
          if (first === 'stop') {
            stop.abort('worker stopped')
          }

          cancelled.resolve('abort')
          await new Promise((resolve) => setImmediate(resolve))
          stop.abort('worker stopped')
          signal.throwIfAborted()
        }),
      })

      expect(result).toMatchObject({ status: 'failed', error: 'cancelled or timed out in sieb' })
    }
  })

  it('hands back a check whose fetcher was lost and releases the workspace', async () => {
    const preparer = preparerOf((_signal, onPulled) => {
      onPulled()
      throw new FetcherLost('the fetcher stopped')
    })
    const { result, handBack } = await run({ preparer })

    expect(result).toMatchObject({
      status: 'released',
      error: null,
      settings: RUN_SETTINGS,
      pulledDigest: PULLED.digest,
    })
    expect(handBack).toEqual({ reason: 'the fetcher stopped', fetcherLost: true })
    expect(preparer.release).toHaveBeenCalledOnce()
  })

  it('fails a check whose preparation failed, also with the words of a lost fetcher', async () => {
    const { result, handBack } = await run({
      preparer: preparerOf(() => {
        throw new CheckFailure('the fetcher stopped')
      }),
    })

    expect(result).toMatchObject({ status: 'failed', error: 'the fetcher stopped' })
    expect(handBack).toBeNull()
  })
})

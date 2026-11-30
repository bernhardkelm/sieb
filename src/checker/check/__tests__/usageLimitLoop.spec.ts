// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { testConfig } from '#checker/__tests__/checkFixtures.ts'
import { CLAUDE_SUCCESS, createFakeRunner, toolBehaviour } from '#checker/__tests__/fakeRunner.ts'
import { createWorkerApi } from '#checker/api/workerApi.ts'
import { runCheck } from '#checker/check/runCheck.ts'
import { runWorkerLoop } from '#checker/check/workerLoop.ts'
import { localPreparer } from '#checker/prepare/localPreparer.ts'
import { checkFixture, START, type CheckFixture } from '#server/checks/__tests__/checkFixtures.ts'
import { queueForUser } from '#server/checks/userCommands.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import { createWorkerApp } from '#server/http/workerApp.ts'

const SECRET = 'worker-secret-worker-secret-worker'
const EPOCH = START.getTime() / 1000 + 3600

/**
 * Returns the json result Claude Code 2.1.326 writes for a used up plan limit.
 * @param {string} result - Error text
 * @returns {string} - Stdout
 */
const limited = (result: string): string =>
  JSON.stringify({
    type: 'result',
    subtype: 'success',
    is_error: true,
    api_error: 'usage_limit_reached',
    api_error_status: 429,
    result,
    num_turns: 1,
  })

describe('usage limit, worker loop against sieb', () => {
  let workdir = ''
  let fixture: CheckFixture

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: START })
    workdir = await mkdtemp(join(tmpdir(), 'sieb-limit-'))
    fixture = checkFixture()
  })

  afterEach(async () => {
    vi.useRealTimers()
    await rm(workdir, { recursive: true, force: true })
  })

  /**
   * Runs the real loop, API client and check runner against the worker listener, with a stubbed
   * claude. Every wait moves the clock, the loop stops after a number of waits.
   * @param {string[]} outputs - Stdout of each claude run
   * @param {{ maxSleeps: number; refuseResults?: boolean }} options - Waits, and whether sieb refuses every result
   * @returns {Promise<object>} - Waits, tokens Claude got, log lines and claude processes
   */
  const runLoop = async (
    outputs: string[],
    { maxSleeps, refuseResults = false }: { maxSleeps: number; refuseResults?: boolean },
  ) => {
    const app = createWorkerApp({ context: fixture.context, secret: SECRET, log: () => {} })
    const api = createWorkerApi({
      baseUrl: 'http://sieb',
      secret: SECRET,
      fetch: async (input, init) =>
        refuseResults && String(input).endsWith('/result')
          ? new Response(null, { status: 400 })
          : app.request(new URL(String(input)).pathname, init),
    })
    const stop = new AbortController()
    const sleeps: number[] = []
    const tokens: string[] = []
    const logs: string[] = []
    const { runner, spawned } = createFakeRunner(
      toolBehaviour({
        claude: (proc) => {
          const output = outputs.shift() ?? CLAUDE_SUCCESS

          proc.stdout.write(output)
          proc.exit((JSON.parse(output) as { is_error: boolean }).is_error ? 1 : 0)
        },
      }),
    )

    await runWorkerLoop({
      api,
      pollMs: 10_000,
      stopSignal: stop.signal,
      sleep: async (ms) => {
        sleeps.push(ms)
        fixture.advance(ms)

        if (sleeps.length >= maxSleeps) {
          stop.abort('done')
        }
      },
      check: async (claim) => {
        tokens.push(claim.token)

        return runCheck(claim, {
          api,
          runner,
          config: testConfig(workdir),
          preparer: localPreparer,
          now: () => 0,
          stopSignal: stop.signal,
          reportEnd: new AbortController().signal,
          log: (line) => logs.push(line),
          resultRetryMs: 1,
        })
      },
      waitForFetcher: async () => undefined,
      log: (line) => logs.push(line),
    })

    return { sleeps, tokens, logs, claudeRuns: spawned.filter((p) => p.spec.command === 'claude') }
  }

  it('queues the check again, waits for the reset and claims it with a fresh token', async () => {
    const { queued } = queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    const id = queued[0]!.id
    const text = `You've hit your session limit · resets ${EPOCH}`
    const { sleeps, tokens, logs, claudeRuns } = await runLoop([limited(text)], { maxSleeps: 64 })

    // 62 minutes: the hour to the reset and the margin, polled at least once a minute
    expect(sleeps.slice(0, 62).every((ms) => ms === 60_000)).toBe(true)
    expect(sleeps.slice(62)).toEqual([10_000, 10_000])
    expect(claudeRuns).toHaveLength(2)
    expect(new Set(tokens).size).toBe(2)
    expect(getCheck(fixture.db, id)).toMatchObject({
      state: 'done',
      limitReturns: 1,
      tokenId: expect.any(Number),
    })
    expect(logs.filter((line) => line.includes('raw error'))).toEqual([
      expect.stringContaining('Claude limit session, resets 2026-06-01T13:00:00.000Z'),
    ])
    expect(logs.filter((line) => line.includes('claims paused'))).toHaveLength(1)
  })

  it('runs no further check of the queue during the pause', async () => {
    queueForUser(fixture.context, 'alice', [fixture.findings.nginx, fixture.findings.redis])
    const { claudeRuns } = await runLoop([limited("You've hit your weekly limit")], {
      maxSleeps: 29,
    })

    expect(claudeRuns).toHaveLength(1)
  })

  it('never pauses for a reply that quotes a limit', async () => {
    const { queued } = queueForUser(fixture.context, 'alice', [fixture.findings.nginx])
    const hostile = JSON.stringify({
      ...(JSON.parse(limited(`You've hit your weekly limit · resets ${EPOCH}`)) as object),
      is_error: false,
    })
    const { sleeps } = await runLoop([hostile], { maxSleeps: 1 })

    expect(sleeps).toEqual([10_000])
    expect(getCheck(fixture.db, queued[0]!.id)).toMatchObject({ state: 'done', limitReturns: 0 })
  })

  it('backs off when the limit cannot be reported', async () => {
    queueForUser(fixture.context, 'alice', [fixture.findings.nginx, fixture.findings.redis])
    const { sleeps, logs, claudeRuns } = await runLoop(
      Array.from({ length: 3 }, () => limited("You've hit your limit")),
      { maxSleeps: 11, refuseResults: true },
    )

    // the first check stays running at sieb until it loses its worker, then it runs again
    expect(sleeps.filter((ms) => ms !== 10_000)).toEqual([60_000, 120_000, 240_000])
    expect(claudeRuns).toHaveLength(3)
    expect(logs).toContainEqual(expect.stringContaining('was not reported, next claim in 60 s'))
  })
})

// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CLAIM, PREPARED, RUN_SETTINGS, testConfig } from '#checker/__tests__/checkFixtures.ts'
import { CLAUDE_SUCCESS, createFakeRunner, type Behaviour } from '#checker/__tests__/fakeRunner.ts'
import { CheckFailure } from '#checker/CheckFailure.ts'
import { runClaude } from '#checker/claude/runClaude.ts'
import { checkLayout } from '#checker/workspace/checkLayout.ts'

describe('runClaude at an abort', () => {
  let workdir = ''
  let abort: AbortController

  beforeEach(async () => {
    workdir = await mkdtemp(join(tmpdir(), 'sieb-claude-'))
    abort = new AbortController()
  })

  afterEach(async () => {
    await rm(workdir, { recursive: true, force: true })
  })

  /**
   * Runs Claude as a fake process.
   * @param {Behaviour} claude - What the process does
   * @returns {ReturnType<typeof runClaude>} - Result parts
   */
  const run = (claude: Behaviour): ReturnType<typeof runClaude> => {
    const config = testConfig(workdir)

    return runClaude(CLAIM, PREPARED, checkLayout(workdir, CLAIM.checkId, null), {
      runner: createFakeRunner(claude).runner,
      config,
      settings: RUN_SETTINGS,
      signal: abort.signal,
      log: () => undefined,
      timeoutMs: 60_000,
    })
  }

  it('has no result when Claude was killed, whatever it had written', async () => {
    const running = run((proc) => {
      proc.stdout.write(CLAUDE_SUCCESS)
      abort.abort('worker stopped')
    })

    await expect(running).rejects.toThrow(new CheckFailure('Claude aborted'))
  })

  it('has no result when Claude exits by itself without one', async () => {
    const running = run((proc) => {
      proc.stdout.write('{"type":')
      proc.exit(1)
      abort.abort('worker stopped')
    })

    await expect(running).rejects.toThrow(new CheckFailure('Claude aborted'))
  })

  it('keeps the result of a Claude that had ended by itself', async () => {
    const result = await run((proc) => {
      proc.stdout.write(CLAUDE_SUCCESS)
      proc.exit(0)
      abort.abort('worker stopped')
    })

    expect(result).toMatchObject({ status: 'done', error: null })
  })

  it('reports an exit without a result as failed while nothing aborts', async () => {
    expect(await run((proc) => proc.exit(1))).toMatchObject({ status: 'failed' })
  })
})

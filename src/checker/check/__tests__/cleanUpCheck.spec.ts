// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { cleanUpCheck, CLEANUP_AFTER_STOP_MS } from '#checker/check/cleanUpCheck.ts'
import type { WorkspacePreparer } from '#checker/prepare/prepareTypes.ts'

const ROOT = '/nonexistent/sieb-clean-up/check-7'

describe('cleanUpCheck', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  /**
   * Cleans up a check whose release never ends.
   * @param {AbortSignal} stopSignal - Stop signal of the worker
   * @returns {object} - Whether it ended and the release call
   */
  const start = (stopSignal: AbortSignal) => {
    const state = { ended: false }
    const release = vi.fn<WorkspacePreparer['release']>(() => new Promise(() => undefined))
    const preparer: WorkspacePreparer = { prepare: vi.fn<WorkspacePreparer['prepare']>(), release }
    const deps = { preparer, stopSignal, log: () => undefined }

    void cleanUpCheck(deps, { checkId: 7, root: ROOT, prepared: true }).then(() => {
      state.ended = true
    })

    return { state, release }
  }

  it('ends with the bound when the worker is stopping', async () => {
    const { state, release } = start(AbortSignal.abort())

    await vi.advanceTimersByTimeAsync(CLEANUP_AFTER_STOP_MS - 1)
    expect(state.ended).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(state.ended).toBe(true)
    expect(release.mock.calls[0]?.[1].aborted).toBe(true)
  })

  it('waits without a stop and starts the bound with a later one', async () => {
    const stop = new AbortController()
    const { state } = start(stop.signal)

    await vi.advanceTimersByTimeAsync(10 * CLEANUP_AFTER_STOP_MS)
    expect(state.ended).toBe(false)
    stop.abort('worker stopped')
    await vi.advanceTimersByTimeAsync(CLEANUP_AFTER_STOP_MS)
    expect(state.ended).toBe(true)
  })
})

import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ChecksResponse } from '#core/check.ts'
import type { CheckCreateResponse } from '#core/checkQueueing.ts'
import { buildCheck, buildChecksResponse } from '@/__tests__/checkBuilders'
import { mountChecks } from '@/__tests__/mountChecks'
import { stubWindowLayout, type WindowLayout } from '@/__tests__/windowLayout'
import { createChecks, fetchCheckHistory, fetchChecks } from '@/api/checksApi'
import { useChecksStore } from '@/stores/checksStore'
import { notifyNotice, notifySuccess } from '@/toast/toastManager'

vi.mock('@/api/checksApi', () => ({
  fetchChecks: vi.fn<() => Promise<ChecksResponse>>(),
  fetchCheckHistory: vi.fn<typeof fetchCheckHistory>(),
  fetchCheckDetail: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  createChecks: vi.fn<(ids: number[]) => Promise<CheckCreateResponse>>(),
  cancelCheck: vi.fn<(id: number) => Promise<void>>(),
}))
vi.mock('@/api/checkUsageApi', () => ({
  fetchCheckUsage: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
}))
vi.mock('@/toast/toastManager', () => ({
  notifyError: vi.fn<(title: string, error: unknown) => void>(),
  notifySuccess: vi.fn<(title: string, description?: string) => void>(),
  notifyNotice: vi.fn<(title: string, description?: string) => void>(),
}))

const FAILED = buildCheck({
  id: 1,
  findingId: 6,
  vulnId: 'CVE-2099-10006',
  state: 'failed',
  position: null,
  finishedAt: '2026-06-01T11:58:00.000Z',
  error: 'boom',
})
const CANCELLED = buildCheck({
  id: 2,
  findingId: 7,
  vulnId: 'CVE-2099-10007',
  state: 'cancelled',
  position: null,
  finishedAt: '2026-06-01T11:57:00.000Z',
})
const DONE = buildCheck({
  id: 3,
  findingId: 8,
  state: 'done',
  position: null,
  proposalId: 4,
  finishedAt: '2026-06-01T11:56:00.000Z',
})
const OLDER_FAILED = buildCheck({
  id: 4,
  findingId: 8,
  state: 'failed',
  position: null,
  finishedAt: '2026-06-01T11:55:00.000Z',
})

let layout: WindowLayout
let wrapper: VueWrapper | null = null

/**
 * Mounts the Checks page with a checks answer.
 * @param {ChecksResponse} answer - Checks answer
 * @returns {Promise<VueWrapper>} - Wrapper
 */
const mountView = async (answer: ChecksResponse): Promise<VueWrapper> => {
  vi.mocked(fetchChecks).mockResolvedValue(answer)
  vi.mocked(fetchCheckHistory).mockResolvedValue({ checks: answer.recent, next: null })
  wrapper = (await mountChecks()).wrapper
  return wrapper
}

beforeEach(() => {
  layout = stubWindowLayout(32)
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  vi.mocked(fetchChecks).mockReset()
  vi.mocked(createChecks).mockReset()
  vi.mocked(notifySuccess).mockClear()
  vi.mocked(notifyNotice).mockClear()
})

afterEach(() => {
  useChecksStore().stopPolling()
  wrapper?.unmount()
  wrapper = null
  layout.restore()
})

describe('ChecksView retry', () => {
  it('offers Retry on the latest failed or cancelled check of a finding only', async () => {
    const view = await mountView(
      buildChecksResponse({ recent: [FAILED, CANCELLED, DONE, OLDER_FAILED] }),
    )
    const buttons = view.findAll('[data-retry-check]')

    expect(buttons.map((button) => button.attributes('data-retry-check'))).toEqual(['1', '2'])
    expect(buttons[0]?.element.tagName).toBe('BUTTON')
    expect(buttons[0]?.attributes('aria-label')).toBe('Retry the Auto-check of CVE-2099-10006')
    expect(buttons[0]?.attributes('tabindex')).toBe('-1')
  })

  it('re-queues the finding through POST /api/checks with the usual toast', async () => {
    const view = await mountView(buildChecksResponse({ recent: [FAILED] }))

    vi.mocked(createChecks).mockResolvedValue({
      queued: [buildCheck({ id: 9, findingId: 6, position: 1 })],
      skipped: [],
    })
    await view.get('[data-retry-check="1"]').trigger('click')
    await flushPromises()

    expect(createChecks).toHaveBeenCalledWith([6])
    expect(notifySuccess).toHaveBeenCalledWith('Auto-check queued at #1', undefined)
  })

  it('names the skip reason when the server queues nothing', async () => {
    const view = await mountView(buildChecksResponse({ recent: [CANCELLED] }))

    vi.mocked(createChecks).mockResolvedValue({
      queued: [],
      skipped: [{ findingId: 7, reason: 'resolved' }],
    })
    await view.get('[data-retry-check="2"]').trigger('click')
    await flushPromises()

    expect(notifyNotice).toHaveBeenCalledWith('No check queued', 'Skipped 1: 1 resolved.')
  })

  it('blocks the retry while the worker is offline', async () => {
    const view = await mountView(buildChecksResponse({ workerOnline: false, recent: [FAILED] }))
    const button = view.get('[data-retry-check="1"]')

    expect(button.attributes('aria-disabled')).toBe('true')
    expect(button.attributes('title')).toContain('worker is offline')
    await button.trigger('click')
    await flushPromises()
    expect(createChecks).not.toHaveBeenCalled()
  })
})

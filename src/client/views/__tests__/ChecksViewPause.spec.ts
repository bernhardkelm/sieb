import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CheckDetail, CheckHistoryResponse, ChecksResponse } from '#core/check.ts'
import type { CheckPause } from '#core/usageLimit.ts'
import { buildCheck, buildCheckDetail, buildChecksResponse } from '@/__tests__/checkBuilders'
import { mountChecks } from '@/__tests__/mountChecks'
import { stubWindowLayout, type WindowLayout } from '@/__tests__/windowLayout'
import { fetchCheckDetail, fetchChecks, resumeChecks } from '@/api/checksApi'
import { useChecksStore } from '@/stores/checksStore'
import { notifyError, notifySuccess } from '@/toast/toastManager'

vi.mock('@/api/checksApi', () => ({
  fetchChecks: vi.fn<() => Promise<ChecksResponse>>(),
  fetchCheckHistory: vi.fn<() => Promise<CheckHistoryResponse>>(async () => ({
    checks: [],
    next: null,
  })),
  fetchCheckDetail: vi.fn<(id: number) => Promise<CheckDetail>>(),
  createChecks: vi.fn<() => Promise<never>>(),
  cancelCheck: vi.fn<(id: number) => Promise<void>>(),
  resumeChecks: vi.fn<() => Promise<void>>(),
}))
vi.mock('@/api/checkUsageApi', () => ({
  fetchCheckUsage: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
}))
vi.mock('@/toast/toastManager', () => ({
  notifyError: vi.fn<(title: string, error: unknown) => void>(),
  notifySuccess: vi.fn<(title: string, description?: string) => void>(),
  notifyNotice: vi.fn<(title: string, description?: string) => void>(),
}))

const PAUSE: CheckPause = {
  since: '2026-06-01T12:00:00.000Z',
  until: '2026-06-01T15:02:00.000Z',
  estimated: true,
  limit: 'weekly',
}
const RETURNED = buildCheck({ id: 4, findingId: 9, limitReturns: 2 })

let layout: WindowLayout
let wrapper: VueWrapper | null = null

beforeEach(() => {
  layout = stubWindowLayout(32)
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  vi.mocked(fetchChecks).mockResolvedValue(
    buildChecksResponse({ pause: PAUSE, queued: [RETURNED] }),
  )
  vi.mocked(resumeChecks).mockReset().mockResolvedValue()
})

afterEach(() => {
  useChecksStore().stopPolling()
  wrapper?.unmount()
  wrapper = null
  layout.restore()
  document.body.innerHTML = ''
})

describe('paused Checks page', () => {
  it('names the pause, the returned check and why nothing runs', async () => {
    wrapper = (await mountChecks()).wrapper

    const notice = wrapper.get('.check-pause')

    expect(notice.get('[role="status"]').text()).toMatch(
      /^Paused: Claude usage limit, resumes about .+ \(estimated\)$/u,
    )
    expect(notice.text()).toContain('weekly limit')
    expect(wrapper.get('[data-check-id="4"]').text()).toContain(
      'returned to the queue, usage limit, 2 times',
    )
    expect(wrapper.text()).toContain('wait until the pause ends')
  })

  it('keeps listing the running checks and says that they finish', async () => {
    const running = [7, 8].map((id) =>
      buildCheck({ id, findingId: id, state: 'running', phase: 'investigating', position: null }),
    )

    vi.mocked(fetchChecks).mockResolvedValue(
      buildChecksResponse({ concurrency: 2, pause: PAUSE, running, queued: [RETURNED] }),
    )
    wrapper = (await mountChecks()).wrapper

    expect(wrapper.get('.check-pause').text()).toContain('The 2 running checks finish.')
    expect(wrapper.findAll('[aria-labelledby="checks-running"] li')).toHaveLength(2)
    expect(wrapper.text()).not.toContain('Nothing running')
  })

  it('names returns after a limit and after a lost worker in one queue row', async () => {
    vi.mocked(fetchChecks).mockResolvedValue(
      buildChecksResponse({ queued: [{ ...RETURNED, workerReturns: 1 }] }),
    )
    wrapper = (await mountChecks()).wrapper

    const row = wrapper.get('[data-check-id="4"]').text()

    expect(row).toContain('returned 3×')
    expect(row).toContain(
      'returned to the queue, usage limit, 2 times; returned to the queue, worker stopped or lost, once',
    )
  })

  it('resumes on the button and the notice goes with the next answer', async () => {
    wrapper = (await mountChecks()).wrapper
    vi.mocked(fetchChecks).mockResolvedValue(buildChecksResponse({ queued: [RETURNED] }))
    await wrapper.get('.check-pause button').trigger('click')
    await flushPromises()

    expect(resumeChecks).toHaveBeenCalledTimes(1)
    expect(notifySuccess).toHaveBeenCalledWith('Checks resumed', expect.any(String))
    expect(wrapper.find('.check-pause').exists()).toBe(false)
  })

  it('keeps the notice and says so when resuming fails', async () => {
    wrapper = (await mountChecks()).wrapper
    vi.mocked(resumeChecks).mockRejectedValue(new Error('offline'))
    await wrapper.get('.check-pause button').trigger('click')
    await flushPromises()

    expect(notifyError).toHaveBeenCalledWith('Could not resume the checks', expect.any(Error))
    expect(wrapper.find('.check-pause').exists()).toBe(true)
  })

  it('shows the pause and the returns in the panel of the check', async () => {
    vi.mocked(fetchCheckDetail).mockResolvedValue(
      buildCheckDetail({ ...RETURNED, finishedAt: null }),
    )
    wrapper = (await mountChecks('/checks/4')).wrapper

    const notes = wrapper.findAll('.check-panel .check-wait').map((note) => note.text())

    expect(notes[0]).toContain('Paused: Claude usage limit')
    expect(notes[1]).toBe('Returned to the queue, usage limit, 2 times')
  })
})

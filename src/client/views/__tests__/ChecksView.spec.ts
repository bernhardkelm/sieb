import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ChecksResponse } from '#core/check.ts'
import type { CheckCreateResponse } from '#core/checkQueueing.ts'
import { buildCheck, buildChecksResponse } from '@/__tests__/checkBuilders'
import { mountChecks } from '@/__tests__/mountChecks'
import { stubWindowLayout, type WindowLayout } from '@/__tests__/windowLayout'
import { cancelCheck, fetchCheckHistory, fetchChecks } from '@/api/checksApi'
import { useChecksStore } from '@/stores/checksStore'
import { useMeStore } from '@/stores/meStore'
import { notifySuccess } from '@/toast/toastManager'

vi.mock('@/api/checksApi', () => ({
  fetchChecks: vi.fn<() => Promise<ChecksResponse>>(),
  fetchCheckHistory: vi.fn<typeof fetchCheckHistory>(),
  fetchCheckDetail: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  createChecks: vi.fn<(ids: number[]) => Promise<CheckCreateResponse>>(),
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

const RUNNING = buildCheck({
  id: 3,
  findingId: 8,
  vulnId: 'CVE-2099-10008',
  state: 'running',
  phase: 'investigating',
  position: null,
  startedAt: '2026-06-01T11:59:00.000Z',
})
const QUEUED = [
  buildCheck({ id: 4, findingId: 9, vulnId: 'CVE-2099-10009', position: 1 }),
  buildCheck({ id: 5, findingId: 10, vulnId: 'CVE-2099-10010', position: 2 }),
]
const DONE = buildCheck({
  id: 2,
  findingId: 7,
  state: 'done',
  position: null,
  proposalId: 12,
  proposalVerdict: 'needs_patch',
  proposalState: 'accepted',
  finishedAt: '2026-06-01T11:58:00.000Z',
  durationMs: 187_000,
})
const FAILED = buildCheck({
  id: 1,
  findingId: 6,
  state: 'failed',
  position: null,
  finishedAt: '2026-06-01T11:50:00.000Z',
  error: 'Timed out: the worker sent no heartbeat for 2 minutes.',
})

let layout: WindowLayout
let wrapper: VueWrapper | null = null

/**
 * Mounts the Checks page with a checks answer, the history holds its recent checks.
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
  vi.mocked(cancelCheck).mockReset().mockResolvedValue()
  vi.mocked(notifySuccess).mockClear()
})

afterEach(() => {
  useChecksStore().stopPolling()
  wrapper?.unmount()
  wrapper = null
  layout.restore()
  document.body.innerHTML = ''
})

describe('ChecksView', () => {
  it('shows the running check, the queue in order and the history below', async () => {
    const view = await mountView(
      buildChecksResponse({ running: [RUNNING], queued: QUEUED, recent: [DONE, FAILED] }),
    )

    expect(view.get('#checks-running').text()).toContain('Worker online')

    const running = view.get('[data-check-state="running"]')

    expect(running.text()).toMatch(/^Checking · investigating · /)
    expect(running.attributes('href')).toBe('/checks/3')
    expect(view.findAll('[aria-labelledby="checks-queue"] li').map((li) => li.text())).toEqual([
      expect.stringContaining('1.CVE-2099-10009'),
      expect.stringContaining('2.CVE-2099-10010'),
    ])
    expect(view.get('a[aria-label="Open check #4 of CVE-2099-10009"]').attributes('href')).toBe(
      '/checks/4',
    )
    expect(view.get('a[href="/checks?finding=9"]').text()).toBe('CVE-2099-10009')

    const rows = view.findAll('[role="treegrid"] .check-row').map((row) => row.text())

    expect(rows[0]).toMatch(/^DoneCVE-2099-10001.*Needs patchAccepted.*alice.*3m 07s$/)
    expect(rows[1]).toMatch(/^FailedCVE-2099-10001.*Timed out: the worker sent no heartbeat/)
    expect(view.get('.list-summary').text()).toBe('2 ended checks · kept for 180 days')
  })

  it('cancels a queued check at once and a running one only after the confirmation', async () => {
    const view = await mountView(buildChecksResponse({ running: [RUNNING], queued: QUEUED }))

    await view
      .get(
        '[aria-label="Cancel the queued check of CVE-2099-10009 in index.docker.io/library/nginx"]',
      )
      .trigger('click')
    await flushPromises()
    expect(cancelCheck).toHaveBeenCalledWith(4)
    expect(notifySuccess).toHaveBeenCalledWith('Check cancelled', 'CVE-2099-10009')

    await view
      .get(
        '[aria-label="Cancel the running check of CVE-2099-10008 in index.docker.io/library/nginx"]',
      )
      .trigger('click')
    await flushPromises()
    expect(cancelCheck).toHaveBeenCalledTimes(1)

    const dialog = document.body.querySelector<HTMLElement>('[role="alertdialog"]')

    expect(dialog?.textContent).toContain('Claude stops investigating CVE-2099-10008')
    ;[...dialog!.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Cancel check')!
      .click()
    await flushPromises()
    expect(cancelCheck).toHaveBeenLastCalledWith(3)
  })

  it('shows an empty state with the worker state when nothing ran yet', async () => {
    const view = await mountView(buildChecksResponse({ workerOnline: false }))

    expect(view.text()).toContain('No checks yet')
    expect(view.text()).toContain('The worker is offline right now.')
  })

  it('explains a switched off feature with a link to the docs of the running version', async () => {
    vi.mocked(fetchChecks).mockResolvedValue(buildChecksResponse({ enabled: false }))
    wrapper = (await mountChecks()).wrapper
    useMeStore().sourceCodeUrl = 'https://github.com/bernhardkelm/sieb/tree/0.4.0'
    await flushPromises()

    expect(wrapper.text()).toContain('Auto-check is off')
    expect(wrapper.get('a').attributes('href')).toBe(
      'https://github.com/bernhardkelm/sieb/blob/0.4.0/docs/auto-check.md',
    )
  })
})
